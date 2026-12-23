import { app, BrowserWindow, globalShortcut, type MenuItemConstructorOptions } from 'electron'
import { acceleratorOf, type EdgeKeyItem } from '../shared/edge'
import { t } from '../shared/i18n.ts'

/**
 * THE EDGE MENU'S KEYS, AS MAIN HOLDS THEM.
 *
 * Every shortcut with a key is an item in the menu bar's Shortcuts menu, its
 * key its accelerator — so the key opens it wherever the caret is, in a note,
 * the composer or an artifact's page (a menu accelerator is resolved before
 * the key reaches any of them). A key that types a character (⌥ and a key, no
 * ⌘ or ⌃) is no accelerator: the window reads it itself, with the caret out of
 * a field (components/EdgeMenu.tsx).
 *
 * A shortcut whose globe is on is registered with the Mac too
 * (`globalShortcut`): its key then works with another app in front, brings
 * Lanes forward and opens it. One the Mac or another app already holds is
 * refused there, and the window is told which.
 *
 * The quick prompt's key (`_prompt`, shared/quick.ts) is one of them, always
 * held anywhere: it brings up its panel over whatever app is in front and
 * leaves Lanes where it is (quickPrompt.ts).
 *
 * While the window records a key, every one of these is let go and each key
 * pressed goes to the recorder, not to the menu — or ⌘W, pressed to be
 * recorded, would close the tab.
 */

let items: EdgeKeyItem[] = []
let registered: string[] = []
let recording = false
let rebuild: () => void = () => {}
let windowOf: () => BrowserWindow | null = () => null
let prompt: () => void = () => {}
/** The last shortcut sent, and when: a key the Mac and the menu both answered opens it once. */
let lastGo = { id: '', at: 0 }

/** Wired once from index.ts: how to make the menu again, which window the shortcuts open in, and the quick prompt. */
export function wireEdgeKeys(opts: { rebuild: () => void; window: () => BrowserWindow | null; prompt?: () => void }): void {
  rebuild = opts.rebuild
  windowOf = opts.window
  if (opts.prompt) prompt = opts.prompt
}

function go(id: string, bringForward: boolean): void {
  const now = Date.now()
  if (lastGo.id === id && now - lastGo.at < 250) return
  lastGo = { id, at: now }
  // The quick prompt is its own panel, over whatever is in front: Lanes is not brought forward for it.
  if (id === '_prompt') {
    prompt()
    return
  }
  const win = windowOf()
  if (!win || win.isDestroyed()) return
  if (bringForward) {
    if (win.isMinimized()) win.restore()
    win.show()
    app.focus({ steal: true })
    win.focus()
  }
  win.webContents.send('lanes:edgeGo', id)
}

/** Every shortcut's key registered with the Mac let go, and the ones whose globe is on taken again — unless a key is being recorded. Returns the ids the Mac refused. */
function registerAnywhere(): string[] {
  for (const acc of registered) {
    try {
      globalShortcut.unregister(acc)
    } catch {
      // gone already
    }
  }
  registered = []
  if (recording) return []
  const refused: string[] = []
  for (const it of items) {
    if (!it.anywhere) continue
    const acc = acceleratorOf(it.key, process.platform === 'darwin')
    if (!acc) continue
    let ok = false
    try {
      ok = globalShortcut.register(acc, () => go(it.id, true))
    } catch {
      ok = false
    }
    if (ok) registered.push(acc)
    else refused.push(it.id)
  }
  return refused
}

/**
 * The window's shortcuts, as it has them now: the menu made again, the keys
 * anywhere registered again. Answers the ids the Mac refused a key anywhere,
 * and the accelerator each shortcut's menu item was given (none for a key
 * that types a character: the window reads that one itself).
 */
export function setEdgeKeys(next: EdgeKeyItem[]): { refused: string[]; menu: Record<string, string | null> } {
  items = next
  const refused = registerAnywhere()
  rebuild()
  const mac = process.platform === 'darwin'
  return { refused, menu: Object.fromEntries(items.map((x) => [x.id, x.key ? acceleratorOf(x.key, mac) : null])) }
}

/**
 * The window records a key, or has stopped. While it does, the keys held
 * anywhere are let go, and `before-input-event` hands every key to the
 * recorder instead of the menu (see `recordingKey`).
 */
export function setEdgeRecording(on: boolean): { refused: string[] } {
  if (recording === on) return { refused: [] }
  recording = on
  return { refused: registerAnywhere() }
}

/**
 * A key pressed in the window while a key is being recorded: taken from the
 * menu and the page, and handed to the recorder. Returns whether it was.
 */
export function recordingKey(
  win: BrowserWindow,
  input: { type: string; code: string; key: string; alt: boolean; control: boolean; shift: boolean; meta: boolean }
): boolean {
  if (!recording || input.type !== 'keyDown') return false
  win.webContents.send('lanes:edgeRecKey', {
    code: input.code,
    key: input.key,
    altKey: input.alt,
    ctrlKey: input.control,
    shiftKey: input.shift,
    metaKey: input.meta
  })
  return true
}

/** Let go of every key held anywhere, as the app quits. */
export function releaseEdgeKeys(): void {
  globalShortcut.unregisterAll()
  registered = []
}

/**
 * The Shortcuts menu: the edge menu itself, each shortcut with its key (and,
 * a key that types a character, without one — it is still the window's), and
 * the panel where they are given keys.
 */
export function edgeMenuTemplate(): MenuItemConstructorOptions {
  const mac = process.platform === 'darwin'
  const menu = items.find((x) => x.id === '_menu')
  const quick = items.find((x) => x.id === '_prompt')
  const acc = (key: string | undefined): string | undefined => (key ? (acceleratorOf(key, mac) ?? undefined) : undefined)
  const shortcuts = items.filter((x) => x.id !== '_menu' && x.id !== '_edit' && x.id !== '_prompt')
  return {
    label: t('Shortcuts'),
    submenu: [
      { label: t('Quick Menu'), accelerator: acc(menu?.key), click: () => go('_menu', false) },
      { label: t('Quick Prompt'), accelerator: acc(quick?.key), click: () => go('_prompt', false) },
      ...(shortcuts.length ? [{ type: 'separator' as const }] : []),
      ...shortcuts.map((x) => ({ label: x.title, accelerator: acc(x.key), click: () => go(x.id, false) })),
      { type: 'separator' },
      { label: t('Shortcuts and Keys…'), click: () => go('_edit', false) }
    ]
  }
}

/**
 * Lanes' own accelerator, or none when a shortcut took its key — the person
 * was told what the key did and said *Use it anyway*. Two items with one
 * accelerator would leave it to chance which one the key runs.
 */
export function ownKey(accelerator: string): string | undefined {
  const norm = (a: string): string =>
    a
      .split('+')
      .map((x) => (/^(CmdOrCtrl|CommandOrControl|Cmd|Command)$/i.test(x) ? 'Command' : /^(Option|Alt)$/i.test(x) ? 'Alt' : /^(Ctrl|Control)$/i.test(x) ? 'Control' : x))
      .map((x) => x.toLowerCase())
      .sort()
      .join('+')
  const want = norm(accelerator)
  const mac = process.platform === 'darwin'
  return items.some((x) => x.key && acceleratorOf(x.key, mac) && norm(acceleratorOf(x.key, mac)!) === want) ? undefined : accelerator
}

/** For a driven check: the Shortcuts menu's item for `id` run, as its accelerator would run it. */
export function edgeGoForCheck(id: string): void {
  go(id, false)
}
