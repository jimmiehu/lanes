// HOW A THREAD THE PHONE HOLDS LOOKS, for the screenshot (--shot).
//
// The thread fixture, held by the stand-in phone for the whole run: the rail's
// row with its phone mark and ringed dot, and the pane with the note over the
// composer, a draft typed and Enter pressed once, so the note has just
// flashed. Passes when all of that is on screen.
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const SESSION = '5eed0000-0000-4000-8000-00000000f17e'
  const pane = () => document.querySelector('[data-pane="0"]')
  const note = () => pane()?.querySelector('[data-elsewhere]')
  const composer = () => pane()?.querySelector('textarea')
  const railRow = () => document.querySelector(`[data-rail-row="chat"][data-rail-id="${SESSION}"]`)
  const until = async (fn, ms) => {
    for (let t = 0; t < ms; t += 250) {
      if (fn()) return true
      await sleep(250)
    }
    return Boolean(fn())
  }
  const log = {}
  log.noteShown = await until(() => Boolean(note()), 12000)
  if (!log.noteShown) return { ...log, pass: false }
  const set = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set
  set.call(composer(), 'Is the beta note done too?')
  composer().dispatchEvent(new Event('input', { bubbles: true }))
  await sleep(200)
  composer().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
  await sleep(400)
  log.marked = Boolean(railRow()?.querySelector('[data-phone]'))
  log.ringed = Boolean(railRow()?.querySelector('[data-live]'))
  log.label = note()?.innerText.split('\n')[0] ?? ''
  log.pass = log.marked && log.ringed
  return log
})()
