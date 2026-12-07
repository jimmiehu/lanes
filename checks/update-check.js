// SETTINGS → CHECK FOR UPDATES: pressed, it asks follow.sh, and says what it found.
//
// The ⌘, panel has a Check for updates row. Pressed, main runs follow.sh's
// `check` (src/main/update.ts), which fetches the followed branch's upstream
// and builds it if it is newer; while it runs the row says Checking…, and a
// second press starts nothing; then the panel says, in follow.sh's own words,
// what it found. With nothing followed it says how to turn following on.
//
// The world's follow home holds a stand-in follow.sh (checks/run.mjs,
// `followCheck`) that takes a second, says the line a real check says when it
// found new commits, and removes itself — so the second press finds nothing
// followed. It says something else if it was asked for anything but `check`,
// or if anything of the app's LANES_* environment reached it.
//
// Red before: there is no Check for updates. Writes nothing; spends no turns.
;(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const click = (el) => el && el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  const key = (k, opts = {}) =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...opts }))
  const q = (sel) => document.querySelector(sel)
  const FOUND =
    'Found 2 new commits on origin/main, and building them now. Lanes says Update ready when the build is done.'
  const log = {}
  await sleep(2600)

  key(',', { metaKey: true })
  await sleep(600)
  const button = () => q('[data-update-check]')
  const said = () => q('[data-update-said]')
  log.there = Boolean(button())
  if (!log.there) return JSON.stringify({ ...log, pass: false }, null, 1)

  // --- pressed: Checking…, and a second press starts nothing ---
  click(button())
  await sleep(250)
  log.saysChecking = button()?.getAttribute('data-update-checking') === '1' && /Checking…/.test(button()?.innerText ?? '')
  click(button())
  for (let i = 0; i < 60 && !said(); i++) await sleep(100)
  log.said = said()?.textContent ?? null
  log.saysWhatItFound = said()?.getAttribute('data-update-said') === 'ok' && log.said === FOUND
  log.doneChecking = !button()?.hasAttribute('data-update-checking') && !/Checking/.test(button()?.innerText ?? '')
  // Had the second press run the stand-in again, it would have found itself
  // gone — and the line would be the one about turning following on.
  await sleep(1500)
  log.oneRunOnly = said()?.textContent === FOUND

  // --- pressed again: the stand-in is gone, so nothing is followed ---
  click(button())
  for (let i = 0; i < 60 && !(said() && said().textContent !== FOUND); i++) await sleep(100)
  log.again = said()?.textContent ?? null
  log.saysHowToFollow = said()?.getAttribute('data-update-said') === 'not' && /npm run follow -- on main/.test(log.again ?? '')

  log.pass = Boolean(
    log.there && log.saysChecking && log.saysWhatItFound && log.doneChecking && log.oneRunOnly && log.saysHowToFollow
  )
  return JSON.stringify(log, null, 1)
})()
