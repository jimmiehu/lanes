// For --shot: a Guarded question as it stands, in plain words with the command
// shown, after one earlier answer left its quiet line above it (see
// ask-card.js for what it holds). Passes once the second question is up.
;(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const click = (el) => el && el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  const pane = () => document.querySelector('[data-pane="0"]')
  const set = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set
  const ask = () => pane()?.querySelector('[data-ask]')
  const until = async (fn, tries = 60) => {
    for (let i = 0; i < tries; i += 1) {
      if (fn()) return true
      await sleep(250)
    }
    return false
  }
  const send = async (words) => {
    const c = pane().querySelector('textarea')
    c.focus()
    set.call(c, words)
    c.dispatchEvent(new Event('input', { bubbles: true }))
    await sleep(200)
    c.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
  }
  await sleep(2600)
  await send('How long is each chapter?')
  await until(() => Boolean(ask()))
  click(ask()?.querySelector('[data-ask-answer="allow"]'))
  await until(() => /Counted/.test(pane().innerText))
  await sleep(800)
  await send('And how long now?')
  const up = await until(() => Boolean(ask()))
  click(ask()?.querySelector('[data-ask-more]'))
  await sleep(600)
  return JSON.stringify({ pass: up && Boolean(ask()?.querySelector('[data-ask-cmd]')) })
})()
