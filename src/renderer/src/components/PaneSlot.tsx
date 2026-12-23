import { useLayoutEffect, useRef, useState } from 'react'
import { GUTTER } from '../lib/layout'

/**
 * The thread pane folding away and coming back, as a slide rather than a cut.
 *
 * It slides only between the two layouts that keep the note pane where it is:
 * both panes side by side, and the note pane alone — the fold a two-finger
 * swipe makes, and ⌥2 from the note pane. Every other change of what is on
 * screen stays a cut: ⌥⇥ swapping which lone pane shows is not a fold, and a
 * page given the whole window takes it at once, as the rail does there.
 *
 * Same length and curve as the rail's (Rail.tsx, `RailShell`), and the same
 * two rules that make that read as sliding rather than squashing:
 *
 * - The pane is held at the width it has open and clipped, never reflowed
 *   through every width on the way. Here it is pinned to the slot's RIGHT
 *   edge by layout rather than by a transform kept in step, so the edge it
 *   hangs from and the pane can never come apart mid-slide.
 * - It is in the tree only while it is on screen or on its way off.
 *
 * While it slides, the slot is a width in pixels moving on the rail's curve,
 * so the edge covers the distance as evenly as the rail's does; at rest it is
 * a share of the row again (r/(1−r) beside the note pane's 1, the seam's
 * r : (1−r)), measured so the two are the same width at the hand-over and
 * nothing snaps.
 */

export const SLIDE_MS = 300
const EASE = 'cubic-bezier(.4,0,.2,1)'
const BOTH = '0,1'
const NOTES = '1'

export type Slide = {
  /** `out` folds the thread pane away; `in` brings it back. */
  dir: 'in' | 'out'
  /** Where the slot is now, or headed: shut, or open. */
  folded: boolean
  /** The pane's open width, measured; null for the one render before it is. */
  width: number | null
}

/** Whether the slot is on its way, rather than set at where it starts. */
const travelling = (s: Slide): boolean => s.width !== null && (s.dir === 'out' ? s.folded : !s.folded)

const dirOf = (from: string, to: string): Slide['dir'] | null =>
  from === BOTH && to === NOTES ? 'out' : from === NOTES && to === BOTH ? 'in' : null

/**
 * Whether the thread pane is sliding, and which way. `layout` is what is on
 * screen: `0,1`, `0`, `1`, or `page` for a page given the whole window.
 *
 * Decided in the very render that changes the layout, from the layout last
 * drawn, so the leaving pane is never out of the tree for a frame and back: a
 * thread drawn again from nothing would lose its place on the way out.
 */
export function usePaneSlide(
  layout: string,
  share: number
): { slot: React.RefObject<HTMLDivElement | null>; slide: Slide | null; drawn: boolean } {
  const slot = useRef<HTMLDivElement | null>(null)
  const last = useRef(layout)
  const shareNow = useRef(share)
  shareNow.current = share
  const [slide, setSlide] = useState<Slide | null>(null)
  const prior = useRef(slide)
  prior.current = slide

  const starting = last.current !== layout ? dirOf(last.current, layout) : null
  // Turned back halfway, it heads the other way from where it is, on the
  // same transition; otherwise it starts from rest, open going out and shut
  // coming in, and only sets off once it is measured and drawn there.
  const turned = Boolean(starting && slide && slide.dir !== starting && slide.width !== null)
  const now: Slide | null = starting
    ? turned
      ? { dir: starting, folded: starting === 'out', width: slide!.width }
      : { dir: starting, folded: starting === 'in', width: null }
    : slide

  useLayoutEffect(() => {
    const was = last.current
    last.current = layout
    if (was === layout) return
    const dir = dirOf(was, layout)
    if (!dir) {
      setSlide(null)
      return
    }
    const before = prior.current
    let a = 0
    let b = 0
    if (before && before.dir !== dir && before.width !== null) {
      setSlide({ dir, folded: dir === 'out', width: before.width })
    } else {
      // Both ways the pane is held at its open width: what the split gives it
      // of the room between the slot's left edge and the note pane's right
      // one, neither of which moves while the slot does.
      const el = slot.current
      const next = el?.nextElementSibling
      const width =
        el && next
          ? Math.max(0, (next.getBoundingClientRect().right - el.getBoundingClientRect().left - GUTTER) * shareNow.current)
          : null
      setSlide({ dir, folded: dir === 'in', width })
      // Drawn at the start in pixels first, then set off two frames later: a
      // width that changes in the same frame it is first given has nothing to
      // transition FROM — and coming in, the slot is not even there yet.
      a = requestAnimationFrame(() => {
        b = requestAnimationFrame(() => setSlide((s) => (s ? { ...s, folded: !s.folded } : s)))
      })
    }
    const done = setTimeout(() => setSlide(null), SLIDE_MS + 100)
    return () => {
      cancelAnimationFrame(a)
      cancelAnimationFrame(b)
      clearTimeout(done)
    }
  }, [layout])

  return { slot, slide: now, drawn: now !== null }
}

/**
 * The thread pane's place in the row. At rest it is a flex item like any
 * other; while sliding it is the box that opens and shuts, with the pane
 * hanging from its right edge at full width.
 */
export function PaneSlot({
  slot,
  slide,
  grow,
  estimate,
  children
}: {
  slot: React.RefObject<HTMLDivElement | null>
  slide: Slide | null
  /** Its share of the row at rest: r/(1−r) beside the note pane's 1, or 1 alone. */
  grow: number
  /** The pane's open width, for the one render before it is measured. */
  estimate: number
  children: React.ReactNode
}): React.JSX.Element {
  const folded = slide?.folded ?? false
  const going = slide ? travelling(slide) : false
  return (
    <div
      ref={slot}
      data-pane-slot={!slide ? 'open' : slide.dir === 'out' ? 'folding' : 'unfolding'}
      style={{
        flex: folded ? '0 0 0px' : slide && slide.width !== null ? `0 0 ${slide.width}px` : `${grow} 1 0`,
        // The gutter goes with it, or the note pane would land 10px short and
        // then jump the last 10 when the slot leaves the row.
        marginRight: folded ? -GUTTER : 0,
        minWidth: 0,
        display: 'flex',
        position: 'relative',
        transition: going ? `flex-basis ${SLIDE_MS}ms ${EASE}, margin-right ${SLIDE_MS}ms ${EASE}` : 'none',
        // Cut at the left edge only, where the pane slides out of frame; its
        // shadow still falls on the desk above, below and to the right.
        clipPath: slide ? 'inset(-80px -80px -80px 0)' : undefined,
        // A pane on its way out is not a place to click into.
        pointerEvents: slide?.dir === 'out' ? 'none' : undefined
      }}
    >
      <div
        style={
          slide
            ? { position: 'absolute', top: 0, bottom: 0, right: 0, width: slide.width ?? estimate, display: 'flex' }
            : { flex: 1, minWidth: 0, display: 'flex' }
        }
      >
        {children}
      </div>
    </div>
  )
}
