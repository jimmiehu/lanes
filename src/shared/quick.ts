/**
 * THE QUICK PROMPT: A FEW WORDS, FROM WHEREVER YOU ARE, INTO A THREAD.
 *
 * Its key (⌃⇧Space to start, set in Shortcuts and keys) works with any app in
 * front. A small panel comes up over whatever you are doing — Lanes stays
 * where it is — with one field to write in. ↵ starts a new thread with the
 * words and brings Lanes forward on it; ⌘↵ (or ⇥ to the other choice, then
 * ↵) sends them to the thread open in Lanes instead. esc, or a click
 * elsewhere, puts the panel away and keeps the words for next time.
 *
 * Main holds the panel (main/quickPrompt.ts), the panel's page is
 * components/QuickPrompt.tsx, and the app's window does the sending
 * (App.tsx, `fromQuick`). Pure, with no electron and no DOM in it: main, the
 * window and checks/quick-prompt.mjs read the same rules.
 */

/** Where the words go: a thread of their own, or the thread open in Lanes. */
export type QuickWhere = 'new' | 'open'

/** The thread open in Lanes, as the panel names it: its session and its title. */
export interface QuickTarget {
  id: string
  title: string
}

/** What the panel hands the app's window, through main. */
export interface QuickSend {
  text: string
  where: QuickWhere
  /** The open thread's session, for `open`: the one the panel showed, not whatever is in front by the time it lands. */
  thread: string | null
}

/** What the panel is told as it comes up: which thread is open in Lanes, if any. */
export interface QuickShow {
  target: QuickTarget | null
}

/** The most words one prompt carries: what a section's window may hand a thread, too. */
export const QUICK_MAX = 20_000

/** How wide the panel is; it is as tall as its words, from one line to `QUICK_TALLEST`. */
export const QUICK_WIDTH = 620
export const QUICK_SHORTEST = 96
export const QUICK_TALLEST = 420

/** A title, cut to what the panel's footer has room for. */
export const QUICK_TITLE_MAX = 60

const isSession = (id: unknown): id is string => typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id)

/** A title as one line, cut to its room with an ellipsis. */
export function shortTitle(title: string, max = QUICK_TITLE_MAX): string {
  const one = title.replace(/\s+/g, ' ').trim()
  return one.length > max ? `${one.slice(0, max - 1).trimEnd()}…` : one
}

/** The open thread the window names, checked: a session id and a title, or none. */
export function quickTargetIn(id: unknown, title: unknown): QuickTarget | null {
  if (!isSession(id)) return null
  const name = typeof title === 'string' ? title.replace(/\s+/g, ' ').trim().slice(0, 200) : ''
  return { id, title: name }
}

/**
 * What the panel hands over, checked. Words that are only space are nothing;
 * `open` needs the thread the panel was shown, and goes nowhere when there was
 * none — a new thread is never made from a press that asked for the open one.
 */
export function quickSendIn(text: unknown, where: unknown, shown: QuickTarget | null): QuickSend | null {
  if (typeof text !== 'string' || !text.trim()) return null
  const words = text.slice(0, QUICK_MAX)
  if (where === 'new') return { text: words, where: 'new', thread: null }
  if (where === 'open' && shown) return { text: words, where: 'open', thread: shown.id }
  return null
}

/** A rectangle on a screen, in its points. */
export interface Area {
  x: number
  y: number
  width: number
  height: number
}

/**
 * Where the panel stands on the screen you are on: across its middle, its top
 * a quarter of the way down — where Spotlight's field is, so the eye is
 * already there. Narrower than `QUICK_WIDTH` only on a screen that is.
 */
export function quickPlace(area: Area, height: number): Area {
  const width = Math.min(QUICK_WIDTH, Math.max(320, area.width - 40))
  const h = Math.max(QUICK_SHORTEST, Math.min(QUICK_TALLEST, Math.round(height), area.height - 40))
  return {
    x: Math.round(area.x + (area.width - width) / 2),
    y: Math.round(area.y + Math.min(area.height * 0.24, area.height - h - 20)),
    width,
    height: h
  }
}

/**
 * Which of the panel's two choices a key makes: ↵ the one chosen, ⌘↵ the
 * other one; ⇧↵ is a new line, and a key while letters are still being
 * composed (an accent, a Japanese word) is the composer's, never a send.
 */
export function quickKeyAction(
  e: { key: string; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean; isComposing?: boolean },
  chosen: QuickWhere,
  canOpen: boolean
): QuickWhere | null {
  if (e.key !== 'Enter' || e.isComposing || e.shiftKey || e.altKey) return null
  const other: QuickWhere = chosen === 'new' ? 'open' : 'new'
  const want = e.metaKey || e.ctrlKey ? other : chosen
  if (want === 'open' && !canOpen) return 'new'
  return want
}
