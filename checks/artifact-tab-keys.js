// THE TAB KEYS, TYPED IN A PAGE THAT HAS THE WHOLE PANE: THE PAGE'S OWN PANE'S TABS.
//
// Two pages open on the right, the second with its header hidden (the tab's
// menu), so the page has all of the pane below its tab row. The caret is put in the page by a real press,
// and the window is then told the thread pane was clicked last — the state a
// click into the page leaves when another app was in front, and the window
// heard no blur. Typed in the page, then:
//
//  - ⌘1: the first tab of the page's pane in front, not the thread pane's;
//  - ⌃⇥: the page's pane's next tab;
//  - ⌘T: a new tab in the page's pane, the thread pane's tabs as they were;
//  - ⇧⌘T: the tab just closed, back in the page's pane;
//  - ⌘N: a new note, in front on the right.
//
// And with the page given the whole window (⌥3), ⌘T typed in it: the pane's
// new tab in front — the one blank tab it already has, brought forward, as ⌘T
// does anywhere — and the window still the pane's.
//
// Real presses and keys are made by main, through the debugger, at the
// check's word (`lanes-check:press`, `lanes-check:key`). Wants the `artifact`
// stand-in CLI, the sample vault and a fresh state. Red before: ⌘1 and ⌃⇥
// typed in the page went to the thread pane's tabs, and ⌘T, ⇧⌘T and ⌘N typed
// in a page did nothing at all.
;(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const pane = (i) => document.querySelector(`[data-pane="${i}"]`)
  const key = (k, extra = {}) =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key: k, metaKey: true, bubbles: true, cancelable: true, ...extra }))
  const press = (k, on = window) => on?.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
  /** ⌥ and a digit, typed in the window, as a Mac types it: the key a character, the code the digit. */
  const alt = (d) =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '£', code: `Digit${d}`, altKey: true, bubbles: true, cancelable: true }))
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
  const full = () => pane(1)?.querySelector('[data-artifact]')?.getAttribute('data-artifact-full') === '1'
  const tabsIn = (i) => [...(pane(i)?.querySelectorAll('[data-tab="1"]') ?? [])]
  const tabOf = (title) => tabsIn(1).find((t) => (t.getAttribute('title') ?? '').includes(`Artifact — ${title}`))
  /** The thread pane's tabs, and which is in front: what a key meant for the page's pane must leave alone. */
  const threads = () => {
    const t = tabsIn(0)
    return `${t.length}:${t.findIndex((x) => x.getAttribute('data-tab-on') === '1')}`
  }
  /** A real press on the page, low in it — on the page, clear of its words. */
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
   * The caret in the page, and the thread pane the one the window thinks was
   * clicked last: a click on it as the window hears one, which moves no caret.
   */
  const caretInPageThreadsClickedLast = async () => {
    const inPage = await pressPage()
    click(pane(0))
    await sleep(250)
    return inPage && document.activeElement === frame()
  }
  /** Page b in front again, with the whole pane. */
  const backToB = async () => {
    if (shown() !== 'tk/b.html') click(tabOf('Page b'))
    return waitFor(() => shown() === 'tk/b.html' && full() && Boolean(frame()), 4000)
  }
  const page = (title) =>
    `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title></head>` +
    `<body style="margin:0;padding:24px;min-height:100vh"><h1>${title}</h1><p>A page Claude wrote.</p></body></html>`

  const log = {}
  await sleep(2000)

  key('t')
  await sleep(600)
  await send(['Two pages: [a](file:tk/a.html) and [b](file:tk/b.html).', '<<write tk/a.html', page('Page a'), '>>', '<<write tk/b.html', page('Page b'), '>>'].join('\n'))
  const link = (p) => pane(0)?.querySelector(`[data-artifact-link="${p}"]`)
  log.linksDrawn = await waitFor(() => Boolean(link('tk/a.html')) && Boolean(link('tk/b.html')))
  if (!log.linksDrawn) return { ...log, pass: false }
  click(link('tk/a.html'))
  await waitFor(() => shown() === 'tk/a.html' && Boolean(frame()), 8000)
  click(link('tk/b.html'))
  await waitFor(() => shown() === 'tk/b.html' && Boolean(frame()), 8000)
  await sleep(600)
  log['to begin: a and b on the right'] = tabsIn(1).length === 2
  // *Hide the header*, from b's tab's menu.
  tabOf('Page b')?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 900, clientY: 120 }))
  const menu = () => [...document.querySelectorAll('div')].find((d) => d.style.zIndex === '51' && d.style.minWidth === '172px')
  await waitFor(() => Boolean(menu()), 2000)
  ;[...(menu()?.querySelectorAll('div') ?? [])]
    .find((d) => d.style.height === '27px' && d.textContent.trim() === 'Hide the header')
    ?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
  log['b has all of the pane under its tab row'] = await waitFor(
    () => full() && !pane(1)?.querySelector('[data-head="1"]') && tabsIn(1).length === 2,
    3000
  )
  const before = threads()

  /* ---------- ⌘1 ---------- */

  log['⌘1: the caret in the page, the thread pane clicked last'] = await caretInPageThreadsClickedLast()
  await typed('meta+1')
  log['⌘1 typed in the page: the first tab on the right in front'] = await waitFor(() => shown() === 'tk/a.html', 3000)
  log['⌘1: the thread pane’s tabs as they were'] = threads() === before

  /* ---------- ⌃⇥ ---------- */

  await backToB()
  log['⌃⇥: the caret in the page, the thread pane clicked last'] = await caretInPageThreadsClickedLast()
  await typed('ctrl+tab')
  log['⌃⇥ typed in the page: the next tab on the right in front'] = await waitFor(() => shown() === 'tk/a.html', 3000)
  log['⌃⇥: the thread pane’s tabs as they were'] = threads() === before

  /* ---------- ⌘T ---------- */

  await backToB()
  log['⌘T: the caret in the page, the thread pane clicked last'] = await caretInPageThreadsClickedLast()
  await typed('meta+t')
  log['⌘T typed in the page: a new tab on the right, in front'] = await waitFor(() => tabsIn(1).length === 3 && !shown(), 3000)
  log['⌘T: the thread pane’s tabs as they were'] = threads() === before

  /* ---------- ⇧⌘T ---------- */

  click(tabOf('Page a')?.querySelector('[data-x="1"]'))
  await waitFor(() => !tabOf('Page a'), 3000)
  await backToB()
  log['⇧⌘T: the caret in the page, the thread pane clicked last'] = await caretInPageThreadsClickedLast()
  await typed('meta+shift+t')
  log['⇧⌘T typed in the page: the tab just closed, back on the right'] = await waitFor(() => shown() === 'tk/a.html', 4000)
  log['⇧⌘T: the thread pane’s tabs as they were'] = threads() === before

  /* ---------- ⌘N ---------- */

  await backToB()
  await caretInPageThreadsClickedLast()
  const notesBefore = tabsIn(1).length
  await typed('meta+n')
  log['⌘N typed in the page: a new note on the right, in front'] = await waitFor(
    () => !shown() && tabsIn(1).length > notesBefore && Boolean(pane(1)?.querySelector('[data-tab-on="1"]')),
    4000
  )
  log['⌘N: the thread pane’s tabs as they were'] = threads() === before

  /* ---------- ⌘T with the whole window ---------- */

  await backToB()
  alt(3)
  log['⌥3: the page has the whole window'] = await waitFor(() => !pane(0), 3000)
  log['⌥3: the caret in the page'] = await pressPage()
  await typed('meta+t')
  // The pane's one blank tab, made by the ⌘T above: brought forward, not made twice.
  const front = () => tabsIn(1).find((t) => t.getAttribute('data-tab-on') === '1')?.getAttribute('title') ?? ''
  log['⌘T typed in it: the new tab on the right in front, the window still the pane’s'] = await waitFor(
    () => !pane(0) && !shown() && front() === 'Note — New note',
    3000
  )

  log.pass = Object.values(log).every((v) => v === true)
  return log
})()
