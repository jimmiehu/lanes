// A COMMENT ON AN ARTIFACT — on words selected, or on an element picked — is
// written in Lanes' own field and kept by main, and found again when the page
// changes around it.
//
//  - Words selected on the page are offered COMMENT; the field opens under
//    them, saying what it is about; ↵ writes it, and main's sidecar holds it:
//    the words, up to 32 characters either side, a selector unique on the page
//    and the element's tag. The agent pins it, and the head counts it.
//  - Comment mode — *comment* in the bar — outlines and picks an element with
//    a click the page never hears; its comment keeps the element's selector
//    (by a `data-*` attribute only it has), its tag and the start of its text.
//  - ⌥⌘M with the caret in the page: on words selected, the field; with
//    none, comment mode; and esc in the page leaves comment mode.
//  - A comment's row in the details list opens it again: its words edited and
//    ↵ saves them; ✓ resolves it, out of the file.
//  - The field keeps the note's rules: esc with words in it asks, the focus on
//    *Keep writing*; esc again keeps writing, the focus back in the words; and
//    a discard is a click on Discard, or ⌘⌫ — nothing written either way.
//  - The page rewritten so the words are somewhere else keeps the comment by
//    its words (found where they are now, the words around them choosing
//    between two places they appear); the element gone leaves its comment
//    loose, and the details list says LOOSE.
//  - A comments file that does not read is said so under the head, and no
//    comment is offered on that page.
//
// The page is the check's own: asked by a message, its script selects words
// or clicks an element the way a person's hand would, so the agent hears
// exactly what it hears from one. What the agent pinned it says itself.
//
// Wants the `artifact` stand-in CLI (see checks/README.md), the sample vault
// and a fresh state. Red before: there was nothing to comment with.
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
  const send = async (text) => {
    const c = pane(0)?.querySelector('textarea')
    if (!c) return false
    Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(c, text)
    c.dispatchEvent(new Event('input', { bubbles: true }))
    await sleep(200)
    press('Enter', c)
    return true
  }
  const typeIn = (el, text) => {
    Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(el, text)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const frame = () => pane(1)?.querySelector('iframe[data-artifact-frame]') ?? null
  const field = (kind = 'new') => pane(1)?.querySelector(`[data-artifact-field="${kind}"]`) ?? null
  const box = () => field()?.querySelector('textarea') ?? null
  /** What the agent and the page say from inside the frame. */
  const heard = []
  window.addEventListener('message', (e) => {
    const f = frame()
    if (f && e.source === f.contentWindow && e.data && typeof e.data === 'object') heard.push(e.data)
  })
  const last = (pred) => [...heard].reverse().find(pred)
  const page = (msg) => frame()?.contentWindow?.postMessage(msg, '*')
  const PATH = 'comments/plan.html'
  const comments = async () => {
    const r = await window.lanes.artifactComments(PATH)
    return r?.ok ? r.comments : null
  }
  const TEST = `<script>
let clicks = 0
document.addEventListener('click', () => { clicks += 1 })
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
  if (d.test === 'click') {
    const el = document.querySelector(d.on)
    for (const k of ['mousemove', 'pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) el.dispatchEvent(new MouseEvent(k, { bubbles: true, cancelable: true, view: window }))
  }
  if (d.test === 'clicks') parent.postMessage({ test: 'clicks', n: clicks }, '*')
  if (d.test === 'unselect') getSelection().removeAllRanges()
  if (d.test === 'key') document.dispatchEvent(new KeyboardEvent('keydown', { key: d.key, code: d.code, metaKey: !!d.meta, altKey: !!d.alt, bubbles: true, cancelable: true }))
})
</script>`
  const html = (body) =>
    `<!doctype html><html><head><meta charset="utf-8"><title>Bed plan</title></head><body><section id="beds"><h2>Beds</h2>${body}</section>${TEST}</body></html>`
  const V1 = html(
    '<p>The plan rests on crop rotation as its frame.</p>' +
      '<p data-role="supply">Seed comes from three suppliers, weighted by plot size.</p>' +
      '<p>Later, crop rotation again, in the second year.</p>'
  )
  const log = {}
  await sleep(2000)

  key('t')
  await sleep(600)
  await send(['The [plan](file:comments/plan.html).', `<<write ${PATH}`, V1, '>>'].join('\n'))
  const link = () => pane(0)?.querySelector(`[data-artifact-link="${PATH}"]`)
  log.linkDrawn = await waitFor(() => Boolean(link()), 15000)
  if (!log.linkDrawn) return { ...log, pass: false }
  click(link())
  log.opened = await waitFor(() => Boolean(last((m) => m.lanes === 1 && m.type === 'hello')))

  /* ---------- words selected ---------- */

  page({ test: 'select', in: '#beds p', text: 'crop rotation' })
  const offer = () => pane(1)?.querySelector('[data-comment-offer]')
  log.selectionOffersComment = await waitFor(() => Boolean(offer()), 5000)
  click(offer())
  log.fieldOpensUnderIt = await waitFor(() => Boolean(box()), 3000)
  log.fieldSaysWhatItIsAbout = (field()?.textContent ?? '').includes('crop rotation')
  // No field, nothing to write in: the rest has nothing to go on.
  if (!log.fieldOpensUnderIt) return { ...log, pass: false }
  log.fieldHasTheCaret = document.activeElement === box()
  typeIn(box(), 'define this before first use?')
  press('Enter', box())
  log.written = await waitFor(async () => (await comments())?.length === 1, 5000)
  const [first] = (await comments()) ?? []
  log.first = first
  log.keepsTheWords = first?.anchor.quote.exact === 'crop rotation' && first.text === 'define this before first use?'
  log.keepsWhatIsAround = first?.anchor.quote.prefix.endsWith('rests on ') && first.anchor.quote.suffix.startsWith(' as its frame')
  log.keepsAUniqueSelector = Boolean(first?.anchor.selector) && first.anchor.tag === 'p'
  log.fieldGoes = await waitFor(() => !field(), 3000)
  log.pinned = await waitFor(() => Boolean(last((m) => m.type === 'anchored' && m.pins === 1 && m.states[0]?.state === 'held')), 5000)
  log.headCountsIt = await waitFor(() => (pane(1)?.querySelector('[data-meta="1"]')?.textContent ?? '').includes('1 comment'), 3000)

  /* ---------- an element picked ---------- */

  click(pane(1)?.querySelector('[data-artifact-action="comment"]'))
  log.commentModeOn = await waitFor(() => pane(1)?.querySelector('[data-artifact-action="comment"]')?.dataset.on === '1', 3000)
  page({ test: 'click', on: '[data-role="supply"]' })
  log.pickOpensTheField = await waitFor(() => Boolean(box()), 5000)
  log.pickSaysWhatItIsAbout = (field()?.textContent ?? '').includes('Seed comes from three suppliers')
  page({ test: 'clicks' })
  await waitFor(() => Boolean(last((m) => m.test === 'clicks')), 3000)
  log.thePageNeverHeardTheClick = last((m) => m.test === 'clicks')?.n === 0
  log.commentModeOffAfter = pane(1)?.querySelector('[data-artifact-action="comment"]')?.dataset.on === '0'
  typeIn(box(), 'which three? name them')
  press('Enter', box())
  log.pickWritten = await waitFor(async () => (await comments())?.length === 2, 5000)
  const second = (await comments())?.[1]
  log.second = second
  log.pickKeepsItsElement = second?.anchor.selector === 'p[data-role="supply"]' && second.anchor.tag === 'p'
  log.pickKeepsItsText = (second?.anchor.quote.exact ?? '').startsWith('Seed comes from three suppliers')

  /* ---------- ⌥⌘M, with the caret in the page ---------- */

  const cmdM = () => page({ test: 'key', key: 'µ', code: 'KeyM', meta: true, alt: true })
  page({ test: 'select', in: '#beds p', text: 'its frame' })
  await waitFor(() => Boolean(offer()), 5000)
  cmdM()
  log.optCmdMOnWordsOpensTheField = await waitFor(() => Boolean(box()) && (field()?.textContent ?? '').includes('its frame'), 3000)
  press('Escape', box())
  log.escWithNothingWrittenJustCloses = await waitFor(() => !field(), 2000)
  page({ test: 'unselect' })
  await waitFor(() => !offer(), 3000)
  cmdM()
  log.optCmdMWithNothingSelectedIsCommentMode = await waitFor(
    () => pane(1)?.querySelector('[data-artifact-action="comment"]')?.dataset.on === '1',
    3000
  )
  page({ test: 'key', key: 'Escape', code: 'Escape' })
  log.escInThePageLeavesIt = await waitFor(() => pane(1)?.querySelector('[data-artifact-action="comment"]')?.dataset.on === '0', 3000)

  /* ---------- esc, and what discarding takes ---------- */

  const open = async () => {
    page({ test: 'unselect' })
    await waitFor(() => !offer(), 3000)
    page({ test: 'select', in: '[data-role="supply"]', text: 'plot size' })
    await waitFor(() => Boolean(offer()), 5000)
    click(offer())
    await waitFor(() => Boolean(box()), 3000)
    typeIn(box(), 'a draft')
    await sleep(100)
  }
  const ask = () => pane(1)?.querySelector('[data-cmt-ask]')
  await open()
  press('Escape', box())
  log.escAsks = await waitFor(() => Boolean(ask()), 2000)
  log.keepHasTheFocus = document.activeElement?.hasAttribute('data-cmt-keep') === true
  press('Escape', document.activeElement)
  log.escAgainKeepsWriting = await waitFor(() => !ask() && box()?.value === 'a draft' && document.activeElement === box(), 2000)
  press('Escape', box())
  await waitFor(() => Boolean(ask()), 2000)
  click(pane(1)?.querySelector('[data-cmt-discard]'))
  log.discardIsAClick = await waitFor(() => !field(), 2000)
  await open()
  press('Escape', box())
  await waitFor(() => Boolean(ask()), 2000)
  press('Backspace', document.activeElement, { metaKey: true })
  log.orCmdBackspace = await waitFor(() => !field(), 2000)
  log.discardingWroteNothing = (await comments())?.length === 2

  /* ---------- opened again from the details, edited, resolved ---------- */

  click(pane(1)?.querySelector('[data-meta="1"]'))
  const row = () =>
    [...(pane(1)?.querySelectorAll('[data-link-row]') ?? [])].find((r) => (r.textContent ?? '').includes('define this before first use?'))
  await waitFor(() => Boolean(row()), 3000)
  click(row())
  const oldBox = () => pane(1)?.querySelector('[data-artifact-field="old"] textarea') ?? null
  log.aRowOpensItsComment = await waitFor(() => oldBox()?.value === 'define this before first use?', 4000)
  if (oldBox()) {
    typeIn(oldBox(), 'define it before first use')
    press('Enter', oldBox())
  }
  log.editedInPlace = await waitFor(async () => (await comments())?.[0]?.text === 'define it before first use', 4000)
  click(row() ?? [...(pane(1)?.querySelectorAll('[data-link-row]') ?? [])].find((r) => (r.textContent ?? '').includes('define it before')))
  await waitFor(() => Boolean(oldBox()), 4000)
  click(pane(1)?.querySelector('[data-artifact-field="old"] [data-cmt-resolve]'))
  log.resolvedOutOfTheFile = await waitFor(async () => (await comments())?.length === 1 && (await comments())?.[0]?.id === second?.id, 4000)
  click(pane(1)?.querySelector('[data-meta="1"]'))
  // And the one resolved is written again, for what follows: the selection
  // before let go of first, so the offer is this one's.
  page({ test: 'unselect' })
  await waitFor(() => !offer(), 3000)
  page({ test: 'select', in: '#beds p', text: 'crop rotation' })
  await waitFor(() => Boolean(offer()), 5000)
  click(offer())
  await waitFor(() => Boolean(box()), 3000)
  if (box()) {
    typeIn(box(), 'define this before first use?')
    press('Enter', box())
  }
  await waitFor(async () => (await comments())?.length === 2, 5000)
  const again = (await comments())?.find((c) => c.text === 'define this before first use?')
  log.again = again ?? null

  /* ---------- the page changes around them ---------- */

  const anchored = () => last((m) => m.type === 'anchored')
  const stateOf = (id) => anchored()?.states.find((s) => s.id === id)?.state
  heard.length = 0
  await send(
    [
      'Revised.',
      `<<write ${PATH}`,
      html(
        '<p>An opening line, new this year.</p>' +
          '<p data-role="supply">Seed comes from three suppliers, weighted by plot size.</p>' +
          '<p>The plan, revised, still rests on crop rotation as its frame.</p>' +
          '<p>Later, crop rotation again, in the second year.</p>'
      ),
      '>>'
    ].join('\n')
  )
  log.movedWordsKeepTheirComment = await waitFor(() => stateOf(again?.id) === 'moved' && stateOf(second?.id) === 'held', 10000)
  log.stillPinned = anchored()?.pins === 2
  log.anchoredAfterRevise = anchored() ?? null
  heard.length = 0
  await send(
    ['Cut.', `<<write ${PATH}`, html('<p>The plan, revised, still rests on crop rotation as its frame.</p>'), '>>'].join('\n')
  )
  log.goneElementLeavesItLoose = await waitFor(() => stateOf(second?.id) === 'loose' && stateOf(again?.id) !== 'loose', 10000)
  log.onePinLeft = anchored()?.pins === 1
  click(pane(1)?.querySelector('[data-meta="1"]'))
  await waitFor(() => Boolean(pane(1)?.querySelector('[data-fact="Comments"]')), 3000)
  log.detailsSayOneLoose = (pane(1)?.querySelector('[data-fact="Comments"]')?.textContent ?? '').includes('2 · 1 loose')
  log.detailsListMarksIt = (pane(1)?.innerText ?? '').includes('LOOSE')

  /* ---------- a comments file that does not read ---------- */

  await send(
    [
      'Another.',
      '<<write comments/broken.html',
      html('<p>A page whose comments file is broken.</p>'),
      '>>',
      '<<write .lanes/comments/comments/broken.html.json',
      '{ "version": 1, "comments": [ not json',
      '>>'
    ].join('\n')
  )
  const brokenRow = () => pane(0)?.querySelector('[data-tool-open="comments/broken.html"]')
  await waitFor(() => Boolean(brokenRow()), 10000)
  click(brokenRow())
  log.unreadableIsSaid = await waitFor(
    () => (pane(1)?.querySelector('[data-artifact-comments="unreadable"]')?.textContent ?? '').includes('could not be read'),
    6000
  )
  log.andNoCommentIsOffered = !pane(1)?.querySelector('[data-artifact-action="comment"]')
  log.andMainSaysSo = (await window.lanes.artifactComments('comments/broken.html'))?.ok === false

  log.pass = Object.entries(log).every(([k, v]) => ['first', 'second', 'again', 'anchoredAfterRevise'].includes(k) || v === true)
  return log
})()
