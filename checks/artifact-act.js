// A PAGE CAN ASK FOR SOMETHING DONE, AND LANES ONLY WRITES IT DOWN.
//
//  - `window.lanes.act(intent)`, called by an artifact's page just after a
//    person pressed on it, is written down by main: one line in the
//    artifact's action log, `.lanes/actions/<its path>.jsonl`, with an id and
//    a time of main's own and the artifact's path, and the page's promise
//    holds that same id and time. Nothing is sent to a thread; no chip, no
//    turn.
//  - Without a press, `no-press`, and no file — not even for a page that took
//    the focus for itself first, nor for an act it posts in the envelope.
//  - One press, one act: a second act on the same press is `no-press`.
//  - A press, and then the caret back in a composer before the page acts:
//    `not-focused`, and nothing written.
//  - Two presses closer than a quarter of a second: the second `too-fast`.
//  - An intent with a field its action does not take: `invalid`, naming the
//    field, nothing written.
//  - Comment mode on, a press on the page: a pick, never an act. The page's
//    own click never runs, and nothing is written.
//  - HEARING BACK. The page's `onStatus` callback hears every act, `pending`,
//    and the line under the head says *3 waiting*, the details *3 · 3
//    waiting*. A reader settles two from outside, writing the status file:
//    within two seconds the callback hears `applied` and `failed`, with what
//    the reader said, and the line *1 waiting* — and the page did not load
//    again. A callback that throws stops no other. The page written again: it
//    loads again, and the first thing its callback hears holds every act and
//    how it stands. A status file of nonsense: the line says *its status file
//    could not be read*, with the whole pane too, every act is `pending`
//    again, and the file is as the reader left it.
//  - A link inside the page takes its frame to another artifact while the tab
//    goes on naming the first. That page, pressed, asks: `refused`, and no
//    log is written for either page.
//
// A press is made the way a person makes one: the check logs
// `lanes-check:press <x> <y>` and main presses there through the debugger
// (src/main/index.ts, driven runs only). The log is read back the way the
// window reads a note, by its vault path.
//
// Wants the `artifact` stand-in CLI (see checks/README.md), the sample vault
// and a fresh state. Red before: a page had no `window.lanes.act`.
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
  const typeIn = (el, text) => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(el, text)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const composer = () => pane(0)?.querySelector('textarea') ?? null
  const send = async (text) => {
    const c = composer()
    if (!c) return false
    typeIn(c, text)
    await sleep(200)
    press('Enter', c)
    return true
  }
  const frame = () => pane(1)?.querySelector('iframe[data-artifact-frame]') ?? null
  const page = (msg) => frame()?.contentWindow?.postMessage(msg, '*')
  const turns = () => document.querySelectorAll('[data-msg-role]').length
  const chips = () => pane(0)?.querySelectorAll('[data-quote-chip]').length ?? 0
  const PATH = 'projects/garden/tasks.html'
  const LOG = `.lanes/actions/${PATH}.jsonl`
  const logLines = async () => {
    const n = await window.lanes.note(LOG)
    return n ? n.body.split('\n').filter(Boolean).map((l) => JSON.parse(l)) : null
  }
  // The page's own script. Armed by the check with what to ask, it asks it
  // when its button is pressed, the way a page would; told to `call`, it tries
  // without a press — having taken the focus for itself, and posting the
  // envelope by hand as well.
  const TEST = `<script>
let armed = null
const tell = (m) => parent.postMessage(m, '*')
addEventListener('message', (e) => {
  const d = e.data
  if (e.source !== parent || !d || !d.test) return
  if (d.test === 'arm') armed = d
  if (d.test === 'go') location.href = d.to
  if (d.test === 'listen') {
    const stop = window.lanes.onStatus((acts) => {
      tell({ tested: 'late', n: acts.length })
      stop()
    })
  }
  if (d.test === 'call') {
    document.getElementById('grab').focus()
    parent.postMessage({ lanes: 1, type: 'act', seq: 1, intent: JSON.stringify(d.intent) }, '*')
    const has = typeof (window.lanes && window.lanes.act)
    if (has !== 'function') return tell({ tested: 'call', has })
    window.lanes.act(d.intent).then((r) => tell({ tested: 'call', has, result: r }))
  }
})
addEventListener('load', () => tell({ tested: 'here', at: location.pathname }))
if (window.lanes && window.lanes.onStatus) {
  window.lanes.onStatus(() => { throw new Error('a callback of the page’s that throws') })
  window.lanes.onStatus((acts) => tell({ tested: 'status', at: location.pathname, acts: acts.map((a) => ({ id: a.id, item: a.item, state: a.state, say: a.say })) }))
}
addEventListener('load', () => document.getElementById('go').addEventListener('click', () => {
  const a = armed
  tell({ tested: 'clicked' })
  if (!a) return
  const run = async () => {
    const results = []
    for (const intent of a.intents) results.push(await window.lanes.act(intent))
    tell({ tested: 'acted', results })
  }
  if (a.later) setTimeout(run, a.later)
  else run()
}))
</script>`
  const html =
    `<!doctype html><html><head><meta charset="utf-8"><title>Garden tasks</title>` +
    `<style>body{margin:0}#go{position:absolute;left:20px;top:20px;width:200px;height:40px}#grab{position:absolute;left:20px;top:80px}</style></head><body>` +
    `<button id="go" data-item="bed:3">Water the beans</button><input id="grab"><ul style="margin-top:130px"><li>Order seed</li></ul>${TEST}</body></html>`
  const OTHER = 'projects/garden/other.html'
  const otherHtml = html.replace('<title>Garden tasks</title>', '<title>Other tasks</title>')
  const DONE = { action: 'done', item: 'bed:3', label: 'Water the beans' }
  const log = {}
  await sleep(2000)

  key('t')
  await sleep(600)
  await send(['The [tasks](file:projects/garden/tasks.html).', `<<write ${PATH}`, html, '>>', `<<write ${OTHER}`, otherHtml, '>>'].join('\n'))
  const link = () => pane(0)?.querySelector(`[data-artifact-link="${PATH}"]`)
  log.linkDrawn = await waitFor(() => Boolean(link()), 15000)
  if (!log.linkDrawn) return { ...log, pass: false }
  click(link())
  await waitFor(() => Boolean(frame()), 5000)
  await waitFor(() => composer()?.placeholder === 'Reply', 10000)
  await sleep(1500)
  const turnsBefore = turns()

  const heard = []
  window.addEventListener('message', (e) => {
    if (e.source === frame()?.contentWindow && e.data?.tested) heard.push(e.data)
  })
  const said = async (what, n, ms = 4000) =>
    (await waitFor(() => heard.filter((h) => h.tested === what).length >= n, ms)) && heard.filter((h) => h.tested === what)[n - 1]
  /** A person's press on the page's button, made through main. */
  let presses = 0
  let acts = 0
  const pressAt = () => {
    const r = frame().getBoundingClientRect()
    console.log(`lanes-check:press ${Math.round(r.left + 120)} ${Math.round(r.top + 40)}`)
  }
  const pressButton = async (arm) => {
    page({ test: 'arm', ...arm })
    await sleep(150)
    pressAt()
    presses += 1
    return said('clicked', presses)
  }
  const acted = async (arm) => {
    if (!(await pressButton(arm))) return null
    acts += 1
    return (await said('acted', acts, 6000))?.results ?? null
  }

  /* ---------- without a press: nothing ---------- */

  page({ test: 'call', intent: DONE })
  const called = await said('call', 1)
  log.thePageHasWindowLanesAct = called?.has === 'function'
  if (!log.thePageHasWindowLanesAct) return { ...log, pass: false }
  log.withoutAPressItIsNoPress = called?.result?.ok === false && called.result.reason === 'no-press'
  await sleep(1000)
  log.withoutAPressNoLog = (await logLines()) === null

  /* ---------- a press: one line, the page holding its id ---------- */

  const first = await acted({ intents: [DONE] })
  log.aPressIsHeard = Boolean(first)
  if (!first) return { ...log, pass: false }
  log.thePageIsAnsweredOk = first[0]?.ok === true && /^[0-9a-f]{12}$/.test(first[0].id ?? '') && typeof first[0].at === 'string'
  const one = await logLines()
  log.oneLineInTheLog = one?.length === 1
  log.theLineHoldsWhatThePageWasTold = one?.[0]?.id === first[0]?.id && one?.[0]?.at === first[0]?.at
  log.theLineNamesTheArtifactAndTheIntent =
    one?.[0]?.v === 1 && one[0].artifact === PATH && one[0].action === 'done' && one[0].item === 'bed:3' && one[0].label === 'Water the beans'
  log.nothingSentNoChip = turns() === turnsBefore && chips() === 0

  /* ---------- one press, one act ---------- */

  await sleep(400)
  const twice = await acted({ intents: [{ action: 'done', item: 'bed:4' }, { action: 'done', item: 'bed:5' }] })
  log.theFirstActOfAPressIsTaken = twice?.[0]?.ok === true
  log.theSecondIsNoPress = twice?.[1]?.ok === false && twice[1].reason === 'no-press'
  log.oneMoreLineOnly = (await logLines())?.map((l) => l.item).join() === 'bed:3,bed:4'

  /* ---------- a press, then the caret back in a composer ---------- */

  await sleep(400)
  page({ test: 'arm', intents: [{ action: 'done', item: 'bed:6' }], later: 700 })
  await sleep(150)
  pressAt()
  presses += 1
  await said('clicked', presses)
  composer().focus()
  acts += 1
  const unfocused = (await said('acted', acts, 6000))?.results
  log.withoutTheFocusItIsNotFocused = unfocused?.[0]?.ok === false && unfocused[0].reason === 'not-focused'
  log.andNothingIsWritten = (await logLines())?.length === 2

  /* ---------- two presses too close ---------- */

  await sleep(400)
  page({ test: 'arm', intents: [{ action: 'done', item: 'bed:7' }] })
  await sleep(150)
  // A moment apart, so the second press is one of its own and not lost in
  // the first, which is still down.
  pressAt()
  await sleep(40)
  pressAt()
  presses += 2
  await said('clicked', presses)
  acts += 2
  const fast = [(await said('acted', acts - 1, 6000))?.results?.[0], (await said('acted', acts, 6000))?.results?.[0]]
  log.ofTwoPressesTooCloseOneIsTaken = fast.filter((r) => r?.ok === true).length === 1
  log.theOtherIsTooFast = fast.filter((r) => r?.ok === false && r.reason === 'too-fast').length === 1
  if (!log.theOtherIsTooFast) log.tooFastSaw = JSON.stringify(fast)
  log.oneLineForThem = (await logLines())?.length === 3

  /* ---------- a field its action does not take ---------- */

  await sleep(400)
  const odd = await acted({ intents: [{ action: 'done', item: 'bed:8', path: '../x' }] })
  log.aFieldItDoesNotTakeIsInvalid = odd?.[0]?.ok === false && odd[0].reason === 'invalid' && odd[0].field === 'path'
  const spelt = await (async () => {
    await sleep(400)
    return acted({ intents: [{ action: 'done', item: '../../.claude/settings' }] })
  })()
  log.anItemThatSpellsAPathIsInvalid = spelt?.[0]?.ok === false && spelt[0].reason === 'invalid' && spelt[0].field === 'item'
  log.neitherIsWritten = (await logLines())?.length === 3

  /* ---------- comment mode: a press is a pick ---------- */

  await sleep(400)
  page({ test: 'arm', intents: [{ action: 'done', item: 'bed:9' }] })
  const toggle = () => pane(1)?.querySelector('[data-artifact-action="comment"]')
  click(toggle())
  log.commentModeOn = await waitFor(() => toggle()?.dataset.on === '1', 3000)
  await sleep(300)
  const clickedBefore = heard.filter((h) => h.tested === 'clicked').length
  pressAt()
  const field = () => pane(1)?.querySelector('[data-artifact-field="new"]')
  log.thePressIsAPick = await waitFor(() => Boolean(field()), 4000)
  await sleep(1500)
  log.thePagesClickNeverRan = heard.filter((h) => h.tested === 'clicked').length === clickedBefore
  log.andNoActIsWritten = (await logLines())?.length === 3
  press('Escape', field()?.querySelector('textarea'))
  // The pick left comment mode; the field, closed, leaves nothing open.
  log.commentModeOffAfterThePick = await waitFor(() => toggle()?.dataset.on === '0' && !field(), 2000)

  log.noTurnNoChipThroughout = turns() === turnsBefore && chips() === 0

  /* ---------- hearing back ---------- */

  const statuses = () => heard.filter((h) => h.tested === 'status')
  const lastStatus = () => statuses().at(-1)?.acts ?? null
  const states = (acts) => (acts ?? []).map((a) => `${a.item}:${a.state}${a.say ? `:${a.say}` : ''}`).join()
  const loads = () => heard.filter((h) => h.tested === 'here').length
  const statusLine = () => pane(1)?.querySelector('[data-artifact-status]')?.getAttribute('data-artifact-status') ?? null
  log.thePageHearsEveryActPending = await waitFor(() => states(lastStatus()) === 'bed:3:pending,bed:4:pending,bed:7:pending', 4000)
  log.theLineSaysThreeWaiting = await waitFor(() => statusLine() === '3 waiting', 3000)
  const meta = () => pane(1)?.querySelector('[data-meta="1"]')
  const fact = () => (pane(1)?.querySelector('[data-fact="Actions"]')?.textContent ?? '').replace(/\s+/g, ' ')
  click(meta())
  log.theDetailsSayThreeOfThreeWaiting = await waitFor(() => fact().includes('3 · 3 waiting') && fact().includes('open as text'), 3000)
  click(meta())
  await sleep(400)

  // A reader, from outside: two acts settled, in the status file beside the log.
  const lines = await logLines()
  const idOf = (item) => lines?.find((l) => l.item === item)?.id
  const STATUS = `.lanes/actions/${PATH}.status.json`
  const settled = JSON.stringify({ v: 1, acts: { [idOf('bed:3')]: { state: 'applied', at: '2027-03-01T08:00:02Z', say: 'Watered.' }, [idOf('bed:4')]: { state: 'failed', say: 'No such bed.' } } })
  const loadsBefore = loads()
  await send([`<<write ${STATUS}`, settled, '>>'].join('\n'))
  log.theCallbackHearsItSettledWithinTwoSeconds = await waitFor(
    () => states(lastStatus()) === 'bed:3:applied:Watered.,bed:4:failed:No such bed.,bed:7:pending',
    6000
  )
  log.theLineSaysOneWaiting = await waitFor(() => statusLine() === '1 waiting', 3000)
  log.thePageDidNotLoadAgain = loads() === loadsBefore
  log.aCallbackThatThrowsStopsNoOther = statuses().length >= 2


  // The page written again: loaded again, and told everything first.
  await waitFor(() => composer()?.placeholder === 'Reply', 10000)
  await sleep(600)
  await send([`<<write ${PATH}`, html.replace('</body>', '<!-- again --></body>'), '>>'].join('\n'))
  log.theRewrittenPageLoadsAgain = await waitFor(() => loads() > loadsBefore, 8000)
  const firstAfter = async () => {
    const at = heard.map((h) => h.tested).lastIndexOf('here')
    return heard.slice(at).find((h) => h.tested === 'status')?.acts ?? null
  }
  log.itsFirstCallbackHoldsEveryActAndHowItStands = await waitFor(
    async () => states(await firstAfter()) === 'bed:3:applied:Watered.,bed:4:failed:No such bed.,bed:7:pending',
    5000
  )


  // A status file of nonsense.
  await waitFor(() => composer()?.placeholder === 'Reply', 10000)
  await sleep(600)
  // A callback given late is told at once, and the function it was answered
  // with stops it: it hears nothing of the change below.
  page({ test: 'listen' })
  log.aLateCallbackIsToldAtOnce = (await said('late', 1, 1500))?.n === 3
  const NONSENSE = '{ "v": 1, "acts": oops'
  await send([`<<write ${STATUS}`, NONSENSE, '>>'].join('\n'))
  log.theLineSaysTheStatusFileCouldNotBeRead = await waitFor(() => statusLine() === 'its status file could not be read', 6000)
  log.everyActIsPendingAgain = await waitFor(() => states(lastStatus()) === 'bed:3:pending,bed:4:pending,bed:7:pending', 3000)
  log.aStoppedCallbackHearsNoMore = heard.filter((h) => h.tested === 'late').length === 1
  log.theStatusFileIsAsTheReaderLeftIt = ((await window.lanes.note(STATUS))?.body ?? '').trim() === NONSENSE
  const fullButton = () => pane(1)?.querySelector('[data-artifact-action="whole"]')
  click(fullButton())
  const floated = () => pane(1)?.querySelector('[data-artifact-full="1"] [data-artifact-status]')?.getAttribute('data-artifact-status') ?? null
  log.withTheWholePaneTooItSaysSo = await waitFor(() => floated() === 'its status file could not be read', 3000)
  click(fullButton())
  await waitFor(() => !pane(1)?.querySelector('[data-artifact-full="1"]'), 3000)
  await sleep(600)

  /* ---------- another page in the same tab: refused ---------- */

  await sleep(600)
  page({ test: 'go', to: 'other.html' })
  log.theFrameWentToTheOtherPage = await waitFor(() => heard.some((h) => h.tested === 'here' && h.at.endsWith('/other.html')), 6000)
  log.theTabStillNamesTheFirst = pane(1)?.querySelector('[data-artifact]')?.getAttribute('data-artifact') === PATH
  await sleep(600)
  const elsewhere = await acted({ intents: [{ action: 'done', item: 'bed:10' }] })
  log.anotherPageInTheTabIsRefused = elsewhere?.[0]?.ok === false && elsewhere[0].reason === 'refused'
  log.theOtherPageHearsNothingOfActs = !heard.some((h) => h.tested === 'status' && h.at.endsWith('/other.html'))
  log.neitherPageGetsALine = (await logLines())?.length === 3 && (await window.lanes.note(`.lanes/actions/${OTHER}.jsonl`)) === null

  log.noChipThroughout = chips() === 0
  log.pass = Object.values(log).every((v) => v === true)
  return log
})()
