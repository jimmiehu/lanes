// WRITING IN A COPY OF A THREAD THE PHONE HOLDS.
//
// While the Claude app runs a thread for the phone, Lanes will not send into
// it (phone-session.js). The note over the composer offers the way on: *Write
// in a copy*. That makes a path of the thread — everything in it so far, under
// a session of Lanes' own — in the same tab, with the draft carried over; the
// note goes, because nothing else holds the copy; and Enter sends there and is
// answered. The thread stays one row in the rail, now of two paths.
//
// The phone is checks/stand-ins/phone.mjs, holding the thread fixture's
// session for the whole run (manifest: `phone`).
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const SESSION = '5eed0000-0000-4000-8000-00000000f17e'
  const pane = () => document.querySelector('[data-pane="0"]')
  const note = () => pane()?.querySelector('[data-elsewhere]')
  const composer = () => pane()?.querySelector('textarea')
  const rowsBy = (role) => [...(pane()?.querySelectorAll(`[data-msg-role="${role}"]`) ?? [])]
  const said = (role, s) => rowsBy(role).some((r) => (r.innerText || '').includes(s))
  const railRow = () => document.querySelector(`[data-rail-row="chat"][data-rail-id="${SESSION}"]`)
  const click = (el) => el && el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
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

  log.threadUp = await until(() => said('claude', 'Last answer opens here'), 10000)
  log.noteShown = await until(() => Boolean(note()), 10000)
  if (!log.threadUp || !log.noteShown) return { ...log, pass: false }
  const turns = rowsBy('you').length + rowsBy('claude').length

  const DRAFT = 'Carried on in a copy'
  type(DRAFT)
  await sleep(200)
  click(note().querySelector('[data-elsewhere-act="copy"]'))

  log.noteGone = await until(() => !note(), 8000)
  log.sameTurns = rowsBy('you').length + rowsBy('claude').length === turns
  log.lastStillThere = said('claude', 'Last answer opens here')
  log.draftCarried = composer()?.value === DRAFT
  // The rail counts a family's paths from the index, which reads the new
  // transcript on its next sweep (every 30 s).
  log.oneRowTwoPaths = await until(() => /2 paths/.test(railRow()?.getAttribute('title') ?? ''), 40000)
  log.railRows = document.querySelectorAll('[data-rail-row="chat"]').length

  const answers = rowsBy('claude').length
  enter()
  log.sent = await until(() => said('you', DRAFT), 10000)
  log.answered = await until(() => rowsBy('claude').length > answers, 15000)

  log.pass = Boolean(
    log.noteGone && log.sameTurns && log.lastStillThere && log.draftCarried && log.oneRowTwoPaths && log.sent && log.answered
  )
  return log
})()
