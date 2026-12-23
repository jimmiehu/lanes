// PAGES: STARRED, A KEY AWAY — AND THE TOP OF THE PANE KEPT CLEAR.
//
//  - A note scrolled past its head has the compact bar over its top. A page
//    brought in front of it after has its tab row and its own head, the bar
//    not left behind over them (it was: the bar stayed latched, over the
//    page's top, where the tab row is, and the pane seemed to have none).
//  - ☆ in a page's head stars it: a row under PAGES in the rail's Starred,
//    saying ⌥⌘1. *Star this page* on another page's tab: the next, ⌥⌘2.
//  - The Pages bar, from the top bar's chip: the pages starred, in the order
//    starred, with their keys; the pages changed lately that are not, each
//    with a ☆ that stars it (and ★ again unstars it); a click on one brings
//    that page in front. (checks/pages-bar.js holds the rest of the bar.)
//  - ⌥⌘2 in the window, ⌥⌘1 typed with the caret in a page (a real key): the
//    page starred so, in front on the right.
//  - ⌘O typed in a page: the palette on the pages, the starred first, in their
//    order, each saying its key.
//  - With the whole window given to the pane (⌥3): ⌥⌘2 brings the page
//    forward and the window stays the pane's, the tab row with it; a page
//    picked in Pages opens in a tab of its own, the window still the pane's;
//    a thread opened from the palette gives the window back, to show it.
//  - The stars are kept, in their order, with the note's and thread's.
//
// Real presses and keys are made by main, through the debugger, at the
// check's word (`lanes-check:press`, `lanes-check:key`). Wants the `artifact`
// stand-in CLI, the sample vault and a fresh state. Red before: the bar
// stayed over the page; a page had no ☆ on its tab, no row in the rail, no
// key; there was no Pages; ⌘O did nothing; and a tab clicked with the whole
// window gave it back.
;(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const pane = (i) => document.querySelector(`[data-pane="${i}"]`)
  const key = (k, extra = {}) =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key: k, metaKey: true, bubbles: true, cancelable: true, ...extra }))
  const press = (k, on = window) => on?.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
  /** ⌥ and a digit, as a Mac types it: the key a character, the code the digit. ⌘ with it, `meta`. */
  const alt = (d, meta = false) =>
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: { 1: '¡', 2: '™', 3: '£' }[d], code: `Digit${d}`, altKey: true, metaKey: meta, bubbles: true, cancelable: true })
    )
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
  const row = () => pane(1)?.querySelector('[data-tabrow="1"]') ?? null
  const head = () => pane(1)?.querySelector('[data-head="1"]') ?? null
  const compact = () => pane(1)?.querySelector('[data-compact="1"]') ?? null
  const tabsIn = (i) => [...(pane(i)?.querySelectorAll('[data-tab="1"]') ?? [])]
  const tabOf = (title) => tabsIn(1).find((t) => (t.getAttribute('title') ?? '').includes(`Artifact — ${title}`))
  const railShown = () => (document.querySelector('[data-rail-shell]')?.getBoundingClientRect().width ?? 0) > 0
  const whole = () => !pane(0) && !railShown() && Boolean(row())
  const state = async () => (await window.lanes.bootstrap()).state
  const palette = () => document.querySelector('[data-palette-input]')
  const railPages = () =>
    [...document.querySelectorAll('[data-starred-page]')].map((r) => `${r.getAttribute('data-starred-page')} ${r.innerText.replace(/\s+/g, ' ').trim()}`)
  const menu = () => document.querySelector('[data-pages-bar="1"]')
  const menuRows = () =>
    [...(menu()?.querySelectorAll('[data-pages-card], [data-pages-row]') ?? [])].map((r) => ({
      path: r.getAttribute('data-pages-card') ?? r.getAttribute('data-pages-row'),
      starred: r.getAttribute('data-pages-starred') === '1',
      text: r.innerText.replace(/\s+/g, ' ').trim(),
      el: r
    }))
  const openPages = async () => {
    if (!menu()) click(document.querySelector('[data-pages-button]'))
    return waitFor(() => Boolean(menu()), 2000)
  }
  const tabMenu = () => [...document.querySelectorAll('div')].find((d) => d.style.zIndex === '51' && d.style.minWidth === '172px')
  const choose = async (tab, label) => {
    tab?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 900, clientY: 120 }))
    await waitFor(() => Boolean(tabMenu()), 2000)
    const items = (tabMenu()?.innerText ?? '').split('\n').map((x) => x.trim()).filter(Boolean)
    // Nothing to choose: only read, and shut it, as any key does.
    if (!label) press('Escape')
    ;[...(tabMenu()?.querySelectorAll('div') ?? [])]
      .find((d) => d.style.height === '27px' && d.textContent.replace('⌘W', '').trim() === label)
      ?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
    await waitFor(() => !tabMenu(), 2000)
    return items
  }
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
  const page = (title) =>
    `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title></head>` +
    `<body style="margin:0;padding:24px;min-height:100vh"><h1>${title}</h1><p>A page Claude wrote.</p></body></html>`
  const P1 = 'pages/one.html'
  const P2 = 'pages/two.html'
  const P3 = 'pages/three.html'

  const log = {}
  await sleep(2000)

  key('t')
  await sleep(600)
  await send(
    [
      'Three pages: [one](file:pages/one.html), [two](file:pages/two.html) and [three](file:pages/three.html).',
      ...[
        ['one', 'Page one'],
        ['two', 'Page two'],
        ['three', 'Page three']
      ].flatMap(([f, t]) => [`<<write pages/${f}.html`, page(t), '>>'])
    ].join('\n')
  )
  const link = (p) => pane(0)?.querySelector(`[data-artifact-link="${p}"]`)
  log.linksDrawn = await waitFor(() => Boolean(link(P1)) && Boolean(link(P2)) && Boolean(link(P3)))
  if (!log.linksDrawn) return { ...log, pass: false }

  /* ---------- the compact bar, not left over a page ---------- */

  const stamp = Date.now().toString(36)
  const TITLE = `Long note ${stamp}`
  const made = await window.lanes.noteCreate(TITLE, '_unfiled')
  const NOTE = made.path || `_unfiled/long-note-${stamp}.md`
  await window.lanes.noteWrite(
    NOTE,
    [`# ${TITLE}`, '', ...Array.from({ length: 120 }, (_, i) => `Paragraph ${i + 1}: words enough to take a line of the note.\n`)].join('\n')
  )
  key('k')
  await waitFor(() => Boolean(palette()), 3000)
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(palette(), TITLE)
  palette().dispatchEvent(new Event('input', { bubbles: true }))
  const noteRow = () => [...document.querySelectorAll('.pal-row[data-pal-kind="note"]')].find((r) => r.textContent.includes(TITLE))
  await waitFor(() => Boolean(noteRow()), 6000)
  click(noteRow())
  log['the long note open on the right'] = await waitFor(() => (head()?.innerText ?? '').includes(TITLE), 6000)
  const scroller = pane(1)?.querySelector('[data-find-scope]')
  if (scroller) {
    scroller.scrollTop = 4000
    scroller.dispatchEvent(new Event('scroll'))
  }
  log['scrolled past its head: the compact bar'] = await waitFor(() => Boolean(compact()), 3000)
  click(link(P1))
  await waitFor(() => shown() === P1 && Boolean(frame()), 8000)
  await sleep(500)
  log['a page in front after it: no bar left over its top'] = !compact()
  // The page's own head: one line since 9 Dec 2026, its kind and when it
  // changed — its title is its tab's, and the page's.
  log['the tab row there, and the page’s own head'] =
    Boolean(row()) && /ARTIFACT/.test(head()?.innerText ?? '') && /updated/.test(head()?.innerText ?? '') && Boolean(tabOf('Page one'))

  /* ---------- ☆: in the head, on the tab ---------- */

  const headStar = () => head()?.querySelector('[data-head-star]') ?? null
  click(headStar())
  log['☆ in a page’s head: a row in the rail’s Starred, saying ⌥⌘1'] = await waitFor(
    () => railPages().length === 1 && railPages()[0].startsWith(P1) && railPages()[0].endsWith('⌥⌘1'),
    3000
  )
  click(link(P2))
  await waitFor(() => shown() === P2, 8000)
  const items = await choose(tabOf('Page two'), 'Star this page')
  log['a page’s tab offers to star it'] = items.includes('Star this page')
  log['*Star this page*: the next row, saying ⌥⌘2'] = await waitFor(
    () => railPages().length === 2 && railPages()[1].startsWith(P2) && railPages()[1].endsWith('⌥⌘2'),
    3000
  )
  const again = await choose(tabOf('Page two'), null)
  log['and then offers to unstar it'] = again.includes('Unstar this page')

  /* ---------- the Pages bar, from the top bar ---------- */

  log['Pages opens from the top bar'] = await openPages()
  const starredRows = menuRows().filter((r) => r.starred)
  log['Pages: the starred, in order, with their keys'] =
    starredRows.length === 2 &&
    starredRows[0].path === P1 && starredRows[0].text.includes('⌥⌘1') &&
    starredRows[1].path === P2 && starredRows[1].text.includes('⌥⌘2')
  const lately = () => menuRows().find((r) => r.path === P3)
  log['Pages: one changed lately and not starred, with its ☆'] = Boolean(lately()) && !lately().starred
  click(lately()?.el.querySelector('[data-pages-star]'))
  log['its ☆ stars it: the third, ⌥⌘3'] = await waitFor(
    () => menuRows().filter((r) => r.starred).length === 3 && (menuRows().find((r) => r.path === P3 && r.starred)?.text ?? '').includes('⌥⌘3'),
    2000
  )
  click(menuRows().find((r) => r.path === P3 && r.starred)?.el.querySelector('[data-pages-star]'))
  log['★ again unstars it'] = await waitFor(() => menuRows().filter((r) => r.starred).length === 2 && railPages().length === 2, 2000)
  click(menuRows().find((r) => r.path === P1)?.el)
  log['a click on a row: that page in front, Pages shut'] = await waitFor(() => shown() === P1 && !menu(), 3000)
  log['in the tab it had, not a second'] = tabsIn(1).filter((t) => (t.getAttribute('title') ?? '').includes('Page one')).length === 1

  /* ---------- ⌥⌘1–9 and ⌘O ---------- */

  composer()?.focus()
  alt(2, true)
  log['⌥⌘2: the second page starred in front'] = await waitFor(() => shown() === P2, 3000)
  await pressPage()
  await typed('meta+alt+1')
  log['⌥⌘1 typed in a page: the first in front'] = await waitFor(() => shown() === P1, 3000)
  await pressPage()
  await typed('meta+o')
  log['⌘O typed in a page: the palette, on the pages'] = await waitFor(
    () => Boolean(palette()) && document.querySelector('[data-pal-seg-on="1"]')?.getAttribute('data-pal-seg') === 'artifacts',
    3000
  )
  await sleep(300)
  const palRows = [...document.querySelectorAll('.pal-row[data-pal-kind="artifact"]')].slice(0, 2)
  log['⌘O: the starred first, in their order, each with its key'] =
    palRows.map((r) => r.getAttribute('data-pal-id')).join(' ') === `${P1} ${P2}` &&
    palRows[0].textContent.includes('⌥⌘1') && palRows[1].textContent.includes('⌥⌘2')
  press('Escape', palette() ?? window)
  await waitFor(() => !palette(), 2000)

  /* ---------- with the whole window ---------- */

  alt(3)
  log['⌥3: the whole window, the tab row kept'] = await waitFor(() => whole() && shown() === P1, 3000)
  alt(2, true)
  log['⌥⌘2 then: the page in front, the window still the pane’s'] = await waitFor(() => shown() === P2 && whole(), 3000)
  await openPages()
  click(menuRows().find((r) => r.path === P3)?.el)
  log['a page picked in Pages: in a tab of its own, the window still the pane’s'] = await waitFor(
    () => shown() === P3 && whole() && Boolean(tabOf('Page three')),
    6000
  )
  key('k')
  await waitFor(() => Boolean(palette()), 3000)
  await sleep(300)
  click(document.querySelector('.pal-row[data-pal-kind="chat"]'))
  log['a thread opened from the palette: the window back, to show it'] = await waitFor(() => Boolean(pane(0)) && railShown(), 3000)

  /* ---------- kept ---------- */

  const marks = (await state()).marks ?? []
  log['the stars kept, in their order'] = marks.filter((m) => m.endsWith('.html')).join(' ') === `${P1} ${P2}`

  log.pass = Object.values(log).every((v) => v === true)
  return log
})()
