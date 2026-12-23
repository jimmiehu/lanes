// A two-finger swipe opens and closes the browser rail — right pulls it in,
// left pushes it out — without stealing the gesture from anything that can
// scroll sideways, from a vertical scroll that leaks a little sideways, or
// from itself (one swipe, one step).
//
// And it is stacked: with a thread and a note side by side, left folds the
// thread pane first and the rail after it, right brings the rail back first
// and the thread pane after it. One swipe and the glide macOS sends after the
// fingers lift fold one part, never two; fingers turned back at once are a
// new swipe.
//
// And the pointer picks: left over the rail folds the rail, whatever else is
// open; right brings back the part folded last, folded by a swipe or by ⌥1,
// so the window comes back the way it went; and right over the folded rail's
// strip brings the rail.
//
// And a second swipe straight after the first, while the first one's glide
// is still running, is a step of its own: two quick lefts fold both parts.
//
// It drives synthetic wheel events, which is what a trackpad swipe arrives as.
// What it cannot check is the DIRECTION a real trackpad reports; that is
// macOS's natural-scrolling convention, and it is stated in the code.
// See checks/README.md for how to run it.
(async () => {
  // Each wheel carries the time it was made, as a trackpad's does, on a clock
  // of the check's own: a frame apart within a run, and every pause as long
  // as it says — so a window slow to run the check makes no quiet in a swipe
  // that a hand would not have made.
  let clock = performance.now()
  const sleep = (ms) => {
    clock += ms
    return new Promise((r) => setTimeout(r, ms))
  }
  const fire = (el, init) => {
    const e = new WheelEvent('wheel', { deltaY: 0, ...init, bubbles: true, cancelable: true })
    Object.defineProperty(e, 'timeStamp', { value: clock })
    el.dispatchEvent(e)
  }
  const railShown = () => Boolean(document.querySelector('[data-scroll="1"]'))
  const target = () =>
    document.querySelector('[data-pane="0"] [data-find-scope]') ?? document.body
  // A swipe is a run of wheel events, not one: this sends the run.
  const swipe = async (dx, over) => {
    const el = over ?? target()
    for (let i = 0; i < 6; i += 1) {
      fire(el, { deltaX: dx / 6 })
      await sleep(16)
    }
    await sleep(500)
  }
  // A run of wheel deltas, one a frame, and nothing after it. Each frame goes
  // to what is under the fingers then: a pane folded mid-run is no longer it.
  const run = async (deltas, over) => {
    for (const dx of deltas) {
      const el = over ?? target()
      fire(el, { deltaX: dx })
      await sleep(16)
    }
  }
  const panes = () => [...document.querySelectorAll('[data-pane]')].map((p) => p.dataset.pane).join(',')
  const where = () => `${railShown() ? 'rail' : 'no rail'} · ${panes()}`
  const log = {}
  await sleep(3000)

  log.railAtRest = railShown()
  // The thread pane on its own has nothing to fold into: the swipes below are the rail's.
  log.panesAtRest = panes()

  // --- left pushes it out, right pulls it in ---
  await swipe(160)
  log.closedOnSwipeLeft = !railShown()
  await swipe(-160)
  log.openedOnSwipeRight = railShown()

  // --- one swipe is one toggle: a long run does not flap ---
  await swipe(600)
  log.longSwipeClosedOnce = !railShown()
  await swipe(-600)
  log.longSwipeOpenedOnce = railShown()

  // --- a vertical scroll that leaks sideways is left alone ---
  for (let i = 0; i < 8; i += 1) {
    fire(target(), { deltaX: 24, deltaY: 90 })
    await sleep(16)
  }
  await sleep(500)
  log.verticalScrollIgnored = railShown()

  // --- and the tab strip keeps its own gesture while it has room to scroll ---
  const strip = document.querySelector('[data-tabstrip="1"]')
  log.stripFound = Boolean(strip)
  if (strip) {
    // Make it genuinely scrollable, then swipe over it.
    const wide = document.createElement('div')
    wide.style.cssText = 'width:4000px;height:1px;flex:none'
    strip.appendChild(wide)
    await sleep(200)
    log.stripCanScroll = strip.scrollWidth - strip.clientWidth > 1
    await swipe(300, strip)
    log.stripKeptItsSwipe = railShown()
    wide.remove()
  }

  // --- stacked: the thread pane folds first, the rail after; back the other way ---
  const note = document.querySelector('[data-rail-row="note"]')
  log.noteFound = Boolean(note)
  note?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  await sleep(1500)
  const steps = []
  steps.push(where()) // rail · 0,1
  for (const dx of [160, 160, 160, -160, -160, -160]) {
    await swipe(dx)
    steps.push(where())
  }
  log.steps = steps
  log.stacked =
    steps.join(' | ') ===
    [
      'rail · 0,1', // a thread and a note side by side
      'rail · 1', // left: the thread pane folds first
      'no rail · 1', // left: then the rail
      'no rail · 1', // left: nothing more to fold
      'rail · 1', // right: the rail comes back first
      'rail · 0,1', // right: then the thread pane
      'rail · 0,1' // right: nothing more to bring back
    ].join(' | ')

  // --- one swipe with its glide folds one part, however long the glide ---
  // A glide outlasts any fixed latch: 50 frames, each 5% less than the last.
  const glide = Array.from({ length: 50 }, (_, k) => 60 * 0.95 ** k)
  await run(glide)
  await sleep(600)
  log.afterGlide = where()
  log.glideFoldedOne = log.afterGlide === 'rail · 1'
  // Left, then turned back at once with no pause: the turn is a swipe of its
  // own, so the rail goes and comes straight back.
  await run([40, 40, 40, 40])
  await run([-40, -40, -40, -40])
  await sleep(600)
  log.afterTurnBack = where()
  log.turnBackIsNewSwipe = log.afterTurnBack === 'rail · 1'

  // --- a second swipe straight after the first, its glide still running ---
  // Fingers down again 30 ms after the glide was cut short (macOS stops the
  // glide the moment they touch): a swipe of its own, not more of the first.
  // From both open, two quick lefts fold both parts and two quick rights
  // bring both back. Red before: the second of each pair was swallowed whole.
  const flick = (top) => Array.from({ length: 8 }, (_, k) => (top * (k + 1)) / 8)
  const cutGlide = (top) => Array.from({ length: 12 }, (_, k) => top * 0.95 ** (k + 1))
  const both = async (sign) => {
    await run(flick(30).map((d) => d * sign))
    await run(cutGlide(30).map((d) => d * sign))
    await sleep(30)
    await run(flick(30).map((d) => d * sign))
    await run(cutGlide(30).map((d) => d * sign))
    await sleep(600)
    return where()
  }
  await run([-40, -40, -40, -40])
  await sleep(600)
  log.beforeQuick = where()
  log.quickLefts = await both(1)
  log.quickRights = await both(-1)
  log.quickSecondSwipe = log.beforeQuick === 'rail · 0,1' && log.quickLefts === 'no rail · 1' && log.quickRights === 'rail · 0,1'

  // --- the pointer picks, and the window comes back the way it went ---
  const rail = () => document.querySelector('[data-rail="1"]') ?? document.querySelector('[data-rail-shell]')
  const notePane = () => document.querySelector('[data-pane="1"] [data-find-scope]') ?? document.querySelector('[data-pane="1"]')
  const over = async (dx, el) => {
    await run([dx / 4, dx / 4, dx / 4, dx / 4], el)
    await sleep(600)
    return where()
  }
  const key1 = async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '¡', code: 'Digit1', altKey: true, bubbles: true }))
    await sleep(600)
    return where()
  }
  const pointed = []
  pointed.push(await over(-160, notePane())) // back to both: rail · 0,1
  pointed.push(await over(160, rail())) // over the rail: the rail goes first
  pointed.push(await over(160, notePane())) // then the thread pane
  pointed.push(await over(-160, notePane())) // right: the thread pane, folded last, first back
  pointed.push(await over(-160, notePane())) // then the rail
  pointed.push(await key1()) // ⌥1 folds the rail
  pointed.push(await over(160, notePane())) // a swipe the thread pane
  pointed.push(await over(-160, notePane())) // right: the thread pane, folded last
  pointed.push(await key1()) // ⌥1 the rail back
  pointed.push(await over(160, rail())) // the rail, then
  pointed.push(await over(160, notePane())) // the thread pane, folded last
  pointed.push(await over(-160, rail())) // but right over the rail's strip is the rail
  pointed.push(await over(-160, notePane())) // and then the thread pane
  log.pointed = pointed
  log.pointerPicks =
    pointed.join(' | ') ===
    [
      'rail · 0,1',
      'no rail · 0,1',
      'no rail · 1',
      'no rail · 0,1',
      'rail · 0,1',
      'no rail · 0,1',
      'no rail · 1',
      'no rail · 0,1',
      'rail · 0,1',
      'no rail · 0,1',
      'no rail · 1',
      'rail · 1',
      'rail · 0,1'
    ].join(' | ')

  // Every toggle is read off a rail that was open at rest, so that comes first.
  log.pass =
    log.railAtRest &&
    log.panesAtRest === '0' &&
    log.noteFound &&
    log.stacked &&
    log.glideFoldedOne &&
    log.turnBackIsNewSwipe &&
    log.quickSecondSwipe &&
    log.pointerPicks &&
    log.closedOnSwipeLeft &&
    log.openedOnSwipeRight &&
    log.longSwipeClosedOnce &&
    log.longSwipeOpenedOnce &&
    log.verticalScrollIgnored &&
    log.stripFound &&
    log.stripCanScroll &&
    log.stripKeptItsSwipe
  return JSON.stringify(log, null, 1)
})()
