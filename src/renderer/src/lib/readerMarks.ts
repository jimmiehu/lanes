import type { SpeakAt } from '@shared/speech'
import { readerState, subscribeReader, type ReadTarget } from './reader'

/**
 * WHERE THE READING IS, ON THE PAGE.
 *
 * The segment being read is washed with `--speak`, by the CSS Custom Highlight
 * API — the way find marks its hits — so nothing is put into the note or the
 * transcript and nothing can be left behind. READ wraps every block in a
 * marker carrying its source lines (`data-md-from` / `data-md-to`), a thread
 * marks each message by its place and each run of prose in it, and your own
 * message is one run of literal text: so a segment's place (shared/speech.ts)
 * is found by attribute, wherever its pane is and whenever it is drawn again.
 *
 * The pane FOLLOWS the reading — a new segment out of sight is brought up —
 * while you are following it: when the one before was in view. Scroll away to
 * read something else and it is left where you put it; the status bar's ⌖, or
 * its title, brings you back.
 *
 * A note in WRITE has no blocks drawn to wash (the editor draws only the lines
 * near the screen); it is read all the same.
 */

const NAME = 'lanes-speak'

type HighlightRegistry = Map<string, unknown>
const registry = (): HighlightRegistry | null =>
  (globalThis.CSS as unknown as { highlights?: HighlightRegistry } | undefined)?.highlights ?? null

/** The element a target is drawn in: its pane's scroller, when it is on screen. */
function scopeOf(target: ReadTarget): HTMLElement | null {
  const key = target.kind === 'note' ? `note:${target.path}` : `chat:${target.id}`
  return document.querySelector<HTMLElement>(`[data-speak-scope="${CSS.escape(key)}"]`)
}

function blockIn(root: Element, block: { from: number; to: number }): Element | null {
  for (const el of root.querySelectorAll(`[data-md-from="${block.from}"][data-md-to="${block.to}"]`)) {
    // Another note embedded in this one draws its own blocks by its own lines.
    if (!el.parentElement?.closest('[data-embed]')) return el
  }
  return null
}

/** The words of a segment, as a range in the page — or null where it is not drawn. */
export function rangeOf(scope: Element, at: SpeakAt): Range | null {
  if (!at) return null
  const r = document.createRange()
  if ('you' in at) {
    const node = scope.querySelector(`[data-msg-at="${at.msg}"] [data-speak-piece="you"]`)?.firstChild
    if (!node || node.nodeType !== Node.TEXT_NODE) return null
    const len = (node.textContent ?? '').length
    r.setStart(node, Math.min(at.you.start, len))
    r.setEnd(node, Math.min(at.you.end, len))
    return r
  }
  const root = 'msg' in at ? scope.querySelector(`[data-msg-at="${at.msg}"] [data-speak-piece="${at.piece}"]`) : scope
  const el = root ? blockIn(root, at.block) : null
  if (!el) return null
  r.selectNodeContents(el)
  return r
}

function seen(scope: HTMLElement, r: Range): boolean {
  const box = r.getBoundingClientRect()
  const view = scope.getBoundingClientRect()
  if (!box.height) return false
  return box.bottom > view.top + 8 && box.top < view.bottom - 8
}

/** Bring a range up to the upper third of its scroller, if it is not already well in view. */
function bring(scope: HTMLElement, r: Range, smooth = true): void {
  const box = r.getBoundingClientRect()
  const view = scope.getBoundingClientRect()
  if (!box.height) return
  // The compact bar sits over the scroller's top once the head has gone.
  const top = view.top + 56
  const bottom = view.bottom - 40
  if (box.top >= top && box.bottom <= bottom) return
  const y = scope.scrollTop + (box.top - view.top) - Math.max(56, view.height * 0.28)
  scope.scrollTo({ top: Math.max(0, y), behavior: smooth ? 'smooth' : 'auto' })
}

let lastKey = ''
let lastRange: Range | null = null

function apply(): void {
  const reg = registry()
  const s = readerState()
  const seg = s.job?.segments[s.at]
  const scope = s.job ? scopeOf(s.job.target) : null
  const range = scope && seg ? rangeOf(scope, seg.at) : null
  if (!reg || !s.job || !range || !scope) {
    reg?.delete(NAME)
    if (!s.job) {
      lastKey = ''
      lastRange = null
    }
    return
  }
  const key = `${s.job.n}:${s.at}`
  if (key !== lastKey) {
    const fresh = !lastKey.startsWith(`${s.job.n}:`)
    // Following, if the last segment was in view as this one began — or this
    // is where the reading starts.
    const watching = fresh || !lastRange || !lastRange.startContainer.isConnected || seen(scope, lastRange)
    if (watching) bring(scope, range)
    lastKey = key
  }
  lastRange = range
  const Hl = (globalThis as unknown as { Highlight?: new (...r: Range[]) => { priority: number } }).Highlight
  if (!Hl) return
  const h = new Hl(range)
  // Under find's marks, which are an answer you asked for just now.
  h.priority = -1
  reg.set(NAME, h)
}

/**
 * Bring the segment being read into view — the status bar's title, once its
 * tab is in front. Tried over a few frames: the tab may only just be drawing.
 */
export function showReading(): void {
  let tries = 0
  const go = (): void => {
    const s = readerState()
    const seg = s.job?.segments[s.at]
    const scope = s.job ? scopeOf(s.job.target) : null
    const range = scope && seg ? rangeOf(scope, seg.at) : null
    if (scope && range) {
      bring(scope, range)
      apply()
      return
    }
    if (++tries < 20) requestAnimationFrame(go)
  }
  requestAnimationFrame(go)
}

let installed = false

/** Once, from App: the wash follows the reader, and is put back when a pane draws again. */
export function installReaderMarks(): void {
  if (installed) return
  installed = true
  subscribeReader(apply)
  // A tab switched back to, a pane redrawn, a reply grown: the range is found again.
  setInterval(() => {
    if (readerState().job) apply()
  }, 700)
}
