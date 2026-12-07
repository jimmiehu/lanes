// CONTINUE ON PHONE: A THREAD OF LANES' OWN, OPENED TO THE PHONE, AND BACK.
//
// The phone sign in a thread's head asks the thread's own process to turn
// Remote Control on (cli.ts phoneOn). While it is on:
//
// - a card over the composer says so, with the session's page on claude.ai
//   and a way to turn it off, and the sign in the head is filled in;
// - the rail rings the thread's dot and marks it as on the phone;
// - Lanes goes on writing in it: what is typed here goes into the same
//   process the phone talks to, so nothing is refused and nothing is split;
// - a turn typed on the phone shows up here, its question and then its
//   answer, in order, once each, with the draft in the composer left alone;
// - closing the thread's process is refused — a tab closed on it, or a turn
//   that ended off screen, would otherwise end the phone's thread too;
// - a Stop ends the turn, not the phone: the process that follows is opened
//   to it again;
// - turned off, the card goes, the ring goes, the mark stays (it has been on
//   the phone), and Lanes writes in it as before.
//
// The CLI is the stand-in (checks/stand-ins/claude-stub.mjs, `ok` mode with
// STUB_TRANSCRIPT, STUB_RC_DELAY, STUB_RC_TURN_MS): it answers the switch as
// the CLI does and takes a turn "from the phone" 14 s after it came on.
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const SESSION = '5eed0000-0000-4000-8000-00000000f17e'
  const PAGE = 'https://claude.ai/code/session_01StandInRemoteSession0001'
  const pane = () => document.querySelector('[data-pane="0"]')
  const note = () => pane()?.querySelector('[data-phone-note]')
  const head = () => pane()?.querySelector('[data-head-phone]')
  const composer = () => pane()?.querySelector('textarea')
  const rowsBy = (role) => [...(pane()?.querySelectorAll(`[data-msg-role="${role}"]`) ?? [])]
  const rowsSaying = (role, s) => rowsBy(role).filter((r) => (r.innerText || '').includes(s))
  const said = (role, s) => rowsSaying(role, s).length > 0
  const railRow = () => document.querySelector(`[data-rail-row="chat"][data-rail-id="${SESSION}"]`)
  const until = async (fn, ms) => {
    for (let t = 0; t < ms; t += 200) {
      if (fn()) return true
      await sleep(200)
    }
    return Boolean(fn())
  }
  const type = (text) => {
    const set = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set
    set.call(composer(), text)
    composer().dispatchEvent(new Event('input', { bubbles: true }))
  }
  const enter = () =>
    composer().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
  /** A turn is running in the pane: its "Steeping · 3s" line is up. */
  const busyHere = () => Boolean(pane()?.querySelector('[data-turn]:not([data-msg-role])'))
  /** Where in the pane's reading order a row saying `s` is, or -1. */
  const at = (s) => {
    const all = [...(pane()?.querySelectorAll('[data-msg-role]') ?? [])]
    return all.findIndex((r) => (r.innerText || '').includes(s))
  }
  const log = {}

  log.threadUp = await until(() => said('claude', 'Long answer opens here'), 10000)
  if (!log.threadUp) return { ...log, pass: false }

  /* ---------- off, to begin with ---------- */

  log.signOff = head()?.dataset.headPhone === 'off'
  log.noCardYet = !note()
  log.notRingedYet = !railRow()?.querySelector('[data-live]')

  /* ---------- turned on ---------- */

  head()?.click()
  log.starting = await until(() => note()?.dataset.phoneNote === 'starting', 3000)
  log.on = await until(() => note()?.dataset.phoneNote === 'on', 10000)
  if (!log.on) return { ...log, says: note()?.innerText ?? null, pass: false }
  log.cardSays = note().innerText.replace(/\s+/g, ' ').trim().slice(0, 160)
  log.pageLink = note().querySelector('[data-phone-act="open"]')?.getAttribute('href') ?? null
  log.linksItsPage = log.pageLink === PAGE
  log.offersCopy = Boolean(note().querySelector('[data-phone-act="copy"]'))
  log.offersOff = Boolean(note().querySelector('[data-phone-act="off"]'))
  log.signOn = head()?.dataset.headPhone === 'on'
  log.railRinged = await until(() => railRow()?.querySelector('[data-live]')?.dataset.live === 'idle', 5000)
  log.railMarked = Boolean(railRow()?.querySelector('[data-phone]'))
  log.railSays = railRow()?.getAttribute('title') ?? ''
  log.noElsewhereNote = !pane()?.querySelector('[data-elsewhere]')

  /* ---------- Lanes writes in it as before ---------- */

  const MINE = 'Sent from Lanes while it is on the phone'
  const before = rowsBy('claude').length
  type(MINE)
  await sleep(200)
  enter()
  log.sentHere = await until(() => said('you', MINE), 5000)
  log.answeredHere = await until(() => !busyHere() && rowsBy('claude').length > before, 15000)
  log.stillOn = note()?.dataset.phoneNote === 'on'

  /* ---------- closing its process is refused while it is on the phone ---------- */

  log.closeRefused = (await window.lanes.close(SESSION)) === false

  /* ---------- the phone takes a turn: it shows up here ---------- */

  const DRAFT = 'A draft typed here while the phone asks'
  await sleep(300)
  type(DRAFT)
  log.phoneTurnNotYet = !said('claude', 'Answered on the phone')
  log.sawBusy = await until(() => note()?.dataset.phoneBusy === '1' || railRow()?.querySelector('[data-live]')?.dataset.live === 'busy', 30000)
  log.answerFollowed = await until(() => said('claude', 'Answered on the phone'), 20000)
  log.questionShown = await until(() => said('you', 'Asked from the phone'), 8000)
  // After the turn the thread is read again from the transcript: once each, in order.
  await sleep(3500)
  log.onceEach =
    rowsSaying('you', 'Asked from the phone').length === 1 &&
    rowsSaying('claude', 'Answered on the phone').length === 1 &&
    rowsSaying('you', MINE).length === 1
  log.inOrder = at(MINE) !== -1 && at(MINE) < at('Asked from the phone') && at('Asked from the phone') < at('Answered on the phone')
  log.draftSurvives = composer()?.value === DRAFT
  log.idleAgain = await until(() => note()?.dataset.phoneBusy === '0', 5000)

  /* ---------- a Stop ends the turn, not the phone ---------- */

  type('Stopped before it answers')
  await sleep(200)
  enter()
  await until(() => said('you', 'Stopped before it answers'), 5000)
  await sleep(200)
  await window.lanes.interrupt(SESSION)
  log.reopenedAfterStop =
    (await until(() => note()?.dataset.phoneNote === 'starting', 4000)) &&
    (await until(() => note()?.dataset.phoneNote === 'on', 10000))

  /* ---------- turned off ---------- */

  note()?.querySelector('[data-phone-act="off"]')?.click()
  log.cardGone = await until(() => !note(), 3000)
  log.signOffAgain = head()?.dataset.headPhone === 'off'
  log.ringGone = await until(() => !railRow()?.querySelector('[data-live]'), 5000)
  log.markStays = await until(() => Boolean(railRow()?.querySelector('[data-phone]')), 40000)
  const AFTER = 'Written once it is off the phone'
  const beforeAfter = rowsBy('claude').length
  type(AFTER)
  await sleep(200)
  enter()
  log.sentAfter = await until(() => said('you', AFTER), 5000)
  log.answeredAfter = await until(() => !busyHere() && rowsBy('claude').length > beforeAfter, 15000)
  log.noCardAfter = !note()

  log.pass = Boolean(
    log.signOff &&
      log.noCardYet &&
      log.notRingedYet &&
      log.starting &&
      log.on &&
      log.linksItsPage &&
      log.offersCopy &&
      log.offersOff &&
      log.signOn &&
      log.railRinged &&
      log.railMarked &&
      log.noElsewhereNote &&
      log.sentHere &&
      log.answeredHere &&
      log.stillOn &&
      log.closeRefused &&
      log.phoneTurnNotYet &&
      log.sawBusy &&
      log.answerFollowed &&
      log.questionShown &&
      log.onceEach &&
      log.inOrder &&
      log.draftSurvives &&
      log.idleAgain &&
      log.reopenedAfterStop &&
      log.cardGone &&
      log.signOffAgain &&
      log.ringGone &&
      log.markStays &&
      log.sentAfter &&
      log.answeredAfter &&
      log.noCardAfter
  )
  return log
})()
