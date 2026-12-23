// The two-finger swipe, read from runs of wheel events shaped as a Mac
// trackpad sends them: a stroke that speeds up from nothing, then — for a
// flick — the glide macOS keeps sending after the fingers lift, slowing a
// little every frame, until it dies or fingers come down again and cut it
// short. At 120 and at 60 events a second.
//
// One swipe is one step, its glide included; a second swipe straight after
// the first, its glide still running, is a step of its own; a swipe that is
// a little diagonal, or gentle, still counts; a vertical scroll does not; and
// a window too busy to hear the glide in time, which then hears a stretch of
// it in one piece, does not make a second step of it.
//
// Red before (the reader in App.tsx at 0e587a8, by the time each event was
// heard, spent until 220 ms of quiet): a second swipe that came within
// 220 ms of the first's glide was swallowed whole, a gentle 80 px swipe and a
// swipe at 35° did nothing, and a busy stretch of 250 ms made the rest of a
// glide a second step.
//
// A pure module, so node rather than a running app:
//   node --experimental-strip-types checks/swipe.mjs
import { swipeReader, scrollsSideways, FAR_ENOUGH } from '../src/renderer/src/lib/swipe.ts'

let pass = 0
let fail = 0
const ok = (name, got, want) => {
  const same = JSON.stringify(got) === JSON.stringify(want)
  if (same) pass += 1
  else {
    fail += 1
    console.log(`  FAIL ${name}\n       got  ${JSON.stringify(got)}\n       want ${JSON.stringify(want)}`)
  }
}

/* ---------- making runs of events ---------- */

/**
 * A run: events one frame apart, on a clock that starts where the last run
 * ended. `pause` is time with nothing before the run.
 */
const runner = (hz = 120) => {
  const frame = 1000 / hz
  let t = 1000
  const out = []
  const api = {
    frame,
    /** Deltas, one a frame. */
    add(deltas, { dy = 0, every = frame, pause = 0, taken = false } = {}) {
      t += pause
      for (const d of deltas) {
        t += every
        out.push({ dx: d, dy: typeof dy === 'function' ? dy(d) : dy, at: t, taken })
      }
      return api
    },
    /** One event standing for a stretch of time: what a busy window hears of it. */
    lump(dx, ms) {
      t += ms
      out.push({ dx, dy: 0, at: t })
      return api
    },
    events: out
  }
  return api
}

/** Per frame at 60 events a second, scaled to the frame length. */
const per = (hz, px) => (px * 60) / hz

/** Fingers speeding up from nothing to `top` px a frame (at 60 Hz) over `ms`. */
const flickStroke = (hz, top, ms = 90) => {
  const n = Math.max(3, Math.round((ms * hz) / 1000))
  return Array.from({ length: n }, (_, k) => per(hz, (top * (k + 1)) / n))
}
/** A gentle stroke: speeding up and slowing to a stop, `total` px in all, no glide. */
const gentleStroke = (hz, total, ms = 400) => {
  const n = Math.max(4, Math.round((ms * hz) / 1000))
  const shape = Array.from({ length: n }, (_, k) => Math.sin((Math.PI * (k + 0.5)) / n))
  const sum = shape.reduce((a, b) => a + b, 0)
  return shape.map((s) => (s * total) / sum)
}
/**
 * The glide after the fingers lift: from `from` px a frame (at 60 Hz),
 * slowing by `r` a 60 Hz frame, for `ms` or until it is nothing; rounded to
 * whole pixels, as macOS sends it, so its tail stutters 2, 1, 2, 1, 1, 0.
 */
const glide = (hz, from, ms = 1500, r = 0.95, round = true) => {
  const n = Math.round((ms * hz) / 1000)
  const out = []
  let carry = 0
  for (let k = 0; k < n; k += 1) {
    const v = per(hz, from) * Math.pow(r, (k + 1) * (60 / hz))
    if (!round) out.push(v)
    else {
      carry += v
      const whole = Math.round(carry)
      carry -= whole
      out.push(whole)
    }
    if (v < 0.05) break
  }
  return out.filter((d) => d !== 0 || !round)
}
const neg = (a) => a.map((d) => -d)
const sum = (a) => a.reduce((x, y) => x + y, 0)

/** What a fresh reader says to a run: the swipes, in order. */
const read = (events) => {
  const r = swipeReader()
  return events.map((e) => r(e)).filter(Boolean)
}

for (const hz of [120, 60]) {
  const at = `${hz} Hz:`

  /* ---------- one swipe, one step ---------- */

  ok(`${at} a flick and its long glide fold once`, read(runner(hz).add(flickStroke(hz, 30)).add(glide(hz, 30)).events), ['fold'])
  ok(`${at} a flick right shows once`, read(runner(hz).add(neg(flickStroke(hz, 30))).add(neg(glide(hz, 30))).events), ['show'])
  ok(`${at} a hard flick (60 px a frame) and its glide, once`, read(runner(hz).add(flickStroke(hz, 60, 60)).add(glide(hz, 60, 2500)).events), ['fold'])
  ok(`${at} a slow glide (0.97 a frame), once`, read(runner(hz).add(flickStroke(hz, 24)).add(glide(hz, 24, 2500, 0.97)).events), ['fold'])
  // A stroke that eases off a little and picks up again is still one stroke.
  const wobble = [8, 16, 24, 30, 26, 22, 24, 28, 30, 26].map((d) => per(hz, d))
  ok(`${at} a stroke that wobbles, once`, read(runner(hz).add(wobble).add(glide(hz, 26)).events), ['fold'])
  // Uneven frames: the same glide, its events now early, now late, each delta
  // what its own time made.
  {
    const run = runner(hz).add(flickStroke(hz, 30))
    const g = glide(hz, 30, 1500, 0.95, false)
    g.forEach((d, k) => run.add([d * (k % 2 ? 1.35 : 0.65)], { every: run.frame * (k % 2 ? 1.35 : 0.65) }))
    ok(`${at} a glide on uneven frames, once`, read(run.events), ['fold'])
  }

  /* ---------- a second swipe, straight after ---------- */

  for (const [cutAt, wait] of [
    [0.15, 16],
    [0.3, 40],
    [0.5, 80],
    [0.5, 150],
    [0.8, 30]
  ]) {
    const g = glide(hz, 30)
    const cut = g.slice(0, Math.max(1, Math.round(g.length * cutAt)))
    const run = runner(hz).add(flickStroke(hz, 30)).add(cut).add(flickStroke(hz, 30), { pause: wait }).add(glide(hz, 30))
    ok(`${at} a second flick, its glide cut ${Math.round(cutAt * 100)}% in and ${wait} ms on: two steps`, read(run.events), ['fold', 'fold'])
  }
  {
    // Right, and right again: the rail and the thread pane back, one each.
    const g = neg(glide(hz, 26))
    const run = runner(hz).add(neg(flickStroke(hz, 26))).add(g.slice(0, 20)).add(neg(flickStroke(hz, 22, 120)), { pause: 30 }).add(neg(glide(hz, 22)))
    ok(`${at} right, and right again 30 ms after cutting the glide: two`, read(run.events), ['show', 'show'])
  }
  {
    // A gentle second stroke after a hard flick.
    const run = runner(hz).add(flickStroke(hz, 40)).add(glide(hz, 40).slice(0, 25)).add(gentleStroke(hz, 110, 350), { pause: 40 })
    ok(`${at} a gentle second stroke after a hard flick: two`, read(run.events), ['fold', 'fold'])
  }
  {
    // Three in a row, quickly: three steps, as many as there are swipes.
    const run = runner(hz)
    for (let i = 0; i < 3; i += 1) run.add(flickStroke(hz, 28), { pause: i ? 35 : 0 }).add(glide(hz, 28).slice(0, 18))
    ok(`${at} three quick flicks: three`, read(run.events), ['fold', 'fold', 'fold'])
  }
  ok(
    `${at} turned straight back: a step each way`,
    read(runner(hz).add(flickStroke(hz, 30)).add(neg(flickStroke(hz, 30))).add(neg(glide(hz, 30))).events),
    ['fold', 'show']
  )

  /* ---------- what still counts ---------- */

  ok(`${at} a gentle swipe of 80 px, no glide`, read(runner(hz).add(gentleStroke(hz, 80)).events), ['fold'])
  ok(`${at} a gentle swipe of 60 px is not one yet`, read(runner(hz).add(gentleStroke(hz, 60)).events), [])
  ok(
    `${at} a swipe at 35° counts`,
    read(runner(hz).add(flickStroke(hz, 30), { dy: (d) => d * 0.7 }).add(glide(hz, 30), { dy: (d) => d * 0.7 }).events),
    ['fold']
  )

  /* ---------- what does not ---------- */

  ok(
    `${at} a vertical scroll that leaks sideways`,
    read(runner(hz).add(flickStroke(hz, 8), { dy: (d) => d * 4 }).add(glide(hz, 8), { dy: (d) => d * 4 }).events),
    []
  )
  ok(
    `${at} a scroll at 50° from sideways`,
    read(runner(hz).add(flickStroke(hz, 30), { dy: (d) => d * 1.2 }).add(glide(hz, 30), { dy: (d) => d * 1.2 }).events),
    []
  )
  ok(
    `${at} a strip that scrolls sideways keeps the whole gesture`,
    read(runner(hz).add(flickStroke(hz, 30), { taken: true }).add(glide(hz, 30), { taken: true }).events),
    []
  )
  {
    // The strip reached its end mid-stroke: the rest of the swipe is ours.
    const s = flickStroke(hz, 30, 200)
    const run = runner(hz).add(s.slice(0, 6), { taken: true }).add(s.slice(6)).add(glide(hz, 30))
    ok(`${at} a strip at its end hands the swipe back`, read(run.events), ['fold'])
  }

  /* ---------- a window too busy to hear it in time ---------- */

  for (const busy of [90, 250, 600]) {
    // A stretch of the glide, heard as one event when the window is free.
    const g = glide(hz, 32, 2000, 0.95, false)
    const skip = Math.round((busy * hz) / 1000)
    const before = g.slice(0, 6)
    const lumped = sum(g.slice(6, 6 + skip))
    const after = g.slice(6 + skip)
    const run = runner(hz).add(flickStroke(hz, 32)).add(before)
    run.lump(lumped, busy)
    run.add(after)
    ok(`${at} the glide heard ${busy} ms late, in one piece: still one step`, read(run.events), ['fold'])
  }
  {
    // Busy as the stroke fires: the rest of the stroke and the glide in one lump.
    const s = flickStroke(hz, 30)
    const run = runner(hz).add(s)
    run.lump(sum(glide(hz, 30, 2000, 0.95, false).slice(0, Math.round(0.3 * hz))), 300)
    run.add(glide(hz, 30, 2000, 0.95, false).slice(Math.round(0.3 * hz)))
    ok(`${at} busy for 300 ms right after it fired: one step`, read(run.events), ['fold'])
  }
}

/* ---------- many swipes, each a little different ---------- */

// A thousand flicks of every strength, glides long and short, frames a
// little uneven and whole pixels or not; then as many pairs, the second
// coming 10 to 210 ms after cutting the first's glide anywhere; then as many
// glides with a busy stretch of 50 to 550 ms somewhere in them. The same
// thousand every time.
{
  let seed = 7
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const glideOf = (hz, from, r) => {
    const out = []
    for (let k = 0; k < 3000; k += 1) {
      const v = per(hz, from) * Math.pow(r, (k + 1) * (60 / hz))
      if (v < 0.05) break
      out.push(v)
    }
    return out
  }
  const counts = { one: 0, two: 0, pairs: 0, busy: 0 }
  const N = 1000
  for (let i = 0; i < N; i += 1) {
    const hz = rnd() < 0.5 ? 120 : 60
    const f = 1000 / hz
    const top = 10 + rnd() * 60
    const r = 0.92 + rnd() * 0.055
    const whole = rnd() < 0.5
    let t = 0
    let carry = 0
    let ev = []
    const add = (vs, pause = 0) => {
      t += pause
      for (const v of vs) {
        const k = 1 + (rnd() * 2 - 1) * 0.15
        t += f * k
        let d = v * k * (1 + (rnd() * 2 - 1) * 0.06)
        if (whole) {
          carry += d
          d = Math.round(carry)
          carry -= d
          if (!d) continue
        }
        ev.push({ dx: d, dy: Math.abs(d) * rnd() * 0.3, at: t })
      }
    }
    add(flickStroke(hz, top, 40 + rnd() * 150))
    add(glideOf(hz, top, r))
    if (read(ev).length === 1) counts.one += 1

    t = 0
    carry = 0
    ev = []
    const g = glideOf(hz, top, r)
    add(flickStroke(hz, top, 40 + rnd() * 150))
    add(g.slice(0, Math.max(2, Math.round(g.length * rnd() * 0.8))))
    const first = sum(ev.map((e) => e.dx))
    const top2 = 12 + rnd() * 50
    add(flickStroke(hz, top2, 60 + rnd() * 150), 10 + rnd() * 200)
    add(glideOf(hz, top2, r))
    // Only pairs whose first swipe went far enough to be one.
    if (first >= FAR_ENOUGH * 1.25) {
      counts.pairs += 1
      if (read(ev).length === 2) counts.two += 1
    }

    t = 0
    carry = 0
    ev = []
    add(flickStroke(hz, top, 40 + rnd() * 150))
    const g2 = glideOf(hz, top, r)
    const at = Math.round(rnd() * g2.length * 0.5)
    const len = Math.round(((50 + rnd() * 500) * hz) / 1000)
    add(g2.slice(0, at))
    const lump = sum(g2.slice(at, at + len))
    if (lump >= 1) {
      t += len * f
      ev.push({ dx: lump, dy: 0, at: t })
    }
    add(g2.slice(at + len))
    if (read(ev).length === 1) counts.busy += 1
  }
  ok('a thousand flicks, one step each', counts.one, N)
  ok(`the second of ${counts.pairs} quick pairs, a step of its own`, counts.two, counts.pairs)
  ok('a thousand glides with a busy stretch, one step each', counts.busy, N)
}

/* ---------- the distance ---------- */

{
  const r = swipeReader()
  const out = []
  let t = 0
  for (let i = 0; i < 20; i += 1) out.push(r({ dx: FAR_ENOUGH / 10 - 0.01, dy: 0, at: (t += 8) }))
  ok('the step comes on the event that reaches the distance', out.findIndex(Boolean), 10)
}
{
  // Quiet in between: two gestures, each short of the distance, do not add up.
  const r = swipeReader()
  const out = []
  let t = 0
  for (let i = 0; i < 6; i += 1) out.push(r({ dx: 10, dy: 0, at: (t += 8) }))
  t += 400
  for (let i = 0; i < 6; i += 1) out.push(r({ dx: 10, dy: 0, at: (t += 8) }))
  ok('two short swipes apart do not add up', out.filter(Boolean), [])
}

/* ---------- what keeps the gesture: the DOM walk, on a stand-in ---------- */

{
  // Stand-ins for elements: enough of one for the walk.
  class El {
    constructor(o) {
      Object.assign(this, { scrollWidth: 100, clientWidth: 100, scrollLeft: 0, x: 'visible', y: 'visible', parentElement: null }, o)
      this.ownerDocument = { scrollingElement: o.root ?? null }
    }
  }
  globalThis.Element = El
  globalThis.getComputedStyle = (el) => ({ overflowX: el.x, overflowY: el.y })
  const pane = new El({ x: 'hidden', y: 'auto' })
  const wrap = (o) => new El({ parentElement: pane, ...o })
  const strip = wrap({ x: 'auto', y: 'hidden', scrollWidth: 400, clientWidth: 200, scrollLeft: 0 })
  ok('a strip with room to the right keeps a swipe left', scrollsSideways(strip, 20), true)
  ok('and not a swipe right, at its start', scrollsSideways(strip, -20), false)
  strip.scrollLeft = 200
  ok('at its end it hands a swipe left back', scrollsSideways(strip, 20), false)
  ok('and keeps a swipe right', scrollsSideways(strip, -20), true)
  const tooWide = wrap({ x: 'auto', y: 'auto', scrollWidth: 212, clientWidth: 200 })
  ok('a scroller up and down, 12 px too wide, keeps nothing', scrollsSideways(tooWide, 20), false)
  const wide = wrap({ x: 'auto', y: 'auto', scrollWidth: 900, clientWidth: 200 })
  ok('one with a page of room keeps it', scrollsSideways(wide, 20), true)
  const child = new El({ parentElement: strip })
  strip.scrollLeft = 0
  ok('walked up from what is under the pointer', scrollsSideways(child, 20), true)
  ok('nothing under the pointer, nothing kept', scrollsSideways(null, 20), false)
}

console.log(`swipe: ${pass} passed, ${fail} failed`)
if (fail) process.exit(1)
