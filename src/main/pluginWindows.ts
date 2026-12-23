import { BrowserWindow, screen, type WebContents } from 'electron'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setWindowPlace, windowPlace, windowSection, type WindowPlace } from './plugins'

/**
 * A PLUGIN'S SECTION IN A WINDOW OF ITS OWN.
 *
 * The same page as the app (index.html with `?plugin=<id>&section=<id>`),
 * mounting the section's screen alone, edge to edge (PluginWindow.tsx): no
 * rail, no panes, no tab row, nothing of Lanes but the screen and the window's
 * lights. It can go to another screen and stays where it was put: its bounds
 * are kept in the plugin registry by section, and a window open when Lanes
 * quit opens again at the next start.
 *
 * What the screen asks that belongs to the app's own window — words for a
 * thread's composer, a ritual's thread, "put me back in Lanes" — this window
 * hands to main (`ask`), which hands it to the app's window and brings that
 * forward. One section has one place at a time: opened here, its tab in the
 * app's pane closes; put back, this window closes.
 */

export interface PluginWindowDeps {
  /** The app's own page, with a query. */
  load: (w: BrowserWindow, search: string) => Promise<void>
  /** The app's window, when there is one. */
  main: () => BrowserWindow | null
  /** Dark, as the app is now: the window's ground before the page paints. */
  dark: () => boolean
}

let deps: PluginWindowDeps | null = null
const open = new Map<string, BrowserWindow>()
let quitting = false

const keyOf = (plugin: string, section: string): string => `${plugin}/${section}`

export function setPluginWindowDeps(d: PluginWindowDeps): void {
  deps = d
}

/** Lanes is quitting: the windows that close now open again at the next start. */
export function pluginWindowsQuitting(): void {
  quitting = true
}

/** The sections in windows of their own now, as `plugin/section`. */
export function pluginWindowsOpen(): string[] {
  return [...open.entries()].filter(([, w]) => !w.isDestroyed()).map(([k]) => k)
}

/** The section a window's page is, from its web contents: only a window this module opened. */
export function sectionOfWindow(contents: WebContents): { plugin: string; section: string; win: BrowserWindow } | null {
  for (const [k, w] of open) {
    if (!w.isDestroyed() && w.webContents === contents) {
      const [plugin, section] = k.split('/')
      return { plugin, section, win: w }
    }
  }
  return null
}

/** Said to every section window at once: a plugin's note, the plugin list, the app's look. */
export function sendToPluginWindows(channel: string, payload: unknown): void {
  for (const w of open.values()) if (!w.isDestroyed()) w.webContents.send(channel, payload)
}

const told = (): void => {
  const m = deps?.main()
  if (m && !m.isDestroyed()) m.webContents.send('lanes:pluginWindows', pluginWindowsOpen())
}

/**
 * The window's lights, level with the screen's own head: it is 80 px tall, and
 * 60 px in a window as narrow as a pane (Next's narrow layout, ≤ 880 px).
 */
const lightsAt = (width: number): { x: number; y: number } => ({ x: 16, y: width <= 880 ? 24 : 34 })

/** Where it stood, if that is still on a screen; otherwise nothing, and it opens in the middle. */
function onScreen(place: WindowPlace | null): WindowPlace | null {
  if (!place) return null
  const seen = screen.getAllDisplays().some((d) => {
    const a = d.workArea
    const w = Math.min(place.x + place.width, a.x + a.width) - Math.max(place.x, a.x)
    const h = Math.min(place.y + place.height, a.y + a.height) - Math.max(place.y, a.y)
    return w >= 120 && h >= 80
  })
  return seen ? place : null
}

/** Brought forward if it is open: true when it is. */
export function focusPluginWindow(plugin: string, section: string): boolean {
  const w = open.get(keyOf(plugin, section))
  if (!w || w.isDestroyed()) return false
  if (w.isMinimized()) w.restore()
  w.show()
  w.focus()
  return true
}

/** Closed, as its own button closes it: it does not open again at the next start. */
export function closePluginWindow(plugin: string, section: string): boolean {
  const w = open.get(keyOf(plugin, section))
  if (!w || w.isDestroyed()) return false
  w.close()
  return true
}

/**
 * A section in a window of its own: opened, or brought forward if it is
 * open. False when the section cannot be shown — its plugin off, changed, or
 * without that section.
 */
export async function openPluginWindow(plugin: string, section: string): Promise<boolean> {
  if (focusPluginWindow(plugin, section)) return true
  if (!deps) return false
  const sec = await windowSection(plugin, section)
  if (!sec) return false
  if (focusPluginWindow(plugin, section)) return true
  const place = onScreen(await windowPlace(plugin, section))
  const size = place ? { x: place.x, y: place.y, width: place.width, height: place.height } : { width: 1200, height: 800 }
  const w = new BrowserWindow({
    ...size,
    minWidth: 420,
    minHeight: 480,
    show: false,
    title: sec.title,
    backgroundColor: deps.dark() ? '#1d1d1b' : '#e6e5e1',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: lightsAt(size.width),
    webPreferences: {
      preload: join(__dirname, '../preload/index.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      // Its screen keeps time while you look at another screen.
      backgroundThrottling: false
    }
  })
  const key = keyOf(plugin, section)
  open.set(key, w)

  let soon: ReturnType<typeof setTimeout> | undefined
  const keep = (isOpen: boolean): void => {
    if (w.isDestroyed()) return
    const b = w.getNormalBounds()
    void setWindowPlace(plugin, section, { x: b.x, y: b.y, width: b.width, height: b.height, open: isOpen })
  }
  const later = (): void => {
    clearTimeout(soon)
    soon = setTimeout(() => keep(true), 400)
  }
  w.on('move', later)
  w.on('resize', () => {
    later()
    if (process.platform === 'darwin' && !w.isDestroyed()) w.setWindowButtonPosition(lightsAt(w.getBounds().width))
  })
  // Closed by its own button it stays closed; closed by Lanes quitting, it comes back.
  w.on('close', () => {
    clearTimeout(soon)
    keep(quitting)
  })
  w.on('closed', () => {
    if (open.get(key) === w) open.delete(key)
    told()
  })
  w.on('page-title-updated', (e) => e.preventDefault())
  w.once('ready-to-show', () => {
    w.show()
    w.focus()
  })
  keep(true)
  told()
  await deps.load(w, `plugin=${encodeURIComponent(plugin)}&section=${encodeURIComponent(section)}`)
  return true
}

/* ---------- the checks' door (development, under LANES_CAPTURE) ---------- */

/** What a check needs to see of a section's window: whether it is open, where, and what it shows. */
export async function probePluginWindow(plugin: string, section: string): Promise<Record<string, unknown>> {
  const w = open.get(keyOf(plugin, section))
  if (!w || w.isDestroyed()) return { open: false }
  const page = await w.webContents
    .executeJavaScript(
      `JSON.stringify({
        frame: document.querySelector('iframe[data-plugin-frame]')?.getAttribute('src') ?? null,
        ready: document.querySelector('[data-plugin-screen]')?.getAttribute('data-ready') ?? null,
        drag: Boolean(document.querySelector('[data-window-drag]')),
        theme: document.documentElement.dataset.theme ?? null,
        frameRect: (() => { const r = document.querySelector('iframe[data-plugin-frame]')?.getBoundingClientRect(); return r ? [r.left, r.top, r.width, r.height].map(Math.round) : null })(),
        inner: [innerWidth, innerHeight]
      })`
    )
    .catch(() => 'null')
  return { open: true, title: w.getTitle(), bounds: w.getBounds(), page: JSON.parse(String(page)) }
}

/** A real press in a section's window, as the system would press it (through its debugger). */
export async function pressInPluginWindow(plugin: string, section: string, x: number, y: number): Promise<boolean> {
  const w = open.get(keyOf(plugin, section))
  if (!w || w.isDestroyed()) return false
  const dbg = w.webContents.debugger
  if (!dbg.isAttached()) dbg.attach('1.3')
  await dbg.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {})
  const at = { x, y, button: 'left', clickCount: 1 }
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await dbg.sendCommand('Input.dispatchMouseEvent', { type, ...at })
  return true
}

/** A window's size set by a check, as a person would drag its corner. */
export function sizePluginWindow(plugin: string, section: string, width: number, height: number): boolean {
  const w = open.get(keyOf(plugin, section))
  if (!w || w.isDestroyed()) return false
  w.setSize(Math.round(width), Math.round(height))
  return true
}

/** Words asked for from a section's window, through its own page's bridge (`pluginWindowAsk`), as its screen would. */
export async function sayFromPluginWindow(plugin: string, section: string, text: string): Promise<boolean> {
  const w = open.get(keyOf(plugin, section))
  if (!w || w.isDestroyed()) return false
  return Boolean(await w.webContents.executeJavaScript(`window.lanes.pluginWindowAsk('message', ${JSON.stringify(text.slice(0, 400))})`).catch(() => false))
}

/** A picture of a section's window, for a check's shot. */
export async function shootPluginWindow(plugin: string, section: string, file: string): Promise<boolean> {
  const w = open.get(keyOf(plugin, section))
  if (!w || w.isDestroyed()) return false
  // Through its debugger: a window behind another stops compositing, and capturePage would give a stale frame.
  const dbg = w.webContents.debugger
  if (!dbg.isAttached()) dbg.attach('1.3')
  const shot = (await dbg.sendCommand('Page.captureScreenshot', { format: 'png' })) as { data: string }
  await writeFile(file, Buffer.from(shot.data, 'base64'))
  return true
}
