// A PAGE'S DRAFT STAYS IN A THREAD THAT WAS NOT YET READ.
//
// A strip comes back on launch as titles alone: a tab is read the first time
// it is in front, and that read resets its composer and its chip. The thread
// a draft goes to — the one attached to the artifact — can be such a tab,
// restored behind another and never looked at. The draft has to land after
// that read, not before it: the chip is there, and stays, with the thread's
// own turns drawn above it.
//
// The seed restores two sample threads, the second in front, and attaches the
// first to the page; the check writes the page from a new thread, opens it and
// presses the page's button, which hands over a draft. Wants the `artifact` stand-in CLI,
// the sample vault with its threads, and the seed in checks/manifest.json. Red
// before: the read landed after the chip and took it away.
;(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const pane = (i) => document.querySelector(`[data-pane="${i}"]`)
  const key = (k, extra = {}) =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key: k, metaKey: true, bubbles: true, cancelable: true, ...extra }))
  const press = (k, on) => on?.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
  const click = (el) => el?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  const waitFor = async (test, ms = 10000) => {
    for (let t = 0; t < ms && !(await test()); t += 100) await sleep(100)
    return Boolean(await test())
  }
  const composer = () => pane(0)?.querySelector('textarea') ?? null
  const send = async (text) => {
    const c = composer()
    if (!c) return false
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(c, text)
    c.dispatchEvent(new Event('input', { bubbles: true }))
    await sleep(200)
    press('Enter', c)
    return true
  }
  const frame = () => pane(1)?.querySelector('iframe[data-artifact-frame]') ?? null
  const chip = () => pane(0)?.querySelector('[data-quote-chip="page"]') ?? null
  const chipText = () => chip()?.querySelector('[data-quote-text]')?.textContent ?? null
  const PATH = 'projects/garden/board.html'
  const ATTACHED = '5a3e0001-0000-4000-8000-000000000001'
  const html =
    `<!doctype html><html><head><meta charset="utf-8"><title>Garden board</title>` +
    `<style>body{margin:0}#go{position:absolute;left:20px;top:20px;width:200px;height:40px}</style></head><body>` +
    `<button id="go">Send ticks</button><script>` +
    `document.getElementById('go').addEventListener('click', () => window.lanes.draft('Garden ticks', 'Done on the board: water the beans'))` +
    `</script></body></html>`
  const log = {}
  await sleep(2500)

  const state = (await window.lanes.bootstrap()).state
  log.seededAsAttached = state.attachments?.[ATTACHED] === PATH
  log.restoredBehind = (pane(0)?.querySelectorAll('[data-tab]').length ?? 0) >= 2
  if (!log.seededAsAttached || !log.restoredBehind) return { ...log, pass: false }

  key('t')
  await sleep(600)
  await send(['The [board](file:projects/garden/board.html).', `<<write ${PATH}`, html, '>>'].join('\n'))
  const link = () => pane(0)?.querySelector(`[data-artifact-link="${PATH}"]`)
  log.linkDrawn = await waitFor(() => Boolean(link()), 15000)
  if (!log.linkDrawn) return { ...log, pass: false }
  await waitFor(() => composer()?.placeholder === 'Reply', 10000)
  click(link())
  await waitFor(() => Boolean(frame()), 5000)
  await sleep(1500)

  // A person's press on the page's button, made through main (see artifact-draft.js).
  const r = frame().getBoundingClientRect()
  console.log(`lanes-check:press ${Math.round(r.left + 120)} ${Math.round(r.top + 40)}`)
  log.aChipFromThePage = await waitFor(() => chipText() === 'Done on the board: water the beans', 6000)
  // The read of the restored thread, landing a moment later, would take it.
  await sleep(2500)
  log.theChipStays = chipText() === 'Done on the board: water the beans'
  log.inTheAttachedThread = (pane(0)?.querySelector('[data-tab-on="1"]')?.getAttribute('title') ?? '').includes('Garden — spring beds')
  log.withItsTurnsDrawn = (pane(0)?.innerText ?? '').includes('Which beds still need compost')

  log.pass = Object.values(log).every((v) => v === true)
  return log
})()
