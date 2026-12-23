import { k } from './i18n.ts'

/**
 * THE QUICK MENU AT THE RIGHT EDGE: WHAT IT KEEPS, AND ITS KEYS.
 *
 * Touch the window's right edge and a column of tiles slides in: the
 * shortcuts you keep there — a plugin's section, a page, a note, something to
 * do — then Plugins, Pages and Notes, each a list with a search, and the
 * button to add a shortcut and the panel where they are put in order and
 * given keys (components/EdgeMenu.tsx). Each shortcut can have a key of its
 * own, in Lanes, and — the globe switched on — anywhere on the Mac
 * (main/edgeKeys.ts).
 *
 * Pure, with no electron and no DOM in it: the window, main and
 * checks/edge-keys.mjs read the same rules.
 */

/** What a shortcut opens, by its address's first word. */
export type EdgeKind = 'plugin' | 'ritual' | 'page' | 'note' | 'action'

/**
 * One shortcut kept on the edge. `id` is an address that says its kind:
 * `plugin:<plugin>/<section>`, `ritual:<plugin>/<ritual>`, `page:<vault path>`,
 * `note:<vault path>`, `action:<name>`. `key`, a chord as `comboOf` writes it
 * (`⌃⌥T`, `⌥⌘1`, `F5`); `anywhere`, whether that key also works with another
 * app in front.
 */
export interface EdgePin {
  id: string
  key?: string
  anywhere?: boolean
}

/** How the column comes out: at a touch of the edge, after a moment's rest there, or only by its key. */
export type EdgeOpen = 'touch' | 'pause' | 'key'

export interface EdgeMenuPrefs {
  open: EdgeOpen
  /** The shortcuts' names beside their tiles, or only over the one under the pointer. */
  names: 'hover' | 'always'
  /** The tile under the pointer, and its neighbours a little, grown. */
  magnify: boolean
  /** The menu's own key: opens it with the first tile selected (`⌥8` to start). Empty is none. */
  menuKey: string
  menuAnywhere: boolean
  /**
   * The quick prompt's key (shared/quick.ts): it always works with any app in
   * front — that is the whole of it — so it is never a key that types a
   * character, and there is no globe to switch. Empty is none.
   */
  promptKey: string
  /**
   * The shortcuts, in their order. Null until they are first changed: the
   * column is then made from what there is — the plugins' sections, home,
   * the pages and notes starred, a new thread (`defaultPins`) — so it follows
   * a star given or taken until it is yours.
   */
  pins: EdgePin[] | null
}

export const EDGE_DEFAULTS: EdgeMenuPrefs = {
  open: 'touch',
  names: 'hover',
  magnify: true,
  menuKey: '⌥8',
  menuAnywhere: false,
  promptKey: '⌃⇧Space',
  pins: null
}

/** The most shortcuts kept: the column has to fit a window. */
export const MAX_PINS = 24

/** The things to do a shortcut can be, by name. */
export const ACTIONS = ['thread', 'note', 'search', 'open-page', 'pages', 'graph', 'home', 'read'] as const
export type EdgeAction = (typeof ACTIONS)[number]

export function kindOf(id: string): EdgeKind | null {
  const cut = id.indexOf(':')
  const kind = cut > 0 ? id.slice(0, cut) : ''
  return kind === 'plugin' || kind === 'ritual' || kind === 'page' || kind === 'note' || kind === 'action' ? kind : null
}

/** What an address names after its kind: a path, `<plugin>/<section>`, an action's name. */
export function targetOf(id: string): string {
  return id.slice(id.indexOf(':') + 1)
}

/** Whether an address is one this build can open: a kind it knows, something after it, no climbing out of the vault. */
export function isEdgeId(id: unknown): id is string {
  if (typeof id !== 'string' || id.length > 600) return false
  const kind = kindOf(id)
  const rest = targetOf(id)
  if (!kind || !rest || /[\0\n\r]/.test(rest)) return false
  if (kind === 'action') return (ACTIONS as readonly string[]).includes(rest)
  if (kind === 'page' || kind === 'note') return !rest.startsWith('/') && !rest.split('/').includes('..')
  return /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*$/i.test(rest)
}

/* ---------- keys ---------- */

const MODS = '⌃⌥⇧⌘'

/** A physical key's name on a keycap, by the keydown's `code`; null for one that cannot be a shortcut's. */
export function keyNameOf(code: string): string | null {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3)
  if (/^Digit[0-9]$/.test(code)) return code.slice(5)
  if (/^F([1-9]|1[0-9])$/.test(code)) return code
  const named: Record<string, string> = {
    Space: 'Space',
    Comma: ',',
    Period: '.',
    Slash: '/',
    Semicolon: ';',
    Quote: "'",
    BracketLeft: '[',
    BracketRight: ']',
    Backslash: '\\',
    Minus: '-',
    Equal: '=',
    Backquote: '`',
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→'
  }
  return named[code] ?? null
}

const KEY_NAMES = new Set([
  ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',
  ...Array.from({ length: 19 }, (_, i) => `F${i + 1}`),
  'Space', ',', '.', '/', ';', "'", '[', ']', '\\', '-', '=', '`', '↑', '↓', '←', '→'
])

/** What of a keydown makes a chord. */
export interface KeyLike {
  code: string
  ctrlKey: boolean
  altKey: boolean
  shiftKey: boolean
  metaKey: boolean
}

export function modsOf(e: Omit<KeyLike, 'code'>): string {
  return (e.ctrlKey ? '⌃' : '') + (e.altKey ? '⌥' : '') + (e.shiftKey ? '⇧' : '') + (e.metaKey ? '⌘' : '')
}

/** A keydown as a chord, `⌃⌥⇧⌘` in the Mac's order and then the key; null for a modifier alone or a key no shortcut takes. */
export function comboOf(e: KeyLike): string | null {
  const key = keyNameOf(e.code || '')
  return key ? modsOf(e) + key : null
}

/** A chord taken apart, its modifiers and its key, or null for anything that is not one. */
export function parseCombo(s: unknown): { mods: string; key: string } | null {
  if (typeof s !== 'string' || !s || s.length > 12) return null
  let i = 0
  let last = -1
  while (i < s.length && MODS.includes(s[i])) {
    const at = MODS.indexOf(s[i])
    if (at <= last) return null
    last = at
    i++
  }
  const key = s.slice(i)
  return KEY_NAMES.has(key) ? { mods: s.slice(0, i), key } : null
}

/** The keycaps a chord is drawn as. */
export function partsOf(s: string | null | undefined): string[] {
  const c = parseCombo(s)
  return c ? [...c.mods, c.key] : []
}

export const isFKey = (key: string): boolean => /^F[0-9]+$/.test(key)

/**
 * Whether a chord can be a shortcut's key: ⌘, ⌥ or ⌃ with it, or an F-key on
 * its own. A key alone, or with only ⇧, is a letter being typed.
 */
export function keyAllowed(s: string): boolean {
  const c = parseCombo(s)
  return Boolean(c && (/[⌃⌥⌘]/.test(c.mods) || isFKey(c.key)))
}

/**
 * Whether a chord types a character: ⌥ and a key, with no ⌘ or ⌃ — `⌥T` is
 * `†`, and `⌥8` is `{` on a German Mac. Such a key opens its shortcut only
 * with the caret out of a field, is no menu accelerator (that would take the
 * character from every field and page), and cannot work anywhere on the Mac.
 */
export function typesCharacter(s: string): boolean {
  const c = parseCombo(s)
  return Boolean(c && !/[⌃⌘]/.test(c.mods) && !isFKey(c.key))
}

/** A chord as electron's accelerator, `Control+Alt+T`; null for one that types a character. */
export function acceleratorOf(s: string, mac = true): string | null {
  const c = parseCombo(s)
  if (!c || typesCharacter(s)) return null
  const mod: Record<string, string> = { '⌃': 'Control', '⌥': 'Alt', '⇧': 'Shift', '⌘': mac ? 'Command' : 'Super' }
  const key: Record<string, string> = { '↑': 'Up', '↓': 'Down', '←': 'Left', '→': 'Right' }
  return [...[...c.mods].map((m) => mod[m]), key[c.key] ?? c.key].join('+')
}

/** A chord as words, for a screen reader: `Control Option T`. */
export function spokenOf(s: string): string {
  const n: Record<string, string> = { '⌃': 'Control', '⌥': 'Option', '⇧': 'Shift', '⌘': 'Command' }
  return partsOf(s)
    .map((p) => n[p] ?? p)
    .join(' ')
}

/** Whether a keydown is the chord: by the physical key, as the app's own keys are read. */
export function isCombo(e: KeyLike, s: string | null | undefined): boolean {
  return Boolean(s) && comboOf(e) === s
}

/* ---------- what a key could already be ---------- */

/** A key Lanes or the Mac already has, and what it does there (words for `t`). */
export interface KnownKey {
  combo: string
  what: string
}

/** Lanes' own keys (docs/keys.md), each as what it already does. Plugins' section keys are added where they are known. */
export const LANES_KEYS: readonly KnownKey[] = [
  { combo: '⌘K', what: k('searches your threads and notes') },
  { combo: '⇧⌘K', what: k('finds in the browser') },
  { combo: '⌘O', what: k('opens a page by name') },
  { combo: '⌘T', what: k('opens a new tab') },
  { combo: '⇧⌘T', what: k('opens the tab you just closed') },
  { combo: '⌘N', what: k('makes a new note') },
  { combo: '⌘E', what: k('switches a note between WRITE and READ') },
  { combo: '⌘W', what: k('closes the tab') },
  { combo: '⇧⌘W', what: k('closes the window') },
  { combo: '⌘R', what: k('loads the page again') },
  { combo: '⇧⌘R', what: k('loads the window again') },
  { combo: '⌘F', what: k('finds in the pane') },
  { combo: '⌘G', what: k('finds the next match') },
  { combo: '⇧⌘G', what: k('finds the next match') },
  { combo: '⌘A', what: k('selects the pane') },
  { combo: '⌘Z', what: k('undoes') },
  { combo: '⇧⌘Z', what: k('redoes') },
  { combo: '⌘C', what: k('copies') },
  { combo: '⌘V', what: k('pastes') },
  { combo: '⌘X', what: k('cuts') },
  { combo: '⌘,', what: k('opens Settings') },
  { combo: '⌘\\', what: k('shows or hides the second pane') },
  { combo: '⌘[', what: k('goes back') },
  { combo: '⌘]', what: k('goes forward') },
  { combo: '⌘=', what: k('makes the text larger') },
  { combo: '⌘-', what: k('makes the text smaller') },
  { combo: '⌘0', what: k('sets the text to its size') },
  { combo: '⌘B', what: k('makes words bold') },
  { combo: '⌘I', what: k('makes words italic') },
  { combo: '⌥⌘M', what: k('comments on the selection') },
  { combo: '⌥⌘R', what: k('reads aloud') },
  { combo: '⌥⌘.', what: k('stops reading aloud') },
  { combo: '⌘Q', what: k('quits Lanes') },
  { combo: '⌘H', what: k('hides Lanes') },
  { combo: '⌘M', what: k('minimises the window') },
  { combo: '⌥1', what: k('shows or hides the browser') },
  { combo: '⌥2', what: k('shows or hides the second pane') },
  { combo: '⌥3', what: k('gives the page the whole window') },
  { combo: '⌥4', what: k('opens home') },
  { combo: '⌥5', what: k('opens the graph') },
  { combo: '⌥6', what: k('opens the Pages bar') },
  { combo: '⌥0', what: k('folds the bars away') },
  { combo: '⌥↑', what: k('steps through the browser') },
  { combo: '⌥↓', what: k('steps through the browser') },
  ...Array.from({ length: 9 }, (_, i) => ({ combo: `⌘${i + 1}`, what: k('goes to a tab by its place') })),
  ...Array.from({ length: 9 }, (_, i) => ({ combo: `⌥⌘${i + 1}`, what: k('opens a page starred, by its place') }))
]

/** Keys the Mac keeps for itself whatever app is in front: a key that works anywhere cannot be one. */
export const MAC_KEYS: readonly KnownKey[] = [
  { combo: '⌘Space', what: k('opens Spotlight') },
  { combo: '⌥⌘Space', what: k('opens a Finder search') },
  { combo: '⌃Space', what: k('switches the input source') },
  { combo: '⌃⌥Space', what: k('switches the input source') },
  { combo: '⇧⌘3', what: k('takes a screenshot') },
  { combo: '⇧⌘4', what: k('takes a screenshot') },
  { combo: '⇧⌘5', what: k('opens the screenshot tools') },
  { combo: '⌃⌘Q', what: k('locks the screen') },
  { combo: '⌃⌘F', what: k('puts an app in full screen') },
  { combo: '⌃⌘Space', what: k('opens the emoji picker') },
  { combo: '⌃↑', what: k('opens Mission Control') },
  { combo: '⌃↓', what: k('shows the app’s windows') },
  { combo: '⌃←', what: k('moves to the space on the left') },
  { combo: '⌃→', what: k('moves to the space on the right') },
  { combo: '⌘Q', what: k('quits the app in front') },
  { combo: '⌘H', what: k('hides the app in front') },
  { combo: '⌘W', what: k('closes the window in front') },
  { combo: '⌘M', what: k('minimises the window in front') },
  { combo: '⌘C', what: k('copies') },
  { combo: '⌘V', what: k('pastes') },
  { combo: '⌘X', what: k('cuts') },
  { combo: '⌘Z', what: k('undoes') },
  { combo: '⌘A', what: k('selects all') },
  { combo: '⌘S', what: k('saves') },
  { combo: '⌘P', what: k('prints') },
  { combo: '⌘F', what: k('finds') },
  { combo: '⌘N', what: k('makes a new window') },
  { combo: '⌘T', what: k('opens a new tab') },
  { combo: '⌘,', what: k('opens the app’s settings') }
]

/** What a key the person typed would clash with, if anything. */
export type Clash =
  | { kind: 'other'; other: string; text: string }
  | { kind: 'lanes'; text: string }
  | { kind: 'mac'; text: string }

/**
 * Whether `combo`, wanted for `id` (`_menu` for the menu's own key, `_prompt`
 * for the quick prompt's), is already another shortcut's, one of Lanes' own
 * (with the plugins' section keys in `extra`), or — for a key that works
 * anywhere — one the Mac keeps. The words are `t` keys; `other` names the
 * shortcut that has it.
 */
export function clashOf(
  prefs: Pick<EdgeMenuPrefs, 'menuKey'> & Partial<Pick<EdgeMenuPrefs, 'promptKey'>>,
  pins: readonly EdgePin[],
  id: string,
  combo: string,
  anywhere: boolean,
  extra: readonly KnownKey[] = []
): Clash | null {
  if (id !== '_menu' && prefs.menuKey === combo) return { kind: 'other', other: '_menu', text: k('is already the key for {name}.') }
  if (id !== '_prompt' && prefs.promptKey === combo) return { kind: 'other', other: '_prompt', text: k('is already the key for {name}.') }
  const other = pins.find((p) => p.id !== id && p.key === combo)
  if (other) return { kind: 'other', other: other.id, text: k('is already the key for {name}.') }
  const lanes = [...extra, ...LANES_KEYS].find((x) => x.combo === combo)
  if (lanes) return { kind: 'lanes', text: lanes.what }
  if (anywhere) {
    const mac = MAC_KEYS.find((x) => x.combo === combo)
    if (mac) return { kind: 'mac', text: mac.what }
  }
  return null
}

/**
 * `pins` with `id`'s key set (or taken off, `key` null). A key given is taken
 * from whichever other shortcut had it — the person was told, and said Move
 * it here — and the globe goes with the key when it is taken off.
 */
export function withKey(pins: readonly EdgePin[], id: string, key: string | null): EdgePin[] {
  return pins.map((p) => {
    if (p.id === id) {
      if (key) return { ...p, key }
      const { key: _gone, anywhere: _too, ...rest } = p
      return rest
    }
    if (key && p.key === key) {
      const { key: _taken, anywhere: _too, ...rest } = p
      return rest
    }
    return p
  })
}

/** `pins` with `from` put where `to` stands (before it), or at the end with no `to`. */
export function movedPin(pins: readonly EdgePin[], from: string, to: string | null): EdgePin[] {
  const moving = pins.find((p) => p.id === from)
  if (!moving || from === to) return pins.slice()
  const rest = pins.filter((p) => p.id !== from)
  const at = to ? rest.findIndex((p) => p.id === to) : -1
  rest.splice(at < 0 ? rest.length : at, 0, moving)
  return rest
}

/** `pins` with `id` one place up (`-1`) or down (`1`). */
export function steppedPin(pins: readonly EdgePin[], id: string, by: -1 | 1): EdgePin[] {
  const i = pins.findIndex((p) => p.id === id)
  const j = i + by
  if (i < 0 || j < 0 || j >= pins.length) return pins.slice()
  const out = pins.slice()
  const [p] = out.splice(i, 1)
  out.splice(j, 0, p)
  return out
}

/**
 * The column as it starts, before it is first changed: each plugin's sections,
 * home, the pages starred (six at most), the notes starred (two), a new
 * thread. Made from what there is each time, so a star given shows at once.
 */
export function defaultPins(have: {
  sections: readonly string[]
  home: string | null
  pages: readonly string[]
  notes: readonly string[]
}): EdgePin[] {
  const ids = [
    ...have.sections.map((s) => `plugin:${s}`),
    ...(have.home && !have.pages.includes(have.home) ? [`page:${have.home}`] : []),
    ...have.pages.slice(0, 6).map((p) => `page:${p}`),
    ...have.notes.slice(0, 2).map((n) => `note:${n}`),
    'action:thread'
  ]
  return [...new Set(ids)].map((id) => ({ id }))
}

/**
 * The prefs a state file holds, read field by field: a hand-edited file with
 * one wrong value keeps the rest, and a shortcut whose address or key is no
 * good is passed over, not trusted.
 */
export function edgePrefsIn(v: unknown): EdgeMenuPrefs {
  const o = typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
  const pins = Array.isArray(o.pins) ? pinsIn(o.pins) : null
  return {
    open: o.open === 'touch' || o.open === 'pause' || o.open === 'key' ? o.open : EDGE_DEFAULTS.open,
    names: o.names === 'always' || o.names === 'hover' ? o.names : EDGE_DEFAULTS.names,
    magnify: typeof o.magnify === 'boolean' ? o.magnify : EDGE_DEFAULTS.magnify,
    menuKey: o.menuKey === '' || (typeof o.menuKey === 'string' && keyAllowed(o.menuKey)) ? o.menuKey : EDGE_DEFAULTS.menuKey,
    menuAnywhere: o.menuAnywhere === true,
    promptKey:
      o.promptKey === '' || (typeof o.promptKey === 'string' && keyAllowed(o.promptKey) && !typesCharacter(o.promptKey))
        ? o.promptKey
        : EDGE_DEFAULTS.promptKey,
    pins
  }
}

function pinsIn(list: unknown[]): EdgePin[] {
  const seen = new Set<string>()
  const keys = new Set<string>()
  const out: EdgePin[] = []
  for (const p of list) {
    if (typeof p !== 'object' || p === null) continue
    const { id, key, anywhere } = p as Record<string, unknown>
    if (!isEdgeId(id) || seen.has(id)) continue
    seen.add(id)
    const pin: EdgePin = { id }
    if (typeof key === 'string' && keyAllowed(key) && !keys.has(key)) {
      keys.add(key)
      pin.key = key
      if (anywhere === true && !typesCharacter(key)) pin.anywhere = true
    }
    out.push(pin)
    if (out.length >= MAX_PINS) break
  }
  return out
}

/* ---------- what main is handed for its menu and the keys anywhere ---------- */

/**
 * One shortcut as main puts it in the Shortcuts menu — its key (empty for
 * none) the item's accelerator — and, with `anywhere`, registers it with the
 * Mac. `_menu` is the edge menu's own key, `_prompt` the quick prompt's.
 */
export interface EdgeKeyItem {
  id: string
  title: string
  key: string
  anywhere: boolean
}

/** The list the window hands main, checked: addresses it knows, keys that are keys, each key once, words not too long. */
export function edgeKeysIn(v: unknown): EdgeKeyItem[] {
  if (!Array.isArray(v)) return []
  const out: EdgeKeyItem[] = []
  const keys = new Set<string>()
  for (const x of v.slice(0, MAX_PINS + 1)) {
    if (typeof x !== 'object' || x === null) continue
    const { id, title, key, anywhere } = x as Record<string, unknown>
    if (!(id === '_menu' || id === '_edit' || id === '_prompt' || isEdgeId(id))) continue
    if (typeof title !== 'string' || typeof key !== 'string') continue
    // The quick prompt's key is a key anywhere or none: one that types a character is dropped.
    const kept = key && keyAllowed(key) && !keys.has(key) && !(id === '_prompt' && typesCharacter(key)) ? key : ''
    if (kept) keys.add(kept)
    const everywhere = id === '_prompt' || anywhere === true
    out.push({ id, title: title.slice(0, 120), key: kept, anywhere: Boolean(kept) && everywhere && !typesCharacter(kept) })
  }
  return out
}
