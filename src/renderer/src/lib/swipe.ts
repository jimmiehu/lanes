/**
 * A SWIPE, TOLD FROM A SCROLL — what the two-finger trackpad swipe that folds
 * the left of the window away and brings it back (App.tsx, "the trackpad") is
 * read from. macOS sends that swipe as `wheel` events with sideways delta,
 * exactly as it sends a sideways scroll, and after the fingers lift it goes
 * on sending the glide, smaller and smaller, until the glide dies or fingers
 * come down again.
 *
 * The reader is pure, so a node check can play it whole runs of events
 * (checks/swipe.mjs). It is told, event by event, the deltas, when the event
 * was made, and whether something under the pointer took it; it answers a
 * swipe, to fold or to show, at the event that makes one, and nothing for the
 * rest.
 *
 * - IT HAS TO BE SIDEWAYS. Trackpads leak a little sideways delta into every
 *   vertical scroll, so an event counts only when it is mostly sideways.
 * - AND DELIBERATE. Deltas add up within a gesture and have to reach a
 *   distance no flick of noise reaches.
 * - ONE SWIPE, ONE STEP. Once a swipe fires, the rest of it counts for
 *   nothing — the rest of the stroke, and the glide after it — so one swipe is
 *   one step, never two. It is over when the wheel goes quiet, when it turns
 *   back the other way (a glide never changes direction), or when its speed,
 *   having fallen away, climbs again: a glide only ever slows, so speed
 *   climbing from the bottom of one is fingers down again for a new stroke.
 *   That last is what lets a second swipe come straight after the first,
 *   while the first one's glide is still running; waiting for quiet alone
 *   swallowed it, the whole of it.
 * - BY THE EVENTS' OWN TIMES, not by when they are heard. A window busy
 *   redrawing hears a stretch of the glide late, or all at once as one event,
 *   and a quiet that was never there would make the rest of the glide a new
 *   swipe. Speed is distance over the time between the events' own stamps, so
 *   a stretch handed over in one piece is no faster than the glide it is.
 */

export interface Wheel {
  /** Sideways delta, px. Positive: fingers moving left, with natural scrolling. */
  dx: number
  dy: number
  /** When the event was made, ms, on one clock for the whole stream: the event's own stamp. */
  at: number
  /** Something under the pointer took it — a strip that scrolls sideways, a graph — so it counts for nothing, though the gesture goes on. */
  taken?: boolean
}

export type Swipe = 'fold' | 'show'

/** An event counts only when its sideways delta is more than this many times its vertical one. */
export const SIDEWAYS = 1.2
/** How far a swipe goes before it is one, px. */
export const FAR_ENOUGH = 72
/** No wheel for this long, ms, and the gesture is over, its glide with it. */
export const QUIET = 120
/** How much faster than the bottom of the glide, px/ms, a new stroke has to get: at least this, and at least twice as fast. */
export const CLIMB = 0.3

/** Events the speed is taken over: enough that one stamp a little early or late, or one delta a little off, does not make a speed of its own. */
const SPEED_OVER = 3
/** Events in a row the speed has to keep climbing for before it is a new stroke. */
const CLIMBING = 2

/** A new reader: one for each window, fed every wheel in the order they come. */
export function swipeReader(): (w: Wheel) => Swipe | null {
  let sum = 0
  let last = -Infinity
  /** The last few sideways events that counted: each delta, and the time it was made over. */
  let recent: { dx: number; span: number }[] = []
  /** Speed of the last sideways event, px/ms. */
  let speed = 0
  /** The direction of the swipe that fired, while its wheel lasts; 0 when none. */
  let spent = 0
  /** The fastest the spent swipe went after it fired, then the slowest its glide went once it fell to half of that. */
  let peak = 0
  let trough = Infinity
  /** What came since the bottom of the glide — the start of a new stroke, when it turns out to be one — and for how many events it has climbed. */
  let fresh = 0
  let climbing = 0

  const over = (): void => {
    sum = 0
    spent = 0
    peak = 0
    trough = Infinity
    fresh = 0
    climbing = 0
  }

  return (w) => {
    const gap = w.at - last
    last = w.at
    const sideways = Math.abs(w.dx) > Math.abs(w.dy) * SIDEWAYS
    const dir = Math.sign(w.dx)
    /** The time this event's delta was made over, ms. */
    let span = gap
    if (gap > QUIET) {
      // Quiet: the gesture is over — unless what broke the quiet is the glide
      // itself, held up and handed over in one piece, as fast as it was going
      // and the same way. The first event of a new gesture was made over a
      // frame or so, not over the quiet before it.
      const held = spent !== 0 && sideways && dir === spent && Math.abs(w.dx) / gap >= speed / 4
      if (!held) {
        over()
        span = 8
      }
      recent = []
    }
    if (w.taken || !sideways) return null
    recent = [...recent.slice(1 - SPEED_OVER), { dx: Math.abs(w.dx), span }]
    const v = recent.reduce((a, e) => a + e.dx, 0) / Math.max(recent.reduce((a, e) => a + e.span, 0), 8)
    speed = v
    if (spent) {
      if (dir === spent) {
        if (trough === Infinity) {
          peak = Math.max(peak, v)
          if (v <= peak / 2) {
            trough = v
            fresh = w.dx
          }
          return null
        }
        if (v <= trough) {
          trough = v
          fresh = w.dx
          climbing = 0
          return null
        }
        fresh += w.dx
        climbing = v >= Math.max(trough * 2, trough + CLIMB) ? climbing + 1 : 0
        if (climbing < CLIMBING) return null
        // Climbing from the bottom of the glide: a new stroke, counted from
        // where it began.
        const start = fresh
        over()
        sum = start
      } else {
        // Turned back: a new swipe at once.
        over()
        sum = w.dx
      }
    } else sum += w.dx
    if (Math.abs(sum) < FAR_ENOUGH) return null
    spent = Math.sign(sum)
    sum = 0
    peak = v
    trough = Infinity
    fresh = 0
    climbing = 0
    return spent > 0 ? 'fold' : 'show'
  }
}

/** Sideways room a scroller that also runs up and down may have and still not be one meant to be scrolled across, px. */
export const SPARE = 24

/**
 * Something under the pointer that can still scroll the way you swiped, and
 * so keeps the gesture: the tab strip, a wide code block, a table, a page
 * wider than its pane. Walked up from what is under the pointer, and only
 * while it still has somewhere to go in that direction, so a strip already at
 * its end hands the swipe back rather than swallowing it. A scroller that runs
 * up and down, with a few pixels to spare sideways, is a page a little too
 * wide, not one meant to be scrolled across: it keeps none of it.
 */
export function scrollsSideways(from: EventTarget | null, dx: number): boolean {
  let el = from instanceof Element ? from : null
  const root = el?.ownerDocument.scrollingElement ?? null
  while (el) {
    const room = el.scrollWidth - el.clientWidth
    if (room > 1) {
      const s = getComputedStyle(el)
      const isRoot = el === root
      const across = isRoot ? s.overflowX !== 'hidden' && s.overflowX !== 'clip' : s.overflowX === 'auto' || s.overflowX === 'scroll'
      const upAndDown = isRoot || s.overflowY === 'auto' || s.overflowY === 'scroll'
      if (across && (room > SPARE || !upAndDown)) {
        const at = Math.abs(el.scrollLeft)
        if (dx < 0 ? at > 1 : at < room - 1) return true
      }
    }
    el = el.parentElement
  }
  return false
}

/** A wheel turned over an artifact's page, passed on by its frame: dispatched on the frame, it bubbles to the window. */
export const PAGE_WHEEL = 'lanes:page-wheel'
export type PageWheel = Wheel
