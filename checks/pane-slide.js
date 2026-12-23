// The thread pane folds away beside the note pane, and comes back, as a slide
// rather than a cut — by a two-finger swipe and by ⌥2 alike. What that has to
// mean, to be worth the code (the rail's own rules, rail-slide.js):
//   - the slot's width is somewhere BETWEEN open and shut for a run of frames,
//     and moves one way only;
//   - the pane keeps its open width the whole way, so it slides out of frame
//     rather than reflowing through every width on the way;
//   - its right edge stays on the slot's right edge, so it travels with it;
//   - the note pane takes the room on the same frames and ends at the edge,
//     with no last jump when the slot leaves the row;
//   - coming back, the pane lands at exactly the width it left with, and the
//     note pane where it was: no snap at the end;
//   - turned back halfway, it heads back from where it is, with no jump;
//   - and once folded, the thread pane is not in the tree at all.
// See checks/README.md for how to run it.
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const q = (s) => document.querySelector(s)
  const slot = () => q('[data-pane-slot]')
  const zero = () => q('[data-pane="0"], [data-pane-empty="chat"]')
  const one = () => q('[data-pane="1"], [data-pane-empty="note"]')
  const r = (el) => (el ? el.getBoundingClientRect() : null)
  const round = (x) => (x === null || x === undefined ? null : Math.round(x * 10) / 10)
  // A swipe is a run of wheel events, sent over whatever is under the fingers.
  const swipe = async (dx) => {
    for (let i = 0; i < 6; i += 1) {
      const el = q('[data-pane="1"] [data-find-scope]') ?? one() ?? document.body
      el.dispatchEvent(new WheelEvent('wheel', { deltaX: dx / 6, deltaY: 0, bubbles: true, cancelable: true }))
      await sleep(16)
    }
  }
  const key2 = () =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '™', code: 'Digit2', altKey: true, bubbles: true }))
  // Every frame for `ms`, from the moment `go` is called.
  const film = async (ms, go) => {
    const frames = []
    const t0 = performance.now()
    void go()
    while (performance.now() - t0 < ms) {
      const s = r(slot())
      const a = r(zero())
      const b = r(one())
      frames.push({
        slot: s ? round(s.width) : null,
        state: slot()?.dataset.paneSlot ?? null,
        pane: a ? round(a.width) : null,
        // The pane's right edge against the slot's: zero while it hangs from it.
        pin: a && s ? round(a.right - s.right) : null,
        note: b ? round(b.width) : null,
        noteLeft: b ? round(b.left) : null
      })
      await new Promise((res) => requestAnimationFrame(res))
    }
    return frames
  }
  const log = {}
  await sleep(3000)

  // A thread and a note side by side: a note opened from the rail opens the split.
  const note = q('[data-rail-row="note"]')
  log.noteFound = Boolean(note)
  note?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  await sleep(1500)
  const open = { slot: r(slot())?.width, pane: r(zero())?.width, note: r(one())?.width, noteLeft: r(one())?.left }
  log.atRest = { slot: round(open.slot), pane: round(open.pane), note: round(open.note) }
  log.bothOnScreen = Boolean(open.slot && open.pane && open.note) && slot()?.dataset.paneSlot === 'open'

  // Judges a run of frames: the slot moving one way between the two ends.
  const judge = (frames, dir) => {
    const moving = frames.filter((f) => f.state === 'folding' || f.state === 'unfolding')
    const widths = moving.map((f) => f.slot).filter((x) => x !== null)
    const mid = widths.filter((x) => x > 5 && x < open.slot - 5).length
    const oneWay = widths.every((x, i) => i === 0 || (dir < 0 ? x <= widths[i - 1] + 1 : x >= widths[i - 1] - 1))
    // Held at its open width while it is in the tree.
    const held = moving.map((f) => f.pane).filter((x) => x !== null)
    const heldFull = held.length > 0 && held.every((x) => Math.abs(x - open.pane) <= 1)
    const pins = moving.map((f) => f.pin).filter((x) => x !== null)
    const pinned = pins.length > 0 && pins.every((x) => Math.abs(x) <= 1)
    const notes = moving.map((f) => f.note).filter((x) => x !== null)
    const noteOneWay = notes.every((x, i) => i === 0 || (dir < 0 ? x >= notes[i - 1] - 1 : x <= notes[i - 1] + 1))
    return { frames: moving.length, mid, oneWay, heldFull, pinned, noteOneWay, widths: widths.map(Math.round) }
  }

  // --- folded by a swipe left ---
  const out = await film(700, () => swipe(160))
  log.fold = judge(out, -1)
  // The pane never left the tree for a frame and came back: from the first
  // frame it is gone on, it stays gone.
  const gone = out.findIndex((f) => f.pane === null)
  log.leftOnce = gone > 0 && out.slice(gone).every((f) => f.pane === null)
  await sleep(300)
  log.folded = { slot: slot() === null, pane: zero() === null, note: round(r(one())?.width) }
  // The note pane has the room the thread pane and its gutter had, all of it.
  log.noteHasTheRow = Math.abs(r(one()).width - (open.note + open.slot + 10)) <= 1
  log.noteNoJump = Math.abs(out[out.length - 1].note - r(one()).width) <= 1

  // --- and back by a swipe right ---
  const back = await film(700, () => swipe(-160))
  log.unfold = judge(back, 1)
  await sleep(300)
  log.back = { slot: round(r(slot())?.width), pane: round(r(zero())?.width), note: round(r(one())?.width) }
  // Landed where it left from: the slot, the pane and the note pane.
  log.landedAsItLeft =
    slot()?.dataset.paneSlot === 'open' &&
    Math.abs(r(slot()).width - open.slot) <= 1 &&
    Math.abs(r(zero()).width - open.pane) <= 1 &&
    Math.abs(r(one()).width - open.note) <= 1
  // And no snap: the last frame of the slide is already where it rests.
  const lastMoving = back.filter((f) => f.state === 'unfolding').pop()
  log.unfoldNoSnap = Boolean(lastMoving) && Math.abs(lastMoving.slot - open.slot) <= 3

  // --- ⌥2 from the note pane folds it the same way, and brings it back ---
  const key = await film(700, key2)
  log.keyFold = judge(key, -1)
  await sleep(300)
  const keyBack = await film(700, key2)
  log.keyUnfold = judge(keyBack, 1)
  await sleep(300)
  log.keyLanded = Math.abs((r(slot())?.width ?? 0) - open.slot) <= 1

  // --- a swipe left turned back halfway: it goes back from where it is ---
  const turn = await film(900, async () => {
    await swipe(160)
    await sleep(90)
    await swipe(-160)
  })
  const tw = turn.map((f) => f.slot).filter((x) => x !== null)
  log.turnWidths = tw.map(Math.round)
  log.turnDipped = Math.min(...tw) < open.slot - 40
  log.turnNeverShut = Math.min(...tw) > 5
  log.turnWorstStep = Math.round(Math.max(...tw.map((x, i) => (i ? Math.abs(x - tw[i - 1]) : 0))))
  log.turnSmooth = log.turnWorstStep <= 110
  await sleep(300)
  log.turnLanded = slot()?.dataset.paneSlot === 'open' && Math.abs(r(slot()).width - open.slot) <= 1

  const slid = (j) => j.frames >= 6 && j.mid >= 6 && j.oneWay && j.heldFull && j.pinned && j.noteOneWay
  log.pass =
    log.noteFound &&
    log.bothOnScreen &&
    slid(log.fold) &&
    log.leftOnce &&
    log.folded.slot &&
    log.folded.pane &&
    log.noteHasTheRow &&
    log.noteNoJump &&
    slid(log.unfold) &&
    log.landedAsItLeft &&
    log.unfoldNoSnap &&
    slid(log.keyFold) &&
    slid(log.keyUnfold) &&
    log.keyLanded &&
    log.turnDipped &&
    log.turnNeverShut &&
    log.turnSmooth &&
    log.turnLanded
  return JSON.stringify(log, null, 1)
})()
