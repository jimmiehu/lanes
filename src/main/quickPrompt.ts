import { app, BrowserWindow, screen, type WebContents } from 'electron'
import { join } from 'node:path'
import { quickPlace, quickSendIn, QUICK_SHORTEST, QUICK_WIDTH, type QuickSend, type QuickShow, type QuickTarget } from '../shared/quick'

/**
 * THE QUICK PROMPT'S PANEL, AS MAIN HOLDS IT (shared/quick.ts).
 *
 * One small window, made once and then shown and put away: a panel, on the
 * Mac, so it comes up over whatever app is in front — a full-screen one
 * included, on whichever space you are on — takes the keys while it is up,
 * and does NOT make Lanes the app in front. Put away, the app you were in has
 * its keys back as if nothing happened. Only a send brings Lanes forward,
 * on the thread the words went to.
 *
 * Its page is the app's own (`?quick=1`, components/QuickPrompt.tsx), so it
 * wears the app's look and speaks its language. It keeps its words while it
 * is put away, because the window is only hidden: esc is "not now", not
 * "throw this away".
 *
 * The words go to the app's window through main, never straight across: main
 * holds them until the window takes them (`takeQuickPrompt`), so a window
 * that was closed — the app outlives it on the Mac — is made again and still
 * gets them.
 */

export interface QuickDeps {
  /** Loads the app's page into a window, with a query of its own. */
  load: (w: BrowserWindow, search: string) => Promise<void>
  /** The app's window, made again if it was closed. */
  mainWindow: () => BrowserWindow
  /** In a driven check the panel stays up when the window takes the focus back (the harness holds it there). */
  checking: boolean
}

let deps: QuickDeps | null = null
let panel: BrowserWindow | null = null
let ready: Promise<void> | null = null
/** The thread open in the app's window, as it last said. */
let target: QuickTarget | null = null
/** The thread the panel was shown with: what ⌘↵ sends to, even if the window has moved on since. */
let shown: QuickTarget | null = null
/** Words handed over and not yet taken by the app's window. */
let pending: QuickSend | null = null
/** How tall the page asked to be. */
let height = QUICK_SHORTEST
/** When it was last put away: a press of the key that put it away by blurring is not also a press that opens it. */
let hiddenAt = 0

export function wireQuickPrompt(d: QuickDeps): void {
  deps = d
}

/** Whether a call came from the panel's own page. */
export function isQuickPanel(wc: WebContents): boolean {
  return Boolean(panel && !panel.isDestroyed() && panel.webContents === wc)
}

/** The thread open in the app's window, or none — the window says so each time it changes. */
export function setQuickTarget(t: QuickTarget | null): void {
  target = t
}

/** The screen you are on: the one the pointer is on. */
function areaHere(): Electron.Rectangle {
  return screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
}

function makePanel(): BrowserWindow {
  if (!deps) throw new Error('quick prompt not wired')
  const mac = process.platform === 'darwin'
  const w = new BrowserWindow({
    width: QUICK_WIDTH,
    height: QUICK_SHORTEST,
    show: false,
    frame: false,
    // Its card is drawn by the page, corners and all; around it there is nothing.
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    // A panel: over full-screen apps, on every space, and shown without making Lanes the app in front.
    ...(mac ? { type: 'panel' as const, hiddenInMissionControl: true } : {}),
    title: 'Lanes',
    webPreferences: {
      preload: join(__dirname, '../preload/index.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      // It must be ready to draw the instant it is shown, having sat hidden for hours.
      backgroundThrottling: false
    }
  })
  w.setAlwaysOnTop(true, 'pop-up-menu')
  // A click on anything else is "not now": put away, its words kept.
  w.on('blur', () => {
    if (!deps?.checking) hideQuickPrompt()
  })
  /*
   * Its keys are its own. The app's menu still answers a key pressed in it —
   * ⌘W would close a tab in a window you cannot see, ⌘N make a note — so
   * every ⌘ key is held back from the menu but the ones a text field needs,
   * and ↵ with it, which is the panel's own. ⌘W puts it away.
   */
  w.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown' || !(input.meta || input.control)) return
    const key = input.key.length === 1 ? input.key.toLowerCase() : input.key
    if (key === 'w' && input.meta) {
      e.preventDefault()
      hideQuickPrompt()
      return
    }
    const editing = ['a', 'c', 'v', 'x', 'z', 'Enter', 'Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']
    if (!editing.includes(key)) e.preventDefault()
  })
  w.on('closed', () => {
    if (panel === w) {
      panel = null
      ready = null
    }
  })
  ready = deps.load(w, 'quick=1').catch(() => {})
  return w
}

/** Made ahead, hidden, once the app is up: the first press then shows it at once, not after a page load. */
export function warmQuickPrompt(): void {
  if (!deps || (panel && !panel.isDestroyed())) return
  panel = makePanel()
}

/** The key pressed: the panel up, over the app in front — or, already up, put away. */
export async function toggleQuickPrompt(): Promise<void> {
  if (!deps) return
  if (panel && !panel.isDestroyed() && panel.isVisible()) {
    hideQuickPrompt()
    return
  }
  // The key that blurred it away a moment ago (another app took the focus first) is not a new press.
  if (Date.now() - hiddenAt < 120) return
  if (!panel || panel.isDestroyed()) panel = makePanel()
  const w = panel
  await ready
  if (w.isDestroyed()) return
  shown = target
  const show: QuickShow = { target: shown }
  w.webContents.send('lanes:quickShow', show)
  w.setBounds(quickPlace(areaHere(), height))
  // A panel takes the keys without bringing Lanes forward; anywhere else the window simply comes up.
  w.show()
  w.focus()
}

/** Put away, its words kept. The app you were in has its keys back. */
export function hideQuickPrompt(): void {
  if (!panel || panel.isDestroyed() || !panel.isVisible()) return
  hiddenAt = Date.now()
  panel.webContents.send('lanes:quickHide')
  panel.hide()
}

/** The page grew or shrank with its words: the panel follows, its top where it was. */
export function sizeQuickPrompt(h: unknown): void {
  if (typeof h !== 'number' || !Number.isFinite(h)) return
  height = h
  if (!panel || panel.isDestroyed()) return
  const b = panel.getBounds()
  const next = quickPlace(areaHere(), h)
  if (next.height !== b.height) panel.setBounds({ x: b.x, y: b.y, width: b.width, height: next.height })
  // A transparent window's shadow is drawn from what it last showed: drawn again for the card as it is now.
  if (process.platform === 'darwin') panel.invalidateShadow()
}

/**
 * The words sent: held for the app's window, the panel put away, and the
 * window brought forward and told. False — nothing done — for words that are
 * not words, or `open` when no thread was open as the panel came up.
 */
export function sendQuickPrompt(text: unknown, where: unknown): boolean {
  if (!deps) return false
  const q = quickSendIn(text, where, shown)
  if (!q) return false
  pending = q
  hideQuickPrompt()
  const main = deps.mainWindow()
  if (main.isMinimized()) main.restore()
  main.show()
  app.focus({ steal: true })
  main.focus()
  // Told, if its page is up; a window made just now takes them as it starts (App.tsx asks).
  if (!main.webContents.isLoading()) main.webContents.send('lanes:quickPrompt')
  return true
}

/** The words waiting for the app's window, handed over once. */
export function takeQuickPrompt(): QuickSend | null {
  const q = pending
  pending = null
  return q
}

/** As the app quits: the panel goes with it, rather than holding the quit up. */
export function closeQuickPrompt(): void {
  if (panel && !panel.isDestroyed()) panel.destroy()
  panel = null
  ready = null
}

/* ---------- the checks' door (development, under LANES_CAPTURE) ---------- */

/** What a check needs to see of the panel: up or not, where, its words, its choices. */
export async function probeQuickPrompt(): Promise<Record<string, unknown>> {
  if (!panel || panel.isDestroyed()) return { made: false }
  const page = await panel.webContents
    .executeJavaScript(
      `JSON.stringify({
        text: document.querySelector('[data-quick-text]')?.value ?? null,
        chosen: document.querySelector('[data-quick-choice][aria-pressed="true"]')?.getAttribute('data-quick-choice') ?? null,
        open: document.querySelector('[data-quick-choice="open"]')?.textContent ?? null,
        focused: document.activeElement?.hasAttribute('data-quick-text') ?? false,
        theme: document.documentElement.dataset.theme ?? null,
        lang: document.documentElement.lang || null,
        card: (() => { const r = document.querySelector('[data-quick-card]')?.getBoundingClientRect(); return r ? [r.width, r.height].map(Math.round) : null })()
      })`
    )
    .catch(() => 'null')
  return { made: true, visible: panel.isVisible(), bounds: panel.getBounds(), page: JSON.parse(String(page)), shown }
}

/** A key typed into the panel as the system would type it: words, or ↵, ⌘↵, ⇥, esc. */
export async function typeInQuickPrompt(what: string): Promise<boolean> {
  if (!panel || panel.isDestroyed()) return false
  const wc = panel.webContents
  const press = (keyCode: string, modifiers: Array<'meta' | 'shift'> = []): void => {
    wc.sendInputEvent({ type: 'keyDown', keyCode, modifiers })
    if (keyCode === 'Return') wc.sendInputEvent({ type: 'char', keyCode: '\r', modifiers })
    wc.sendInputEvent({ type: 'keyUp', keyCode, modifiers })
  }
  if (what === '{enter}') press('Return')
  else if (what === '{meta+enter}') press('Return', ['meta'])
  else if (what === '{shift+enter}') press('Return', ['shift'])
  else if (what === '{tab}') press('Tab')
  else if (what === '{esc}') press('Escape')
  else wc.insertText(what)
  return true
}

/** A picture of the panel as it is now. */
export async function shootQuickPrompt(file: string): Promise<boolean> {
  if (!panel || panel.isDestroyed()) return false
  const { writeFile } = await import('node:fs/promises')
  const img = await panel.webContents.capturePage()
  await writeFile(file, img.toPNG())
  return true
}
