// A THREAD ON THE PHONE, MET IN LANES.
//
// A session started on the phone into the vault is run by the Claude app on
// this Mac, which keeps a process up for it between turns. Lanes lists it with
// the vault's threads, and while that process holds it:
//
// - the rail marks it as one that has been on the phone, and rings its dot;
// - the pane says, over the composer, that the Claude app is running it, with
//   a way to its page on claude.ai and a way to write in a copy;
// - Enter does not send into it — a second process on the same transcript
//   would split the thread — and the words stay in the composer, while the
//   note flashes to say why;
// - a turn taken on the phone shows up in the pane while you watch, with the
//   draft left where it was;
// - once the phone lets go of it, the note goes by itself, and Enter sends.
//
// The phone is checks/stand-ins/phone.mjs, holding the thread fixture's
// session: it marks it as attached to a claude.ai session before the app
// starts, lists itself in what the stand-in CLI answers `claude agents --json`
// with, takes a turn 25 s in and lets go 45 s in (manifest: `phone`).
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const SESSION = '5eed0000-0000-4000-8000-00000000f17e'
  const pane = () => document.querySelector('[data-pane="0"]')
  const note = () => pane()?.querySelector('[data-elsewhere]')
  const composer = () => pane()?.querySelector('textarea')
  const rowsBy = (role) => [...(pane()?.querySelectorAll(`[data-msg-role="${role}"]`) ?? [])]
  const said = (role, s) => rowsBy(role).some((r) => (r.innerText || '').includes(s))
  const railRow = () => document.querySelector(`[data-rail-row="chat"][data-rail-id="${SESSION}"]`)
  const until = async (fn, ms) => {
    for (let t = 0; t < ms; t += 250) {
      if (fn()) return true
      await sleep(250)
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
  const log = {}

  log.threadUp = await until(() => said('claude', 'Long answer opens here'), 10000)
  if (!log.threadUp) return { ...log, pass: false }

  /* ---------- held: marked, ringed, said ---------- */

  log.noteShown = await until(() => Boolean(note()), 10000)
  if (!log.noteShown) return { ...log, pass: false }
  log.noteSays = note().innerText.replace(/\s+/g, ' ').trim().slice(0, 140)
  // Said in the app's language, so asked of the note's marks rather than its words.
  log.noteIsTheApp = note().dataset.elsewhereWhere === 'app' && note().dataset.elsewhere === 'idle'
  log.pageLink = note().querySelector('[data-elsewhere-act="open"]')?.getAttribute('href') ?? null
  log.linksItsPage = log.pageLink === 'https://claude.ai/code/session_01PhoneStandInSession0001'
  log.offersACopy = Boolean(note().querySelector('[data-elsewhere-act="copy"]'))
  log.railMarked = Boolean(railRow()?.querySelector('[data-phone]'))
  log.railRinged = railRow()?.querySelector('[data-live]')?.dataset.live === 'idle'
  log.railSays = railRow()?.getAttribute('title') ?? ''

  /* ---------- Enter does not send into it ---------- */

  const DRAFT = 'Typed in Lanes while the phone holds it'
  type(DRAFT)
  await sleep(200)
  enter()
  await sleep(2000)
  log.notSent = !said('you', DRAFT)
  log.wordsKept = composer()?.value === DRAFT
  log.flashed = note()?.classList.contains('elsewhere-nudge') === true

  /* ---------- the phone takes a turn: it shows up here ---------- */

  log.phoneTurnNotYet = !said('claude', 'Answered on the phone')
  log.followed = await until(() => said('claude', 'Answered on the phone'), 45000)
  log.phoneQuestionToo = said('you', 'Asked from the phone')
  log.draftSurvives = composer()?.value === DRAFT

  /* ---------- the phone lets go: the hold lifts ---------- */

  log.lifted = await until(() => !note(), 45000)
  log.ringGone = await until(() => !railRow()?.querySelector('[data-live]'), 15000)
  log.markStays = Boolean(railRow()?.querySelector('[data-phone]'))
  const answers = rowsBy('claude').length
  enter()
  log.sentAfter = await until(() => said('you', DRAFT), 10000)
  log.answered = await until(() => rowsBy('claude').length > answers, 15000)

  log.pass = Boolean(
    log.noteIsTheApp &&
      log.linksItsPage &&
      log.offersACopy &&
      log.railMarked &&
      log.railRinged &&
      log.notSent &&
      log.wordsKept &&
      log.flashed &&
      log.phoneTurnNotYet &&
      log.followed &&
      log.phoneQuestionToo &&
      log.draftSurvives &&
      log.lifted &&
      log.ringGone &&
      log.markStays &&
      log.sentAfter &&
      log.answered
  )
  return log
})()
