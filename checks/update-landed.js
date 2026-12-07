// THE LAUNCH AFTER AN UPDATE WENT IN SAYS SO, QUIETLY.
//
// Starting an install, the app leaves a note in its follow home (install.json):
// the commit it was, the one it is putting in, what that brings. The launch
// after reads it once: this app is the commit it was putting in, so the update
// went in, and the status bar says "Updated · 2 changes" — no dot, no ink,
// nothing to do. Pressed, it opens to what the update brought, newest first,
// with nothing to restart; closed again, it goes. The note is read once: main
// removed it, so the next launch says nothing.
//
// Red before (update-status): nothing read the note, and nothing was said.
// The runner seeds the note (`"landed": "ok"`).
;(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const click = (el) => el && el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  const q = (s) => document.querySelector(s)
  const flat = (s) => (s ?? '').replace(/\s+/g, ' ').trim()
  const log = {}
  await sleep(2600)
  for (let i = 0; i < 30 && !q('[data-update-line]'); i++) await sleep(100)
  log.line = flat(q('[data-update-line]')?.textContent)
  log.saysUpdated = log.line === 'Updated · 2 changes'
  log.inTheStatusBar = Boolean(q('[data-statusbar] [data-update-landed="ok"] [data-update-line]'))
  log.noDotNoRestart = !q('[data-update-line] span[style*="border-radius"]') && !q('[data-update-restart]')
  const landed = typeof window.lanes.updateLanded === 'function' ? await window.lanes.updateLanded() : null
  log.mainSaysTheSame = landed?.ok === true && landed?.notes?.length === 2 && landed?.why === null

  click(q('[data-update-line]'))
  await sleep(250)
  const card = q('[data-update-notes]')
  log.card = flat(card?.textContent)
  log.whatItBrought = JSON.stringify([...document.querySelectorAll('[data-update-note]')].map((n) => flat(n.textContent))) === JSON.stringify(['what the update brought', 'and one more thing'])
  log.nothingToRestart = Boolean(card) && !q('[data-update-restart]') && !q('[data-update-cancel]')
  click(document.querySelector('[data-update-note] > div'))
  await sleep(200)
  log.aBodyOpens = flat(q('[data-update-body]')?.textContent) === 'And why.'

  // Closed, it goes: said once.
  click(q('[data-update-line]'))
  await sleep(250)
  log.goneOnceClosed = !q('[data-update-line]')

  log.pass = Boolean(log.saysUpdated && log.inTheStatusBar && log.noDotNoRestart && log.mainSaysTheSame && log.whatItBrought && log.nothingToRestart && log.aBodyOpens && log.goneOnceClosed)
  return JSON.stringify(log, null, 1)
})()
