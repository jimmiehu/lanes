// A COMMENT ON AN ARTIFACT GOES TO A THREAD — one at a time, or all at once.
//
//  - *Send* on a comment's field puts it in a thread's composer, unsent: what
//    it is about as the chip — ON ARTIFACT — and its words. With no thread
//    attached to the artifact and none that wrote it, the thread is a new one,
//    attached to the artifact. It opens on the left. Sent from there, the
//    comment is marked sent, with that thread and the time.
//  - What reaches the CLI is the wire format, `About the HTML file \`<path>\`
//    in this folder ("<title>"), at \`<selector>\` — a local file; read and
//    change it with the file tools:`, the words it is about quoted under it,
//    and the comment after; the message is drawn as a block naming the page.
//  - ⇧↵ in the field sends a new comment at once — to the thread now attached.
//  - *go through* on the details' Comments row: a new thread named
//    `Comments · <title> · <day>`, attached to the artifact, sent every open
//    comment by its id; each is marked sent to it.
//  - The page written since a comment was sent: its row says *changed since
//    you sent this*, and so does its field; ✓ resolves it, out of the file.
//  - ⌘K's COMMENTS lists an artifact's comments beside the notes'; one whose
//    page is gone is listed as such, and ↵ attaches it to the artifact in
//    front. What the gone page kept goes with it, the row says so, and the
//    details say *State* — unless the artifact in front keeps its own: then
//    the row says that, and both stay where they are.
//
// The stand-in answers with what it was sent, so the reply is the wire itself.
// That a comment goes to the thread that last wrote its page is held by
// artifact-threads.mjs: the stand-in writes no transcript to find it by.
//
// Wants the `artifact` stand-in CLI (see checks/README.md), the sample vault
// and a fresh state. Red before: nothing sent a comment anywhere.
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
    const proto = el instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, text)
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
  const offer = () => pane(1)?.querySelector('[data-comment-offer]')
  const field = (kind) => pane(1)?.querySelector(`[data-artifact-field="${kind}"]`) ?? null
  const box = (kind = 'new') => field(kind)?.querySelector('textarea') ?? null
  const threadTab = () => pane(0)?.querySelector('[data-tab-on="1"]')?.dataset.tabKey ?? null
  const threadTabs = () => pane(0)?.querySelectorAll('[data-tab]').length ?? 0
  const PATH = 'projects/garden/plan.html'
  const comments = async () => {
    const r = await window.lanes.artifactComments(PATH)
    return r?.ok ? r.comments : []
  }
  const byText = async (t) => (await comments()).find((c) => c.text === t)
  const state = async () => (await window.lanes.bootstrap()).state
  const TEST = `<script>
addEventListener('message', (e) => {
  const d = e.data
  if (e.source !== parent || !d || !d.test) return
  if (d.test === 'select') {
    const el = document.querySelector(d.in)
    const t = [...el.childNodes].find((n) => n.nodeType === 3 && n.data.includes(d.text))
    const i = t.data.indexOf(d.text)
    const r = document.createRange()
    r.setStart(t, i)
    r.setEnd(t, i + d.text.length)
    getSelection().removeAllRanges()
    getSelection().addRange(r)
  }
  if (d.test === 'unselect') getSelection().removeAllRanges()
})
</script>`
  const html = (extra = '') =>
    `<!doctype html><html><head><meta charset="utf-8"><title>Bed plan</title></head><body><section id="beds">` +
    `<p id="rot">The plan rests on crop rotation as its frame.</p>` +
    `<p id="sup">Seed comes from three suppliers, weighted by plot size.</p>` +
    `<p id="year">In the second year, the beans move to bed four.</p>${extra}</section>${TEST}</body></html>`
  /** A comment written on words of the page, the way a person writes one. */
  const write = async (inSel, words, text) => {
    page({ test: 'unselect' })
    await waitFor(() => !offer(), 3000)
    page({ test: 'select', in: inSel, text: words })
    await waitFor(() => Boolean(offer()), 5000)
    click(offer())
    await waitFor(() => Boolean(box()), 3000)
    typeIn(box(), text)
    return box()
  }
  const openRow = async (text) => {
    if (!pane(1)?.querySelector('[data-fact="Edited"]')) click(pane(1)?.querySelector('[data-meta="1"]'))
    const row = () => [...(pane(1)?.querySelectorAll('[data-link-row]') ?? [])].find((r) => (r.textContent ?? '').includes(text))
    await waitFor(() => Boolean(row()), 3000)
    click(row())
    return waitFor(() => Boolean(box('old')), 4000)
  }
  const log = {}
  await sleep(2000)

  key('t')
  await sleep(600)
  await send(['The [plan](file:projects/garden/plan.html).', `<<write ${PATH}`, html(), '>>'].join('\n'))
  const link = () => pane(0)?.querySelector(`[data-artifact-link="${PATH}"]`)
  log.linkDrawn = await waitFor(() => Boolean(link()), 15000)
  if (!log.linkDrawn) return { ...log, pass: false }
  click(link())
  await waitFor(() => Boolean(frame()), 5000)
  await sleep(1200)

  /* ---------- Send: into a new thread's composer, unsent ---------- */

  const b1 = await write('#rot', 'crop rotation', 'define this before first use?')
  press('Enter', b1)
  await waitFor(async () => Boolean(await byText('define this before first use?')), 5000)
  const tabsBefore = threadTabs()
  const keyBefore = threadTab()
  const opened = await openRow('define this before first use?')
  log.fieldOffersSend = opened && Boolean(field('old')?.querySelector('[data-cmt-send]'))
  // Nothing to send with: nothing after this has anything to go on.
  if (!log.fieldOffersSend) return { ...log, pass: false }
  click(field('old')?.querySelector('[data-cmt-send]'))
  log.aNewThreadOnTheLeft = await waitFor(() => threadTabs() === tabsBefore + 1 && threadTab() !== keyBefore, 5000)
  log.chipNamesTheArtifact = await waitFor(() => Boolean(pane(0)?.querySelector('[data-quote-chip="artifact"]')), 3000)
  log.chipSaysWhatItIsAbout = (pane(0)?.querySelector('[data-quote-chip="artifact"]')?.textContent ?? '').includes('crop rotation')
  log.composerHoldsTheWords = composer()?.value === 'define this before first use?'
  log.notSentYet = (await byText('define this before first use?'))?.status === 'open'
  const attachedTo = async () => Object.entries((await state()).attachments).filter(([, p]) => p === PATH).map(([id]) => id)
  log.attachedToTheArtifact = (await attachedTo()).length === 1
  const laneOf = async (id) => (await state()).laneOverrides[id]
  log.filedInItsLane = (await laneOf((await attachedTo())[0])) === 'garden'

  // Sent from the composer: the wire reaches the CLI, the block is drawn, and the comment is marked.
  press('Enter', composer())
  // The stand-in answers with what it was sent, drawn as markdown: the path
  // and the selector in their backticks are set as code. The bytes themselves
  // are transcript.mjs's to hold.
  const replied = (sel) =>
    [...(pane(0)?.querySelectorAll('[data-msg-role="claude"]') ?? [])].some(
      (m) =>
        m.innerText.includes(
          `About the HTML file projects/garden/plan.html in this folder ("Bed plan"), at ${sel} — a local file; read and change it with the file tools:`
        ) &&
        [...m.querySelectorAll('code, span')].some((c) => c.textContent === sel) &&
        [...m.querySelectorAll('code, span')].some((c) => c.textContent === 'projects/garden/plan.html')
    )
  log.theWireReachesTheCli = await waitFor(() => replied('#rot'), 10000)
  log.drawnAsABlockNamingIt = Boolean(pane(0)?.querySelector(`[data-quote-artifact="${PATH}"]`))
  const sentOne = await byText('define this before first use?')
  const [thread] = await attachedTo()
  log.markedSentToThatThread = await waitFor(async () => {
    const c = await byText('define this before first use?')
    return c?.status === 'sent' && c.sent?.thread === thread && c.sent.at > 0
  }, 5000)
  log.sentOne = sentOne ?? null

  /* ---------- ⇧↵: at once, to the thread now attached ---------- */

  const tabsNow = threadTabs()
  const b2 = await write('#sup', 'three suppliers', 'which three?')
  press('Enter', b2, { shiftKey: true })
  log.shiftEnterSendsAtOnce = await waitFor(async () => (await byText('which three?'))?.status === 'sent', 10000)
  log.toTheAttachedThread = (await byText('which three?'))?.sent?.thread === thread && threadTabs() === tabsNow
  log.itsWireArrivesToo = await waitFor(() => replied('#sup'), 10000)

  /* ---------- go through ---------- */

  const b3 = await write('#year', 'bed four', 'why four?')
  press('Enter', b3)
  await waitFor(async () => Boolean(await byText('why four?')), 5000)
  const b4 = await write('#year', 'beans', 'which beans?')
  press('Enter', b4)
  await waitFor(async () => Boolean(await byText('which beans?')), 5000)
  // ⌘K offers the pass while the artifact is in front.
  key('k')
  await sleep(500)
  const passRow = () => document.querySelector(`.pal-row[data-pal-kind="review"][data-pal-id="${PATH}"]`)
  log.paletteOffersThePass = await waitFor(() => (passRow()?.textContent ?? '').includes('Go through 2 comments in “Bed plan”'), 3000)
  press('Escape', window)
  await waitFor(() => !document.querySelector('[data-palette-input]'), 2000)
  if (!pane(1)?.querySelector('[data-fact="Comments"]')) click(pane(1)?.querySelector('[data-meta="1"]'))
  await waitFor(() => Boolean(pane(1)?.querySelector('[data-fact-action="Comments"]')), 3000)
  click(pane(1)?.querySelector('[data-fact-action="Comments"]'))
  const titled = () => (pane(0)?.querySelector('[data-tab-on="1"]')?.getAttribute('title') ?? '').includes('Comments · Bed plan · ')
  log.goThroughMakesTheNamedThread = await waitFor(titled, 6000)
  const c3 = await byText('why four?')
  const c4 = await byText('which beans?')
  log.thePromptListsEachById = await waitFor(
    () => (pane(0)?.innerText ?? '').includes(`[${c3?.id}] “why four?”`) && (pane(0)?.innerText ?? '').includes(`[${c4?.id}] “which beans?”`),
    10000
  )
  const pass3 = (await attachedTo()).filter((id) => id !== thread)
  log.passIsAttached = pass3.length === 1
  log.passIsInItsLane = (await laneOf(pass3[0])) === 'garden'
  log.eachMarkedSentToThePass = await waitFor(async () => {
    const [x, y] = [await byText('why four?'), await byText('which beans?')]
    return x?.status === 'sent' && y?.status === 'sent' && x.sent?.thread === pass3[0] && y.sent?.thread === pass3[0]
  }, 5000)

  /* ---------- after: changed since, and resolved ---------- */

  await send(['Revised.', `<<write ${PATH}`, html('<p>A line added after.</p>'), '>>'].join('\n'))
  if (!pane(1)?.querySelector('[data-fact="Edited"]')) click(pane(1)?.querySelector('[data-meta="1"]'))
  const changedRow = () =>
    [...(pane(1)?.querySelectorAll('[data-link-row]') ?? [])].find(
      (r) => (r.textContent ?? '').includes('define this before first use?') && (r.textContent ?? '').includes('changed since you sent this')
    )
  log.rowSaysChangedSince = await waitFor(() => Boolean(changedRow()), 10000)
  await openRow('define this before first use?')
  log.fieldSaysChangedSince = (field('old')?.querySelector('[data-cmt-note]')?.textContent ?? '') === 'changed since you sent this'
  click(field('old')?.querySelector('[data-cmt-resolve]'))
  log.resolvedOutOfTheFile = await waitFor(async () => !(await byText('define this before first use?')), 4000)

  /* ---------- ⌘K: beside the notes', and an orphan ---------- */

  const orphan = {
    version: 1,
    artifact: 'projects/garden/old.html',
    comments: [
      { id: 'abcdef012345', at: Date.now(), text: 'left behind by a move', anchor: { selector: '#rot', tag: 'p', quote: { exact: 'crop rotation', prefix: '', suffix: '' } }, status: 'open', sent: null }
    ]
  }
  const keptOf = (path, view) => JSON.stringify({ v: 1, artifact: path, at: '2027-03-01T08:00:00Z', state: { view } })
  const keptView = async (path) => {
    const n = await window.lanes.note(`.lanes/artifact-state/${path}.json`)
    try {
      return n ? JSON.parse(n.body).state.view : null
    } catch {
      return 'unreadable'
    }
  }
  await send(
    [
      'Kept.',
      '<<write .lanes/comments/projects/garden/old.html.json',
      JSON.stringify(orphan),
      '>>',
      '<<write .lanes/artifact-state/projects/garden/old.html.json',
      keptOf('projects/garden/old.html', 'beds'),
      '>>'
    ].join('\n')
  )
  await sleep(1500)
  key('k')
  await sleep(500)
  click(document.querySelector('[data-pal-seg="comments"]'))
  const row = (id) => document.querySelector(`.pal-row[data-pal-kind="comment"][data-pal-id="${id}"]`)
  log.listedBesideTheNotes = await waitFor(
    () => Boolean(row(`${PATH}#${c3?.id}`)) && Boolean(document.querySelector('.pal-row[data-pal-kind="comment"]:not([data-pal-id*=".html#"])')),
    5000
  )
  // ↵ on one opens its page, at it.
  click(row(`${PATH}#${c3?.id}`))
  log.aRowOpensItsPageAtIt = await waitFor(() => box('old')?.value === 'why four?', 6000)
  press('Escape', box('old'))
  await waitFor(() => !field('old'), 2000)
  key('k')
  await sleep(500)
  click(document.querySelector('[data-pal-seg="comments"]'))
  const orphanRow = () => row('projects/garden/old.html#abcdef012345')
  log.orphanListed = await waitFor(() => (orphanRow()?.textContent ?? '').includes('projects/garden/old.html is gone'), 5000)
  log.orphanOffersTheArtifactInFront = /↵ attaches it .*to “Bed plan”/.test(orphanRow()?.textContent ?? '')
  log.orphanSaysWhatItKeptGoesToo = (orphanRow()?.textContent ?? '').includes('↵ attaches it and what its page kept to “Bed plan”')
  click(orphanRow())
  log.attachedToTheArtifactInFront = await waitFor(async () => Boolean(await byText('left behind by a move')), 5000)
  log.andTheOrphanIsNoMore = (await window.lanes.searchComments('left behind')).every((h) => h.path !== 'projects/garden/old.html')
  log.whatItKeptWentWithIt = (await keptView(PATH)) === 'beds' && (await keptView('projects/garden/old.html')) === null
  if (!pane(1)?.querySelector('[data-fact="Edited"]')) click(pane(1)?.querySelector('[data-meta="1"]'))
  log.theDetailsSayState = await waitFor(() => Boolean(pane(1)?.querySelector('[data-fact="State"]')), 3000)

  // A second, whose page kept something too: the artifact in front keeps its own now.
  await waitFor(() => composer()?.placeholder === 'Reply', 10000)
  await sleep(600)
  await send(
    [
      'Kept.',
      '<<write .lanes/comments/projects/garden/older.html.json',
      JSON.stringify({ ...orphan, artifact: 'projects/garden/older.html', comments: [{ ...orphan.comments[0], id: 'abcdef012346', text: 'left behind again' }] }),
      '>>',
      '<<write .lanes/artifact-state/projects/garden/older.html.json',
      keptOf('projects/garden/older.html', 'rows'),
      '>>'
    ].join('\n')
  )
  await sleep(1500)
  key('k')
  await sleep(500)
  click(document.querySelector('[data-pal-seg="comments"]'))
  const olderRow = () => row('projects/garden/older.html#abcdef012346')
  log.anOrphanBesideAnArtifactThatKeepsItsOwnSaysSo = await waitFor(
    () => (olderRow()?.textContent ?? '').includes('↵ attaches it to “Bed plan”, whose page keeps its own state'),
    5000
  )
  click(olderRow())
  log.itsCommentIsAttached = await waitFor(async () => Boolean(await byText('left behind again')), 5000)
  log.andBothStatesStayWhereTheyAre = (await keptView(PATH)) === 'beds' && (await keptView('projects/garden/older.html')) === 'rows'

  log.pass = Object.entries(log).every(([k, v]) => k === 'sentOne' || v === true)
  return log
})()
