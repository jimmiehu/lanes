// A PAGE KEEPS ITS OWN STATE THROUGH A RELOAD, AND ONLY ONCE A PERSON TOUCHED IT.
//
//  - Untouched in this load, `window.lanes.state.set` answers `no-input`, and
//    no file is made — not for a page that took the focus and pressed itself
//    with a script, nor for a `stateSet` it posts in the envelope.
//  - A press on the page, and `set({ view: 'week' })` is kept: within two
//    seconds `.lanes/artifact-state/<its path>.json` holds it, and the
//    details say how much it keeps, with *reset*.
//  - 70 KB is `too-big`, and what was kept stays as it was.
//  - The page written again from outside loads again, and its `get()` gives
//    `{ view: 'week' }` back. Loaded again, it is untouched again: `set` is
//    `no-input` until a key typed on it, which counts.
//  - The state file made nonsense by hand: `get()` is null, `set`, after a
//    press, `unreadable`; the line under the head says *its state file could
//    not be read*; and the file is as it was.
//  - *reset* asks first, under the facts, with *Keep* focused; esc keeps it,
//    the file still there. *Reset* takes it: the page loads again, and its
//    `get()` is null.
//  - Reset, the page is untouched again, until the wheel turned over it.
//  - A link inside the page takes its frame to another artifact while the tab
//    goes on naming the first: that page's `get()` is null, not what the
//    first keeps, and its `set`, pressed, is `refused`; neither page's file
//    changes, and the other gains none.
//
// A press is made the way a person makes one: the check logs
// `lanes-check:press <x> <y>` and main presses there through the debugger
// (src/main/index.ts, driven runs only). The state file is read back the way
// the window reads a note, by its vault path.
//
// Wants the `artifact` stand-in CLI (see checks/README.md), the sample vault
// and a fresh state. Red before: a page had no `window.lanes.state`.
;(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const pane = (i) => document.querySelector(`[data-pane="${i}"]`)
  const key = (k, extra = {}) =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key: k, metaKey: true, bubbles: true, cancelable: true, ...extra }))
  const press = (k, on, extra = {}) => on?.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...extra }))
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
  const page = (msg) => frame()?.contentWindow?.postMessage(msg, '*')
  const PATH = 'projects/garden/week.html'
  const KEPT = `.lanes/artifact-state/${PATH}.json`
  const keptFile = async () => {
    const n = await window.lanes.note(KEPT)
    if (!n) return null
    try {
      return JSON.parse(n.body)
    } catch {
      return n.body
    }
  }
  // The page's own script: on each load it asks what it kept; armed by the
  // check, it keeps a value when its button is pressed; told to `set`, it
  // keeps one at once — touched or not, having first taken the focus and
  // pressed itself with a script, and posted the envelope by hand as well.
  const TEST = `<script>
let armed = null
const tell = (m) => parent.postMessage(m, '*')
addEventListener('message', (e) => {
  const d = e.data
  if (e.source !== parent || !d || !d.test) return
  if (d.test === 'arm') armed = d.value
  if (d.test === 'set') {
    if (d.fake) {
      document.getElementById('grab').focus()
      document.getElementById('grab').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }))
      parent.postMessage({ lanes: 1, type: 'stateSet', seq: 1, value: JSON.stringify(d.value) }, '*')
    }
    const has = typeof (window.lanes && window.lanes.state && window.lanes.state.set)
    if (has !== 'function') return tell({ tested: 'set', has })
    window.lanes.state.set(d.value).then((r) => tell({ tested: 'set', has, result: r }))
  }
  if (d.test === 'get') window.lanes.state.get().then((v) => tell({ tested: 'get', value: v }))
  if (d.test === 'go') location.href = d.to
  if (d.test === 'focus') document.getElementById('grab').focus()
})
addEventListener('load', () => {
  if (window.lanes && window.lanes.state) window.lanes.state.get().then((v) => tell({ tested: 'here', at: location.pathname, value: v }))
  else tell({ tested: 'here', value: 'no state' })
  document.getElementById('go').addEventListener('click', () => {
    const v = armed
    armed = null
    if (v === null) return tell({ tested: 'clicked' })
    window.lanes.state.set(v).then((r) => tell({ tested: 'clicked', result: r }))
  })
})
</script>`
  const html =
    `<!doctype html><html><head><meta charset="utf-8"><title>Garden week</title>` +
    `<style>body{margin:0}#go{position:absolute;left:20px;top:20px;width:200px;height:40px}#grab{position:absolute;left:20px;top:80px}</style></head><body>` +
    `<button id="go">This week</button><input id="grab"><ul style="margin-top:130px"><li>Sow the peas</li></ul>${TEST}</body></html>`
  const OTHER = 'projects/garden/other-week.html'
  const otherHtml = html.replace('<title>Garden week</title>', '<title>Other week</title>')
  const log = {}
  await sleep(2000)

  key('t')
  await sleep(600)
  await send(['The [week](file:projects/garden/week.html).', `<<write ${PATH}`, html, '>>', `<<write ${OTHER}`, otherHtml, '>>'].join('\n'))
  const link = () => pane(0)?.querySelector(`[data-artifact-link="${PATH}"]`)
  log.linkDrawn = await waitFor(() => Boolean(link()), 15000)
  if (!log.linkDrawn) return { ...log, pass: false }
  click(link())
  await waitFor(() => Boolean(frame()), 5000)
  await waitFor(() => composer()?.placeholder === 'Reply', 10000)

  const heard = []
  window.addEventListener('message', (e) => {
    if (e.source === frame()?.contentWindow && e.data?.tested) heard.push(e.data)
  })
  const said = async (what, n, ms = 4000) =>
    (await waitFor(() => heard.filter((h) => h.tested === what).length >= n, ms)) && heard.filter((h) => h.tested === what)[n - 1]
  const count = (what) => heard.filter((h) => h.tested === what).length
  // The first load's word came before the check listened: the page is asked again.
  page({ test: 'get' })
  const firstGet = await said('get', 1)
  log.thePageHasWindowLanesState = firstGet !== false && firstGet.value !== 'no state'
  if (!log.thePageHasWindowLanesState) return { ...log, pass: false }
  log.atFirstItKeepsNothing = firstGet.value === null

  /** A person's press on the page's button, made through main. */
  const pressButton = async (value) => {
    const n = count('clicked')
    page({ test: 'arm', value })
    await sleep(150)
    const r = frame().getBoundingClientRect()
    console.log(`lanes-check:press ${Math.round(r.left + 120)} ${Math.round(r.top + 40)}`)
    return (await said('clicked', n + 1, 6000))?.result ?? null
  }
  const setNow = async (value, fake = false) => {
    const n = count('set')
    page({ test: 'set', value, fake })
    return (await said('set', n + 1, 6000))?.result ?? null
  }
  const getNow = async () => {
    const n = count('get')
    page({ test: 'get' })
    return (await said('get', n + 1, 6000))?.value
  }

  /* ---------- untouched: nothing kept ---------- */

  const untouched = await setNow({ view: 'month' }, true)
  log.untouchedItIsNoInput = untouched?.ok === false && untouched.reason === 'no-input'
  await sleep(2000)
  log.untouchedNoFile = (await keptFile()) === null

  /* ---------- a press, and it is kept ---------- */

  const kept = await pressButton({ view: 'week' })
  log.aPressedSetIsOk = kept?.ok === true
  log.withinTwoSecondsTheFileHoldsIt = await waitFor(async () => {
    const f = await keptFile()
    return f?.v === 1 && f.artifact === PATH && JSON.stringify(f.state) === '{"view":"week"}'
  }, 2500)

  const meta = () => pane(1)?.querySelector('[data-meta="1"]')
  const fact = () => pane(1)?.querySelector('[data-fact="State"]')
  const factText = () => (fact()?.textContent ?? '').replace(/\s+/g, ' ')
  click(meta())
  log.theDetailsSayHowMuchWithReset = await waitFor(() => factText().includes('15 B') && factText().includes('reset'), 3000)
  if (!log.theDetailsSayHowMuchWithReset) log.stateFactSaid = factText()
  click(meta())
  await sleep(300)

  /* ---------- too big ---------- */

  const big = await setNow({ pad: 'x'.repeat(70 * 1024) })
  log.seventyKbIsTooBig = big?.ok === false && big.reason === 'too-big'
  await sleep(1500)
  log.andWhatWasKeptStays = JSON.stringify((await keptFile())?.state) === '{"view":"week"}'

  /* ---------- the page written again: given back ---------- */

  await waitFor(() => composer()?.placeholder === 'Reply', 10000)
  await sleep(600)
  const loadsBefore = count('here')
  await send([`<<write ${PATH}`, html.replace('</body>', '<!-- again --></body>'), '>>'].join('\n'))
  log.theRewrittenPageLoadsAgain = await waitFor(() => count('here') > loadsBefore, 8000)
  log.itsGetGivesItBack = JSON.stringify(heard.filter((h) => h.tested === 'here').at(-1)?.value) === '{"view":"week"}'
  // Loaded again, untouched again — until a key typed on it.
  const fresh = await setNow({ view: 'typed' })
  log.loadedAgainItIsUntouched = fresh?.ok === false && fresh.reason === 'no-input'
  frame().focus()
  page({ test: 'focus' })
  await sleep(300)
  console.log('lanes-check:key a')
  await sleep(500)
  const typed = await setNow({ view: 'typed' })
  log.aKeyTypedOnItCounts = typed?.ok === true
  log.andWhatItKeepsIsWritten = await waitFor(async () => JSON.stringify((await keptFile())?.state) === '{"view":"typed"}', 3000)

  /* ---------- a state file of nonsense ---------- */

  await waitFor(() => composer()?.placeholder === 'Reply', 10000)
  await sleep(600)
  const NONSENSE = '{ "v": 1, "state": oops'
  await send([`<<write ${KEPT}`, NONSENSE, '>>'].join('\n'))
  await waitFor(async () => (await keptFile()) === `${NONSENSE}\n` || (await keptFile()) === NONSENSE, 6000)
  log.overNonsenseGetIsNull = (await getNow()) === null
  await sleep(400)
  const overBad = await pressButton({ view: 'month' })
  log.overNonsenseSetIsUnreadable = overBad?.ok === false && overBad.reason === 'unreadable'
  const statusLine = () => pane(1)?.querySelector('[data-artifact-status]')?.getAttribute('data-artifact-status') ?? null
  log.theLineSaysTheStateFileCouldNotBeRead = await waitFor(() => statusLine() === 'its state file could not be read', 3000)
  await sleep(1500)
  log.theNonsenseIsAsItWas = String(await keptFile()).trim() === NONSENSE

  /* ---------- reset asks first ---------- */

  // A file that reads again, and a set that sees it.
  await waitFor(() => composer()?.placeholder === 'Reply', 10000)
  await sleep(600)
  await send([`<<write ${KEPT}`, JSON.stringify({ v: 1, artifact: PATH, at: '2027-03-01T08:00:00Z', state: { view: 'day' } }), '>>'].join('\n'))
  await waitFor(async () => JSON.stringify((await keptFile())?.state) === '{"view":"day"}', 6000)
  await sleep(400)
  const again = await pressButton({ view: 'day', open: ['peas'] })
  log.aFileThatReadsAgainTakesASet = again?.ok === true
  log.theLineNoLongerSaysSo = await waitFor(() => statusLine() !== 'its state file could not be read', 3000)
  await waitFor(async () => JSON.stringify((await keptFile())?.state) === '{"view":"day","open":["peas"]}', 3000)

  click(meta())
  await waitFor(() => factText().includes('reset'), 3000)
  const ask = () => pane(1)?.querySelector('[data-fact-ask="State"]')
  click(pane(1)?.querySelector('[data-fact-action="State"]'))
  log.resetAsksFirst = await waitFor(() => Boolean(ask()), 2000) && /Reset what this page keeps\?/.test(ask()?.textContent ?? '')
  log.keepIsTheOneFocused = document.activeElement?.hasAttribute?.('data-fact-keep') === true
  press('Escape', document.activeElement)
  log.escKeepsIt = await waitFor(() => !ask(), 2000)
  await sleep(1200)
  log.theFileIsStillThere = JSON.stringify((await keptFile())?.state) === '{"view":"day","open":["peas"]}'
  log.theDetailsStayOpen = Boolean(fact())

  const loadsBeforeReset = count('here')
  click(pane(1)?.querySelector('[data-fact-action="State"]'))
  await waitFor(() => Boolean(ask()), 2000)
  click(ask()?.querySelector('[data-fact-yes]'))
  log.resetTakesTheFile = await waitFor(async () => (await keptFile()) === null, 3000)
  log.thePageLoadsAgain = await waitFor(() => count('here') > loadsBeforeReset, 6000)
  log.andItsGetIsNull = heard.filter((h) => h.tested === 'here').at(-1)?.value === null
  log.theDetailsSayNoState = await waitFor(() => !fact(), 3000)
  click(meta())
  await sleep(300)

  /* ---------- another page in the same tab: refused ---------- */

  await sleep(400)
  const untouchedAfterReset = await setNow({ view: 'year' })
  log.resetItIsUntouched = untouchedAfterReset?.ok === false && untouchedAfterReset.reason === 'no-input'
  const box = frame().getBoundingClientRect()
  console.log(`lanes-check:wheel ${Math.round(box.left + 200)} ${Math.round(box.top + 200)}`)
  await sleep(500)
  const year = await setNow({ view: 'year' })
  log.theWheelTurnedOverItCounts = year?.ok === true
  await waitFor(async () => JSON.stringify((await keptFile())?.state) === '{"view":"year"}', 3000)
  log.theFirstPageKeepsAgain = year?.ok === true && JSON.stringify((await keptFile())?.state) === '{"view":"year"}'
  page({ test: 'go', to: 'other-week.html' })
  log.theFrameWentToTheOtherPage = await waitFor(() => heard.some((h) => h.tested === 'here' && h.at?.endsWith('/other-week.html')), 6000)
  log.theTabStillNamesTheFirst = pane(1)?.querySelector('[data-artifact]')?.getAttribute('data-artifact') === PATH
  log.itsGetIsNullNotTheFirstsState = heard.filter((h) => h.tested === 'here').at(-1)?.value === null
  await sleep(600)
  const stolen = await pressButton({ view: 'stolen' })
  log.itsSetIsRefused = stolen?.ok === false && stolen.reason === 'refused'
  await sleep(1500)
  log.neitherPagesFileChanges =
    JSON.stringify((await keptFile())?.state) === '{"view":"year"}' && (await window.lanes.note(`.lanes/artifact-state/${OTHER}.json`)) === null

  log.pass = Object.entries(log).every(([k, v]) => k === 'stateFactSaid' || v === true)
  return log
})()
