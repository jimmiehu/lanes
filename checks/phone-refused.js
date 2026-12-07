// CONTINUE ON PHONE, REFUSED: the CLI's own words, and the way back.
//
// Remote Control can be refused — a sign-in that is not a claude.ai one, a
// policy that turns it off, a CLI too old to know the request, a cloud
// session. The stand-in says no as the CLI does in a cloud session
// (STUB_RC=refuse), and the card has to say so in those words, offer to try
// again and to dismiss it, and leave the thread exactly as it was: no ring,
// the head's sign off, and Lanes writing in it as before.
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const SESSION = '5eed0000-0000-4000-8000-00000000f17e'
  const pane = () => document.querySelector('[data-pane="0"]')
  const note = () => pane()?.querySelector('[data-phone-note]')
  const head = () => pane()?.querySelector('[data-head-phone]')
  const composer = () => pane()?.querySelector('textarea')
  const rowsBy = (role) => [...(pane()?.querySelectorAll(`[data-msg-role="${role}"]`) ?? [])]
  const said = (role, s) => rowsBy(role).some((r) => (r.innerText || '').includes(s))
  const railRow = () => document.querySelector(`[data-rail-row="chat"][data-rail-id="${SESSION}"]`)
  const until = async (fn, ms) => {
    for (let t = 0; t < ms; t += 200) {
      if (fn()) return true
      await sleep(200)
    }
    return Boolean(fn())
  }
  const log = {}
  log.threadUp = await until(() => said('claude', 'Long answer opens here'), 10000)
  if (!log.threadUp) return { ...log, pass: false }

  head()?.click()
  log.failed = await until(() => note()?.dataset.phoneNote === 'failed', 10000)
  if (!log.failed) return { ...log, says: note()?.innerText ?? null, pass: false }
  log.error = note().querySelector('[data-phone-error]')?.innerText ?? ''
  log.inItsWords = log.error.includes('Remote Control is not available inside a cloud session')
  log.offersAgain = Boolean(note().querySelector('[data-phone-act="again"]'))
  log.noLink = !note().querySelector('[data-phone-act="open"]')
  log.signOff = head()?.dataset.headPhone === 'off'
  log.notRinged = !railRow()?.querySelector('[data-live]')

  // Again: asked again, refused again — the card is not stuck on its first answer.
  note().querySelector('[data-phone-act="again"]').click()
  log.askedAgain = await until(() => note()?.dataset.phoneNote === 'starting', 3000)
  log.failedAgain = await until(() => note()?.dataset.phoneNote === 'failed', 10000)

  note()?.querySelector('[data-phone-act="off"]')?.click()
  log.dismissed = await until(() => !note(), 3000)

  const before = rowsBy('claude').length
  const set = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set
  set.call(composer(), 'Still writing here')
  composer().dispatchEvent(new Event('input', { bubbles: true }))
  await sleep(200)
  composer().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
  log.sent = await until(() => said('you', 'Still writing here'), 5000)
  log.answered = await until(() => rowsBy('claude').length > before, 15000)
  // And a turn's end with the tab on it is free to let the process go again.
  log.closeAllowed = (await window.lanes.close(SESSION)) === true

  log.pass = Boolean(
    log.inItsWords &&
      log.offersAgain &&
      log.noLink &&
      log.signOff &&
      log.notRinged &&
      log.askedAgain &&
      log.failedAgain &&
      log.dismissed &&
      log.sent &&
      log.answered &&
      log.closeAllowed
  )
  return log
})()
