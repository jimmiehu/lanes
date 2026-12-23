// AN ANSWER STAYS WHEN THE AGENTS COME BACK — in the pane itself.
//
// Claude sends agents off in the background and answers with what it has.
// Each one that finishes later gets a turn of the CLI's own, nobody typing:
// the pane used to put that turn's words IN PLACE OF the answer (the live id
// was the same), so the answer showed, went, and another stood there. Now the
// follow-up goes on under the answer, with a turn's spinner while it runs.
// checks/follow-up.mjs proves the same on main's own session, Mac and phone;
// this is the real renderer drawing it.
//
// The stand-in (`ok`, `[background ms…]`): two background agents, back 1.5 s
// and 3.5 s after the answer. See checks/README.md for how to run it.
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const pane = () => document.querySelector('[data-pane="0"]')
  const composer = () => pane().querySelector('textarea')
  const claudeRows = () => [...pane().querySelectorAll('[data-msg-role="claude"]')]
  const words = () => claudeRows().map((r) => r.innerText).join('\n')
  const busy = () => /\bStop\b/.test(pane().innerText)
  const key = (k) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, metaKey: true, bubbles: true }))
  const REPLY = 'Here is what I have so far'
  const BACK1 = 'reader 1 found the seed list'
  const BACK2 = 'reader 2 found the seed list'
  const log = {}

  key('t')
  await sleep(1200)
  const set = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set
  set.call(composer(), 'Read the garden notes [background 1500 3500]')
  composer().dispatchEvent(new Event('input', { bubbles: true }))
  await sleep(200)
  composer().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))

  // The answer, and the turn over.
  for (let i = 0; i < 60 && !(words().includes(REPLY) && !busy()); i++) await sleep(100)
  log.answered = words().includes(REPLY)
  log.idleBetween = !busy()

  // Watch every 100 ms until both agents are back and the turn is over again.
  let lost = 0
  let sawBusyAgain = false
  let sawPicking = false
  for (let i = 0; i < 120; i++) {
    await sleep(100)
    if (!words().includes(REPLY)) lost += 1
    if (busy()) sawBusyAgain = true
    if (/Picking up the results/.test(pane().innerText)) sawPicking = true
    if (words().includes(BACK2) && !busy()) break
  }
  await sleep(600)
  log.lostFrames = lost
  log.neverLost = lost === 0
  log.busyWhileFollowingUp = sawBusyAgain
  log.saidWhatItDoes = sawPicking
  log.oneAnswer = claudeRows().length === 1
  const all = words()
  log.allThere = all.includes(REPLY) && all.includes(BACK1) && all.includes(BACK2)
  log.inOrder = all.indexOf(REPLY) < all.indexOf(BACK1) && all.indexOf(BACK1) < all.indexOf(BACK2)
  log.doneAfter = !busy()

  log.pass =
    log.answered && log.idleBetween && log.neverLost && log.busyWhileFollowingUp && log.saidWhatItDoes &&
    log.oneAnswer && log.allThere && log.inOrder && log.doneAfter
  return log
})()
