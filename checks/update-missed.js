// AN UPDATE THAT DID NOT GO IN SAYS SO, AND WHY — AND IS STILL READY.
//
// The note the last install left names this app as the one it was replacing:
// the app is still that commit, so the update did not go in. swap.sh's log
// says why in its last `not updated: …` since the note was left — here, that
// Lanes was opened again before it could be replaced — and not a reason from
// before it. The update is still ready, so the status bar says "Update ready",
// with "did not go in last time" in place of "goes in when you quit"; its card
// says why, in the app's words, and that it goes in the next time you quit.
//
// Red before (update-status): nothing read the note, and the bar said only
// what it always said, so a skipped install looked like no update at all.
// The runner seeds ready.json and the note (`"update": true`, `"landed": "missed"`).
;(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const click = (el) => el && el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  const q = (s) => document.querySelector(s)
  const flat = (s) => (s ?? '').replace(/\s+/g, ' ').trim()
  const log = {}
  await sleep(2600)
  for (let i = 0; i < 30 && !q('[data-update-line]'); i++) await sleep(100)
  log.line = flat(q('[data-update-line]')?.textContent)
  log.saysItDidNotGoIn = log.line === 'Update ready · did not go in last time'
  log.marked = Boolean(q('[data-statusbar] [data-update-landed="missed"]'))
  const landed = typeof window.lanes.updateLanded === 'function' ? await window.lanes.updateLanded() : null
  log.mainSaysWhy = landed?.ok === false && landed?.why === 'Lanes was opened again before it could be replaced'

  click(q('[data-update-line]'))
  await sleep(250)
  log.why = flat(q('[data-update-why]')?.textContent)
  log.cardSaysWhy = log.why === 'Last time you quit, it did not go in: Lanes was opened again before it could be replaced. It goes in the next time you quit.'
  log.stillReady = Boolean(q('[data-update-restart]')) && document.querySelectorAll('[data-update-note]').length === 2

  log.pass = Boolean(log.saysItDidNotGoIn && log.marked && log.mainSaysWhy && log.cardSaysWhy && log.stillReady)
  return JSON.stringify(log, null, 1)
})()
