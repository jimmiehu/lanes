// HOW A THREAD OPENED TO THE PHONE LOOKS, for the screenshot (--shot).
//
// The thread fixture, turned over to the phone with the sign in its head: the
// card over the composer with its link, the sign filled in — in the head and
// in the compact bar — and the rail's ring and mark. Passes when all of that is on screen.
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const SESSION = '5eed0000-0000-4000-8000-00000000f17e'
  const pane = () => document.querySelector('[data-pane="0"]')
  const note = () => pane()?.querySelector('[data-phone-note]')
  const head = () => pane()?.querySelector('[data-head-phone]')
  const railRow = () => document.querySelector(`[data-rail-row="chat"][data-rail-id="${SESSION}"]`)
  const until = async (fn, ms) => {
    for (let t = 0; t < ms; t += 200) {
      if (fn()) return true
      await sleep(200)
    }
    return Boolean(fn())
  }
  const log = {}
  log.up = await until(() => Boolean(head()), 12000)
  if (!log.up) return { ...log, pass: false }
  head().click()
  log.on = await until(() => note()?.dataset.phoneNote === 'on', 10000)
  log.ringed = await until(() => Boolean(railRow()?.querySelector('[data-live]')), 5000)
  log.marked = Boolean(railRow()?.querySelector('[data-phone]'))
  log.signOn = head()?.dataset.headPhone === 'on'
  // Scrolled to its end, the thread shows its compact bar, which carries the sign too.
  log.barSignOn = pane()?.querySelector('[data-bar-phone]')?.dataset.barPhone === 'on'
  log.label = note()?.innerText.split('\n')[0] ?? ''
  await sleep(600)
  log.pass = Boolean(log.on && log.ringed && log.marked && log.signOn && log.barSignOn)
  return log
})()
