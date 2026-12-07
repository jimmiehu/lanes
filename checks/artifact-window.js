// ⌥3: AN ARTIFACT AND THE WHOLE WINDOW — AND THE WINDOW'S KEYS WITH THE
// CARET IN A PAGE.
//
//  - A click on a page puts the window's focus on the pane the page is in:
//    ⌘W after it closes the page's tab, not the thread's in the pane beside.
//  - ⌥3 with a page in front on the right gives its pane the whole window:
//    the rail, the thread pane and the status line go, and the page's head
//    folds away; the tab row stays, every tab with its ✕, ↻ and ⤡ at its end,
//    ⤡ saying it gives the window back. The page runs from edge to edge, not
//    loaded again, and nothing floats over it.
//  - ⌥3 typed with the caret in the page — a real key, typed there — gives
//    the window back as it was: the rail, the thread pane and the page's own
//    head, the page not loaded again. ⌥1 there gives the window back too, and
//    does not hide the rail underneath. ⤡ on the tab row does the same.
//  - ⌘K typed in the page opens the palette; a page that takes ⌘K for itself
//    keeps it; a page saying ⌘K with no caret in it, unseen, is not heard.
//  - The whole window stays the pane's while you move about in it: another
//    tab clicked, ⌃⇥ typed in the page, a tab closed with its ✕. The pane's
//    last tab closed, the window comes back.
//  - ⌥5 is the graph now, and ⌥3 never opens it. With the graph in front, ⌥3
//    brings the nearest page forward and gives it the window; ⌃⇥ typed in the
//    page goes to the next tab — the graph — and the window stays the pane's
//    until ⌥3 gives it back.
//  - ⌘R with a page in front loads the page again, not the window.
//  - The last four pages shown are kept standing behind their tabs: back on
//    one — from another page, from the graph — it is there at once, where it
//    was scrolled to, not loaded again. One out of sight follows its file, and
//    its tab its title; a fifth lets the one shown longest ago go, which loads
//    again when it comes back; a page whose tab closes goes with it.
//
// Real presses and keys are made by main, through the debugger, at the
// check's word (`lanes-check:press`, `lanes-check:key`); ⌘W and ⌘R are the
// menu's own items (`menu+w`, `menu+r`), which a key sent that way never
// reaches. Wants the `artifact` stand-in CLI, the sample vault and a fresh
// state. Red before: ⌥3 opened the graph, ⌘W after a click on the page closed
// the thread's tab, no key typed in a page reached the window, and a page
// came back loaded again each time. Red before the tab row was kept: ⌥3 took
// the tab row away with the head, and another tab in front, by a click or by
// ⌃⇥, gave the window back.
;(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const pane = (i) => document.querySelector(`[data-pane="${i}"]`)
  const key = (k, extra = {}) =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key: k, metaKey: true, bubbles: true, cancelable: true, ...extra }))
  const press = (k, on = window) => on?.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
  /** ⌥ and a digit, typed in the window, as a Mac types it: the key a character, the code the digit. */
  const alt = (d) =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key: { 1: '¡', 3: '£', 5: '∞' }[d], code: `Digit${d}`, altKey: true, bubbles: true, cancelable: true }))
  const click = (el) => el?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  const waitFor = async (test, ms = 10000) => {
    for (let t = 0; t < ms && !(await test()); t += 50) await sleep(50)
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
  const shown = () => pane(1)?.querySelector('[data-artifact]')?.getAttribute('data-artifact') ?? null
  const row = (i = 1) => pane(i)?.querySelector('[data-tabrow="1"]') ?? null
  const button = (mark) => row()?.querySelector(`[data-artifact-action="${mark}"]`) ?? null
  const headShown = () => Boolean(pane(1)?.querySelector('[data-head="1"]'))
  const railShown = () => (document.querySelector('[data-rail-shell]')?.getBoundingClientRect().width ?? 0) > 0
  const statusShown = () => Boolean(document.querySelector('[data-statusbar="1"]'))
  const tabsIn = (i) => [...(pane(i)?.querySelectorAll('[data-tab="1"]') ?? [])]
  const palette = () => document.querySelector('[data-palette-input]')
  const state = async () => (await window.lanes.bootstrap()).state
  /** The right pane with the whole window: none of the rest of the window's, its tab row kept. */
  const whole = () => !pane(0) && !railShown() && !statusShown() && Boolean(row())
  /** And a page in front in it: its head folded, the page edge to edge. */
  const staged = () => whole() && !headShown() && (frame()?.getBoundingClientRect().width ?? 0) >= window.innerWidth - 40
  /** The window as it was: the thread pane beside, the rail and the status line, the page with its head. */
  const back = () => Boolean(pane(0)) && railShown() && statusShown() && Boolean(row()) && headShown()
  /** A real press on the page, a little in from its top left — on the page, clear of its words. */
  const pressPage = async () => {
    const r = frame()?.getBoundingClientRect()
    if (!r) return false
    console.log(`lanes-check:press ${Math.round(r.left + r.width / 2)} ${Math.round(r.top + r.height - 40)}`)
    return waitFor(() => document.activeElement === frame(), 3000)
  }
  const typed = async (k) => {
    console.log(`lanes-check:key ${k}`)
    await sleep(300)
  }

  /**
   * Every load of every page the pane holds, in front or kept out of sight, by
   * its path: the frame that said hello, found among the pane's frames.
   */
  const loads = {}
  window.addEventListener('message', (e) => {
    if (e.data?.lanes !== 1 || e.data.type !== 'hello') return
    const f = [...(pane(1)?.querySelectorAll('iframe') ?? [])].find((x) => x.contentWindow === e.source)
    const host = f?.closest('[data-artifact-kept], [data-artifact]')
    const path = host?.getAttribute('data-artifact-kept') ?? host?.getAttribute('data-artifact')
    if (path) loads[path] = (loads[path] ?? 0) + 1
  })
  const loadsOf = (path) => loads[path] ?? 0
  const kept = () => [...(pane(1)?.querySelectorAll('[data-artifact-kept]') ?? [])].map((el) => el.getAttribute('data-artifact-kept'))
  const tabOf = (title) => tabsIn(1).find((t) => (t.getAttribute('title') ?? '').includes(`Artifact — ${title}`))
  /** Each load of a page names itself with a mark of its own (see artifact-full.js). */
  const marks = []
  const heard = []
  window.addEventListener('message', (e) => {
    const f = frame()
    if (!f || e.source !== f.contentWindow) return
    if (e.data?.tested) heard.push(e.data.tested)
    if (e.data?.lanes !== 1 || (e.data.type !== 'hello' && e.data.type !== 'title')) return
    const m = /· (\w+)$/.exec(e.data.title ?? '')
    if (m && !marks.includes(m[1])) marks.push(m[1])
  })
  const page = (title, ownK) =>
    [
      `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>`,
      `<script>`,
      `addEventListener('load', () => { document.title = ${JSON.stringify(title)} + ' · ' + Math.random().toString(36).slice(2, 10) });`,
      `addEventListener('message', (e) => { if (e.source === parent && e.data && e.data.test === 'forge') parent.postMessage({ lanes: 1, type: 'key', key: 'mod+k' }, '*') });`,
      `addEventListener('message', (e) => { if (e.source !== parent || !e.data || !e.data.scroll) return; if (e.data.scroll === 'down') scrollTo(0, 600); parent.postMessage({ tested: 'at', y: scrollY }, '*') });`,
      ownK
        ? `addEventListener('keydown', (e) => { if (e.metaKey && e.code === 'KeyK') { e.preventDefault(); parent.postMessage({ tested: 'own-k' }, '*') } });`
        : '',
      `</script>`,
      `</head><body style="min-height:100vh;margin:0;padding:24px"><h1>${title}</h1><p>A page Claude wrote.</p><div style="height:2400px"></div></body></html>`
    ].join('')

  /** Where the page in front stands, asked of it — after taking it down first, with `down`. */
  let at = null
  window.addEventListener('message', (e) => {
    if (e.source === frame()?.contentWindow && e.data?.tested === 'at') at = e.data.y
  })
  const whereIs = async (scroll = 'where') => {
    at = null
    frame()?.contentWindow?.postMessage({ scroll }, '*')
    await waitFor(() => at !== null, 2000)
    return at
  }

  const log = {}
  await sleep(2000)

  key('t')
  await sleep(600)
  await send(
    [
      'Two pages: [the board](file:stage/board.html) and [the list](file:stage/list.html),',
      'and three more: [c](file:stage/c.html), [d](file:stage/d.html), [e](file:stage/e.html).',
      '<<write stage/board.html',
      page('The board', false),
      '>>',
      '<<write stage/list.html',
      page('The list', true),
      '>>',
      ...['c', 'd', 'e'].flatMap((x) => [`<<write stage/${x}.html`, page(`Page ${x}`, false), '>>'])
    ].join('\n')
  )
  const link = (p) => pane(0)?.querySelector(`[data-artifact-link="${p}"]`)
  log.linksDrawn = await waitFor(() => Boolean(link('stage/board.html')) && Boolean(link('stage/list.html')))
  if (!log.linksDrawn) return { ...log, pass: false }
  const threadTabs = tabsIn(0).length

  /* ---------- a click on the page is a click in its pane ---------- */

  click(link('stage/board.html'))
  log.opened = await waitFor(() => shown() === 'stage/board.html' && marks.length > 0, 10000)
  // Back in the thread pane, the caret in its composer — then a press on the page.
  click(pane(0))
  composer()?.focus()
  await sleep(300)
  log['a press on the page puts the caret in it'] = await pressPage()
  await typed('menu+w')
  log['⌘W then closes the page’s tab'] = await waitFor(() => !shown(), 3000)
  log['and not the thread’s'] = tabsIn(0).length === threadTabs

  /* ---------- ⌥3: the whole window, and back ---------- */

  // The list and the board on the right, the board in front.
  click(link('stage/list.html'))
  await waitFor(() => shown() === 'stage/list.html', 8000)
  click(link('stage/board.html'))
  await waitFor(() => shown() === 'stage/board.html' && headShown(), 8000)
  composer()?.focus()
  await sleep(800)
  log['to begin: the window as it was'] = back()
  let n = marks.length
  alt(3)
  log['⌥3: the page has the whole window'] = await waitFor(staged, 3000)
  log['⌥3: the tab row kept, every tab with its ✕'] = tabsIn(1).length === 2 && tabsIn(1).every((t) => Boolean(t.querySelector('[data-x="1"]')))
  log['⌥3: ↻ and ⤡ at the end of the row'] = Boolean(button('reload')) && button('whole')?.getAttribute('data-on') === '1'
  log['⌥3: ⤡ says it gives the window back'] = (button('whole')?.getAttribute('title') ?? '').includes('window back')
  log['⌥3: nothing floats over the page'] = !pane(1)?.querySelector('[data-artifact-float]') && !pane(1)?.querySelector('[data-compact="1"]')
  log['⌥3: nothing of the window’s own was changed'] = (await state()).hideLeft !== true && !((await state()).fullArtifacts ?? []).includes('stage/board.html')
  await sleep(800)
  log['⌥3: the page was not loaded again'] = marks.length === n

  log['in the page, the caret'] = await pressPage()
  await typed('alt+3')
  log['⌥3 typed in the page: the window back as it was'] = await waitFor(back, 3000)
  await sleep(600)
  log['and the page not loaded again'] = marks.length === n
  log['⌥3 opened no graph'] = !tabsIn(1).some((t) => t.querySelector('[data-tab-kind="graph"]'))

  alt(3)
  await waitFor(staged, 3000)
  await pressPage()
  await typed('alt+1')
  log['⌥1 typed in the page: the window back'] = await waitFor(back, 3000)
  log['and the rail not hidden underneath'] = (await state()).hideLeft !== true

  alt(3)
  await waitFor(staged, 3000)
  click(button('whole'))
  log['⤡ on the tab row: the window back'] = await waitFor(back, 3000)

  /* ---------- the window's keys, typed in the page ---------- */

  alt(3)
  await waitFor(staged, 3000)
  await pressPage()
  await typed('meta+k')
  log['⌘K typed in the page opens the palette'] = await waitFor(() => Boolean(palette()), 3000)
  press('Escape', palette() ?? window)
  await waitFor(() => !palette(), 3000)
  log['the page still has the window under it'] = staged()

  // A page that says ⌘K itself, the caret elsewhere: not heard.
  document.activeElement?.blur()
  document.querySelector('[data-search-pill], input')?.focus?.()
  await sleep(200)
  frame()?.contentWindow?.postMessage({ test: 'forge' }, '*')
  await sleep(800)
  log['a page saying ⌘K with no caret in it is not heard'] = !palette()

  /* ---------- the whole window kept, moving about the pane ---------- */

  click(tabOf('The list'))
  log['another tab clicked: it in front, the window still the pane’s'] = await waitFor(() => shown() === 'stage/list.html' && staged(), 3000)
  await pressPage()
  await typed('ctrl+tab')
  log['⌃⇥ typed in the page: the next tab in front, the window still the pane’s'] = await waitFor(() => shown() === 'stage/board.html' && staged(), 3000)
  click(tabOf('The board')?.querySelector('[data-x="1"]'))
  log['✕ on a tab: it closes, the next in front, the window still the pane’s'] = await waitFor(
    () => !tabOf('The board') && shown() === 'stage/list.html' && staged(),
    3000
  )
  click(tabOf('The list')?.querySelector('[data-x="1"]'))
  log['✕ on the pane’s last tab: the window comes back'] = await waitFor(() => !shown() && Boolean(pane(0)) && railShown() && statusShown(), 3000)

  /* ---------- a page with a ⌘K of its own keeps it ---------- */

  // Its own script up first — the page loaded, not merely its tab — and the
  // caret in it.
  n = marks.length
  click(link('stage/list.html'))
  await waitFor(() => shown() === 'stage/list.html' && headShown() && marks.length > n, 8000)
  log['in the list, the caret'] = await pressPage()
  await typed('meta+k')
  log['a page that takes ⌘K for itself has it'] = await waitFor(() => heard.includes('own-k'), 3000)
  await sleep(500)
  log['and the palette stays shut'] = !palette()

  /* ---------- ⌥5 the graph; ⌥3 brings the nearest page ---------- */

  composer()?.focus()
  alt(5)
  log['⌥5 opens the graph'] = await waitFor(() => tabsIn(1).some((t) => t.querySelector('[data-tab-kind="graph"]') && t.getAttribute('data-tab-on') === '1'), 4000)
  log['the graph chip says ⌥5'] = (document.querySelector('[data-graph-button]')?.getAttribute('title') ?? '').includes('⌥5')
  alt(3)
  log['⌥3 with the graph in front: the page comes forward with the window'] = (await waitFor(() => shown() === 'stage/list.html', 4000)) && (await waitFor(staged, 3000))
  await pressPage()
  await typed('ctrl+tab')
  log['⌃⇥ typed in the page: the next tab — the graph — in front'] = await waitFor(() => !shown(), 3000)
  log['and the window still the pane’s'] = whole()
  alt(3)
  log['⌥3 then: the window back'] = await waitFor(() => Boolean(pane(0)) && railShown() && statusShown(), 3000)

  /* ---------- ⌘R: the page, not the window ---------- */

  click(link('stage/list.html'))
  await waitFor(() => shown() === 'stage/list.html' && headShown(), 8000)
  await sleep(400)
  window.__stillThisWindow = true
  n = marks.length
  await typed('menu+r')
  log['⌘R loads the page in front again'] = await waitFor(() => marks.length > n, 4000)
  log['and not the window'] = window.__stillThisWindow === true

  /* ---------- the pages kept standing behind their tabs ---------- */

  // The list in front; the board opened beside it, and back and forth.
  await waitFor(() => headShown(), 3000)
  click(link('stage/board.html'))
  await waitFor(() => shown() === 'stage/board.html' && loadsOf('stage/board.html') > 0, 8000)
  await sleep(600)
  const L = loadsOf('stage/list.html')
  const B = loadsOf('stage/board.html')
  const boardDown = await whereIs('down')
  click(tabOf('The list'))
  log['kept: back on the list, it is there at once'] = await waitFor(() => shown() === 'stage/list.html' && headShown(), 3000)
  click(tabOf('The board'))
  await waitFor(() => shown() === 'stage/board.html', 3000)
  const boardBack = await whereIs()
  log['kept: and where it was scrolled to'] = boardDown === 600 && boardBack === 600
  if (!log['kept: and where it was scrolled to']) log['scrolled, back at'] = [boardDown, boardBack]
  click(tabsIn(1).find((t) => t.querySelector('[data-tab-kind="graph"]')))
  await waitFor(() => !shown(), 3000)
  click(tabOf('The list'))
  await waitFor(() => shown() === 'stage/list.html', 3000)
  await sleep(800)
  log['kept: coming back to a page — from a page, from the graph — loads it not again'] =
    loadsOf('stage/list.html') === L && loadsOf('stage/board.html') === B
  log['kept: the page out of sight is out of sight, and only the one in front is the artifact'] =
    kept().length === 2 && pane(1)?.querySelectorAll('[data-artifact]').length === 1 &&
    pane(1)?.querySelectorAll('iframe[data-artifact-frame]').length === 1 &&
    [...pane(1).querySelectorAll('[data-artifact-kept]')].filter((el) => getComputedStyle(el).visibility !== 'hidden' && el.getBoundingClientRect().width > 0).length === 1

  // The board written again while the list is in front: its page, out of
  // sight, follows the file, as one in front would; back on it, it is there.
  await send(['The board again.', '<<write stage/board.html', page('The board, again', false), '>>'].join('\n'))
  log['kept: a page out of sight follows its file'] = await waitFor(() => loadsOf('stage/board.html') > B, 6000)
  log['kept: and its tab says what it says now'] = await waitFor(() => Boolean(tabOf('The board, again')), 3000)
  const B2 = loadsOf('stage/board.html')
  click(tabOf('The board, again'))
  await waitFor(() => shown() === 'stage/board.html', 3000)
  await sleep(800)
  log['kept: back on it, the new page at once, loaded not again'] = loadsOf('stage/board.html') === B2

  // Three more pages: four kept at most, the one shown longest ago let go.
  for (const x of ['c', 'd', 'e']) {
    click(link(`stage/${x}.html`))
    await waitFor(() => shown() === `stage/${x}.html`, 6000)
  }
  log['kept: four at most'] = kept().length === 4
  log['kept: the one shown longest ago let go'] = !kept().includes('stage/list.html') && kept().includes('stage/board.html')
  const L2 = loadsOf('stage/list.html')
  click(tabOf('The list'))
  log['kept: and coming back to it loads it again'] = await waitFor(() => loadsOf('stage/list.html') > L2, 6000)
  // A tab closed: its page goes with it.
  click(tabOf('Page c')?.querySelector('[data-x="1"]'))
  log['kept: a page whose tab closes goes with it'] = await waitFor(() => !kept().includes('stage/c.html'), 3000)

  log.pass = Object.entries(log).every(([k, v]) => k === 'scrolled, back at' || v === true)
  return log
})()
