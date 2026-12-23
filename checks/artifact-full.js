// AN ARTIFACT'S TAB ROW, ITS TWO BUTTONS, AND ITS HEAD FOLDED AWAY — PAGE BY
// PAGE, THE TAB ROW ALWAYS KEPT.
//
// While an artifact is the tab in front, the end of the pane's tab row holds
// two buttons:
//
//  - ↻ loads the page again from its file, there and then, without waiting
//    for the file to change: the page's own script runs again;
//  - ⤢ gives the right pane the whole window (artifact-window.js holds what
//    that does); it says it is off here.
//
// *Hide the header* on the tab's menu folds away the head (ARTIFACT, its
// folder, its title, *updated …*) and the line under it (*comment*, *show in
// Finder*, *open as text*), and the page runs from just under the tab row,
// which stays — every tab, its ✕, ↻ and ⤢ still there. The frame is not
// loaded again, so whatever was done on the page is still there. Each page
// keeps its own: the state file lists the pages drawn so, the next artifact
// opened comes with its head, and the page left so comes back so — after a
// tab between, and after its tab was closed and opened again. *Show the
// header* brings it back. A note in the same pane keeps its head, and the row
// offers neither button over it. While the head is folded, what the line under
// it would say — comment mode's *click what to comment on* — floats over the
// page's bottom corner instead, and ↻ works as it does with the head showing.
//
// Wants the `artifact` stand-in CLI, the sample vault and a fresh state. Red
// before (first round): the tab row had no buttons, and nothing folded
// anything away. Red before (the round after): one switch for every artifact.
// Red before (this round): ⤢ took the tab row away with the head, and the
// tab's menu offered no header to hide.
;(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const pane = (i) => document.querySelector(`[data-pane="${i}"]`)
  const key = (k, extra = {}) =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key: k, metaKey: true, bubbles: true, cancelable: true, ...extra }))
  const press = (k, on = window) => on.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
  const click = (el) => el?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  const waitFor = async (test, ms = 15000) => {
    for (let t = 0; t < ms && !(await test()); t += 50) await sleep(50)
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
  const typeInPalette = async (text) => {
    const input = document.querySelector('[data-palette-input]')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, text)
    input?.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const frame = () => pane(1)?.querySelector('iframe[data-artifact-frame]') ?? null
  const shown = () => pane(1)?.querySelector('[data-artifact]')?.getAttribute('data-artifact') ?? null
  /** The tab row: always in its place. */
  const row = () => pane(1)?.querySelector('[data-tabrow="1"]') ?? null
  const button = (mark) => row()?.querySelector(`[data-artifact-action="${mark}"]`) ?? null
  const headShown = () => Boolean(pane(1)?.querySelector('[data-head="1"]'))
  /** The line under the head: its *open as text* is the one thing it always offers. */
  const lineShown = () => Boolean(pane(1)?.querySelector('[data-artifact-action="source"]'))
  const frameTop = () => Math.round(frame()?.getBoundingClientRect().top ?? -1)
  const rowBottom = () => Math.round(row()?.getBoundingClientRect().bottom ?? -1)
  const paneBox = () => pane(1)?.getBoundingClientRect()
  const frameHeight = () => Math.round(frame()?.getBoundingClientRect().height ?? -1)
  const fullList = async () => (await window.lanes.bootstrap()).state.fullArtifacts ?? []
  const tabs = () => [...(pane(1)?.querySelectorAll('[data-tab="1"]') ?? [])]
  const tabOf = (title) => tabs().find((t) => t.querySelector('[data-tab-kind="artifact"]') && (t.getAttribute('title') ?? '').includes(title))
  /** The head folded: the tab row, and the page right under it. */
  const folded = () => !headShown() && !lineShown() && Boolean(row()) && Math.abs(frameTop() - rowBottom()) <= 2
  const menuEl = () => [...document.querySelectorAll('div')].find((d) => d.style.zIndex === '51' && d.style.minWidth === '172px')
  const openMenu = async (tab) => {
    tab?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 900, clientY: 120 }))
    await waitFor(() => Boolean(menuEl()), 2000)
    return (menuEl()?.innerText ?? '').split('\n').map((x) => x.trim()).filter(Boolean)
  }
  const choose = async (label) => {
    // An item acts on mousedown; its words are its label, and its keys after.
    const item = [...(menuEl()?.querySelectorAll('div') ?? [])].find(
      (d) => d.style.height === '27px' && d.textContent.replace('⌘W', '').trim() === label
    )
    item?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
    await waitFor(() => !menuEl(), 2000)
  }

  /**
   * Each load of the page names itself with a mark of its own, made by its
   * script as it runs: a new mark is a page loaded again, the same mark is the
   * same page still standing.
   */
  const marks = []
  window.addEventListener('message', (e) => {
    const f = frame()
    if (!f || e.source !== f.contentWindow || e.data?.lanes !== 1) return
    if (e.data.type !== 'hello' && e.data.type !== 'title') return
    const m = /· (\w+)$/.exec(e.data.title ?? '')
    if (m && !marks.includes(m[1])) marks.push(m[1])
  })
  const page = (title) =>
    [
      `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>`,
      `<script>addEventListener('load', () => { document.title = ${JSON.stringify(title)} + ' · ' + Math.random().toString(36).slice(2, 10) })</script>`,
      `</head><body><h1>${title}</h1><p>A page Claude wrote.</p></body></html>`
    ].join('')
  /** A new load, after the marks counted before: there, or not within the time. */
  const loadedAgain = (before, ms = 6000) => waitFor(() => marks.length > before, ms)

  const log = {}
  await sleep(2000)
  log.startsWithNoPageFolded = (await fullList()).length === 0

  key('t')
  await sleep(600)
  await send(
    [
      'Two pages: [the first](file:full/one.html) and [the second](file:full/two.html).',
      '<<write full/one.html',
      page('Page one'),
      '>>',
      '<<write full/two.html',
      page('Page two'),
      '>>'
    ].join('\n')
  )
  const link = (p) => pane(0)?.querySelector(`[data-artifact-link="${p}"]`)
  log.linksDrawn = await waitFor(() => Boolean(link('full/one.html')) && Boolean(link('full/two.html')))
  if (!log.linksDrawn) return { ...log, pass: false }
  click(link('full/one.html'))
  log.opened = await waitFor(() => shown() === 'full/one.html' && marks.length > 0, 10000)

  /* ---------- the two buttons ---------- */

  log['the tab row offers reload'] = Boolean(button('reload'))
  log['the tab row offers the whole window'] = Boolean(button('whole'))
  log['and no close of its own: the tab has its ✕'] = !button('close')
  log['the whole window says it is off'] = button('whole')?.dataset.on === '0'
  log['the head shows'] = headShown()
  log['the line under the head shows'] = lineShown()
  log['the line under the head does not say reload'] = !pane(1)?.querySelector('[data-artifact] [data-artifact-action="reload"]')
  const tallWithHead = frameHeight()

  // ↻: the page again, though the file has not changed.
  let n = marks.length
  const mtime = await window.lanes.artifactMtime('full/one.html')
  click(button('reload'))
  log['reload loads the page again'] = await loadedAgain(n)
  log['the file was not touched to do it'] = (await window.lanes.artifactMtime('full/one.html')) === mtime

  /* ---------- the header hidden, from the tab's menu ---------- */

  n = marks.length
  const items = await openMenu(tabOf('Page one'))
  log['the tab’s menu offers to hide the header'] = items.includes('Hide the header')
  log['and to star the page'] = items.includes('Star this page')
  await choose('Hide the header')
  log['hidden: the head goes'] = await waitFor(() => !headShown(), 3000)
  log['hidden: the line under it goes'] = !lineShown()
  log['hidden: the tab row stays, with ↻ and ⤢ at its end'] = Boolean(row()) && Boolean(button('reload')) && Boolean(button('whole'))
  log['hidden: every tab’s ✕ still there'] = tabs().length >= 1 && tabs().every((t) => t.querySelector('[data-x="1"]'))
  log['hidden: the page runs from just under the row'] = folded()
  // What went is one line since 9 Dec 2026 (the head was four): ARTIFACT,
  // its folder, *updated …* and comment, show in Finder, open as text.
  log['hidden: the page is taller by what went'] = frameHeight() - tallWithHead >= 24
  log['hidden: nothing floats over the page’s top'] = !pane(1)?.querySelector('[data-artifact-float]') && !pane(1)?.querySelector('[data-compact="1"]')
  log['hidden: kept in the state, for this page'] = await waitFor(async () => JSON.stringify(await fullList()) === '["full/one.html"]', 3000)
  await sleep(1200)
  log['hidden: the page was not loaded again'] = marks.length === n
  log['measured: height with the head, then without'] = [tallWithHead, frameHeight()]

  n = marks.length
  click(button('reload'))
  log['hidden: reload loads the page again'] = await loadedAgain(n)
  log['hidden: and the head stays away'] = !headShown()

  // Comment mode, from the keys: its words float over the page, the head being
  // gone. The caret out of the composer first, as a click on the page takes it.
  document.activeElement?.blur()
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'µ', code: 'KeyM', metaKey: true, altKey: true, bubbles: true, cancelable: true }))
  const status = () => (pane(1)?.querySelector('[data-artifact-status]')?.textContent ?? '').trim()
  log['hidden: comment mode says so over the page'] = await waitFor(() => status().includes('click what to comment on'), 3000)
  log['hidden: inside the pane, at its foot'] = (() => {
    const s = pane(1)?.querySelector('[data-artifact-status]')?.getBoundingClientRect()
    const p = paneBox()
    return Boolean(s && p) && s.bottom <= p.bottom && s.bottom >= p.bottom - 40 && s.left >= p.left && s.right <= p.right
  })()
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'µ', code: 'KeyM', metaKey: true, altKey: true, bubbles: true, cancelable: true }))
  log['hidden: and stops saying it when it ends'] = await waitFor(() => !status(), 3000)

  /* ---------- each page as it was left ---------- */

  click(link('full/two.html'))
  log['the next artifact opens with its head'] =
    (await waitFor(() => shown() === 'full/two.html', 8000)) && (await waitFor(headShown, 3000)) && Boolean(row())
  const before = tabs().length
  click(tabOf('Page one'))
  log['back on the first, its head is hidden again'] = (await waitFor(() => shown() === 'full/one.html', 6000)) && (await waitFor(folded, 3000))

  // Its tab closed with the tab's own ✕: the next page in front as it was left.
  click(tabOf('Page one')?.querySelector('[data-x="1"]'))
  log['its tab’s ✕ closes it'] = await waitFor(() => shown() === 'full/two.html', 4000)
  log['and only its tab'] = tabs().length === before - 1 && !tabOf('Page one')
  log['the page now in front has its head'] = await waitFor(headShown, 3000)
  log['the closed page is still remembered so'] = (await fullList()).includes('full/one.html')
  click(link('full/one.html'))
  log['opened again, it comes back with its head hidden'] = (await waitFor(() => shown() === 'full/one.html', 8000)) && (await waitFor(folded, 3000))

  // A note is not an artifact: it keeps its head, and the row its buttons to itself.
  const stamp = Date.now().toString(36)
  const TITLE = `A note beside the pages ${stamp}`
  await window.lanes.noteCreate(TITLE, 'notes')
  key('k')
  await sleep(500)
  await typeInPalette(TITLE)
  await waitFor(() => {
    const t = (document.querySelector('.pal-row[data-pal-on="1"]')?.textContent ?? '').trim()
    return t.includes(TITLE) && !t.startsWith('+')
  }, 8000)
  // ⌘↵: a tab of its own, beside the artifact's.
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', metaKey: true, bubbles: true, cancelable: true }))
  const noteInFront = () => (pane(1)?.querySelector('[data-head="1"]')?.textContent ?? '').includes(TITLE)
  log['a note in the same pane keeps its head'] = await waitFor(noteInFront, 6000)
  log['and its tab row'] = Boolean(row())
  log['and the tab row offers neither button over it'] = !button('reload') && !button('whole')

  // Back to the artifact; *Show the header* from its tab's menu.
  click(tabOf('Page one'))
  await waitFor(() => shown() === 'full/one.html', 6000)
  log['back on the artifact, its head still hidden'] = await waitFor(folded, 3000)
  const again = await openMenu(tabOf('Page one'))
  log['the menu now offers to show the header'] = again.includes('Show the header')
  await choose('Show the header')
  log['shown: the head comes back'] = await waitFor(headShown, 3000)
  log['shown: and the line under it'] = lineShown()
  log['shown: kept in the state'] = await waitFor(async () => (await fullList()).length === 0, 3000)

  log.pass = Object.entries(log).every(([k, v]) => k.startsWith('measured') || v === true)
  return log
})()
