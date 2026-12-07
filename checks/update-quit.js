// AN UPDATE LEFT ALONE GOES IN WHEN YOU QUIT — AND SAYS SO WHILE IT DOES.
//
// "Update ready" is said in the status bar, and nothing is asked of it here:
// the run ends, the app quits as it would at the end of a day, and the update
// goes in then, not reopened. The quit puts the window away and shows a small
// panel, "Installing the update", while the new app is copied beside the old
// one (swap.sh --stage), and leaves a note for the next launch (install.json).
// In a development run nothing is swapped, so what would have been done is
// written to the run's follow home, with what the panel showed, and
// checks/update-plan.mjs, run after the app has quit, holds it to an install
// that does not reopen, with the panel shown and the note left.
//
// Red at the commit before: nothing was installed on quit. Red before
// update-status: nothing was shown while it went in, and no note was left.
// The runner seeds ready.json (`"update": true`).
;(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const q = (s) => document.querySelector(s)
  await sleep(2600)
  if (q('[data-rail-shell="shut"]')) q('[data-rail-shell="shut"]').dispatchEvent(new MouseEvent('click', { bubbles: true }))
  for (let i = 0; i < 30 && !q('[data-update-line]'); i++) await sleep(100)
  const log = {}
  // Asked safely, so an app without it is a red result rather than a broken run.
  const asked = async () => (typeof window.lanes.update === 'function' ? window.lanes.update() : undefined)
  log.lineShown = Boolean(q('[data-statusbar] [data-update-line]'))
  log.nothingAsked = (await asked())?.restart === null
  log.pass = log.lineShown && log.nothingAsked
  return JSON.stringify(log, null, 1)
})()
