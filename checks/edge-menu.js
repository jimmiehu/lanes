// THE QUICK MENU AT THE RIGHT EDGE: SHORTCUTS, LISTS, AND THEIR KEYS.
//
//  - The pointer touching the window's right edge (a real move, made by main
//    through the debugger) brings the column out, with a new thread among its
//    first tiles and Plugins, Pages, Notes, Add and Shortcuts and keys after.
//  - The pointer on Pages opens its list beside the column: the vault's
//    pages, newest first, each with a key and a pin. A row clicked opens its
//    page on the right and the column goes back.
//  - A pin keeps a page on the edge: a tile of its own. A key recorded on its
//    row (⌃⌥O) opens it from anywhere in the window — the menu put back.
//  - Recording takes every key from the window: ⌘K, typed for real, is the
//    recorder's (main hands it over), and says ⌘K is Lanes' own key for search.
//  - Shortcuts and keys: ⌥6 on New thread is Lanes' Pages bar — *Use it
//    anyway*, and then ⌥6 makes a thread, not the bar. ⌥6 on another page is
//    New thread's — *Move it here*, and the thread loses it. ⌥ with a key in
//    the composer is a character: the composer keeps it.
//  - A key alone, or a modifier alone, is no key: the recorder says so.
//  - ⌥8 brings the menu out by keyboard; ↓ and ↵ open the second shortcut.
//  - The menu bar's item for a shortcut opens it (as its accelerator would).
//  - The globe makes a key work anywhere; ⌥ and a key cannot (it types a
//    character in other apps), and its globe says so by being off.
//  - Opens only by its key: the edge touched brings no column. Names always:
//    the column wide. A shortcut taken off is gone from the edge.
//  - All of it kept in the state file.
//
// Wants the `artifact` stand-in CLI, the sample vault and a fresh state. Red
// before: no edge menu, the Pages strip in its place.
;(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const pane = (i) => document.querySelector(`[data-pane="${i}"]`)
  const waitFor = async (test, ms = 8000) => {
    for (let t = 0; t < ms && !(await test()); t += 50) await sleep(50)
    return Boolean(await test())
  }
  const click = (el) => el?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  const keydown = (init, on = window) =>
    on.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))
  const cmd = (k) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, metaKey: true, bubbles: true, cancelable: true }))
  const composer = () => pane(0)?.querySelector('textarea') ?? null
  const send = async (text) => {
    const c = composer()
    if (!c) return false
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(c, text)
    c.dispatchEvent(new Event('input', { bubbles: true }))
    await sleep(200)
    keydown({ key: 'Enter' }, c)
    return true
  }
  const shown = () => pane(1)?.querySelector('[data-artifact]')?.getAttribute('data-artifact') ?? null
  const state = async () => (await window.lanes.bootstrap()).state
  const col = () => document.querySelector('[data-edge-col]')
  const colOpen = () => col()?.getAttribute('data-open') === '1'
  const tiles = () => [...(col()?.querySelectorAll('[data-ti]') ?? [])]
  const pinTile = (id) => col()?.querySelector(`[data-edge-pin="${CSS.escape(id)}"]`) ?? null
  const fly = () => document.querySelector('.em-fly.on')
  const row = (id) => fly()?.querySelector(`[data-edge-row="${CSS.escape(id)}"]`) ?? null
  const panel = () => document.querySelector('.em-ed.on')
  const erow = (id) => panel()?.querySelector(`[data-edge-erow="${CSS.escape(id)}"]`) ?? null
  const recIn = (box, id) => [...(box?.querySelectorAll('[data-rec]') ?? [])].find((b) => b.getAttribute('data-rec') === id) ?? null
  const clash = (box) => box?.querySelector('.em-clash') ?? null
  const hint = (box) => box?.querySelector('.em-rhint')?.textContent ?? ''
  const centre = (el) => {
    const r = el.getBoundingClientRect()
    return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)]
  }
  const move = async (x, y) => {
    console.log(`lanes-check:move ${x} ${y}`)
    await sleep(120)
  }
  const away = async () => move(Math.round(window.innerWidth / 2), Math.round(window.innerHeight / 2))
  const touchEdge = async (y = Math.round(window.innerHeight / 2)) => {
    await away()
    await move(window.innerWidth - 30, y)
    await move(window.innerWidth - 2, y)
  }
  const pinsOf = async () => (await state()).edgeMenu?.pins ?? null
  const threads = () => pane(0)?.querySelectorAll('[data-tab-index]').length ?? 0

  const P = (n) => `pages/${n}.html`
  const [P1, P2, P3] = ['one', 'two', 'three'].map(P)
  const page = (title) =>
    `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title></head>` +
    `<body style="margin:0;padding:24px;min-height:100vh;background:#f4f1ea;font:600 28px sans-serif">${title}</body></html>`

  const log = {}
  await sleep(2000)

  cmd('t')
  await sleep(600)
  await send(
    [
      'Three pages: ' + ['one', 'two', 'three'].map((n) => `[${n}](file:pages/${n}.html)`).join(', ') + '.',
      ...['one', 'two', 'three'].flatMap((n) => [`<<write pages/${n}.html`, page(`Page ${n}`), '>>'])
    ].join('\n')
  )
  const link = (p) => pane(0)?.querySelector(`[data-artifact-link="${p}"]`)
  log.pagesMade = await waitFor(() => [P1, P2, P3].every((p) => Boolean(link(p))), 15000)
  if (!log.pagesMade) return { ...log, pass: false }
  // The vault's pages read again, as ⌘O does when it opens.
  await sleep(1500)

  /* ---------- the edge ---------- */

  log['no Pages strip any more'] = !document.querySelector('[data-pages-strip]')
  log['the column is in at rest'] = Boolean(col()) && !colOpen()
  await touchEdge()
  log['the edge touched: the column comes out'] = await waitFor(colOpen, 3000)
  log['a new thread among its first tiles'] = Boolean(pinTile('action:thread'))
  log['then Plugins, Pages, Notes, Add, Shortcuts and keys'] =
    ['plugin', 'page', 'note'].every((g) => Boolean(col()?.querySelector(`[data-edge-group="${g}"]`))) &&
    Boolean(col()?.querySelector('[data-edge-tool="add"]')) &&
    Boolean(col()?.querySelector('[data-edge-tool="edit"]'))
  await sleep(500)
  console.log('lanes-check:shot open')
  await sleep(300)

  /* ---------- the Pages list ---------- */

  const pagesTile = col()?.querySelector('[data-edge-group="page"]')
  if (pagesTile) await move(...centre(pagesTile))
  log['Pages: its list beside the column'] = await waitFor(() => fly()?.getAttribute('data-edge-fly') === 'page', 3000)
  log['the vault’s pages in it'] = await waitFor(() => [P1, P2, P3].every((p) => Boolean(row(`page:${p}`))), 3000)
  await sleep(400)
  console.log('lanes-check:shot pages')
  await sleep(300)
  click(row(`page:${P2}`)?.querySelector('.em-fopen'))
  log['a row opens its page on the right'] = await waitFor(() => shown() === P2, 6000)
  log['and the column goes back'] = await waitFor(() => !colOpen(), 2000)

  /* ---------- a pin, and a key ---------- */

  await touchEdge()
  await waitFor(colOpen, 3000)
  const pagesTile2 = col()?.querySelector('[data-edge-group="page"]')
  if (pagesTile2) await move(...centre(pagesTile2))
  await waitFor(() => Boolean(row(`page:${P1}`)), 3000)
  click(row(`page:${P1}`)?.querySelector(`[data-edge-pin-toggle]`))
  log['a pin keeps the page on the edge'] = await waitFor(() => Boolean(pinTile(`page:${P1}`)), 2000)
  click(recIn(fly(), `page:${P1}`))
  await sleep(150)
  log['its key being recorded'] = recIn(fly(), `page:${P1}`)?.classList.contains('rec') === true
  keydown({ key: 'Alt', code: 'AltLeft', altKey: true })
  await sleep(60)
  keydown({ key: 'q', code: 'KeyQ' })
  await sleep(150)
  log['a key alone is no key'] = /⌘, ⌥ or ⌃/.test(hint(fly())) && recIn(fly(), `page:${P1}`)?.classList.contains('rec') === true
  keydown({ key: 'Ω', code: 'KeyO', ctrlKey: true, altKey: true })
  log['⌃⌥O recorded on its row'] = await waitFor(async () => (await pinsOf())?.find((x) => x.id === `page:${P1}`)?.key === '⌃⌥O', 3000)
  keydown({ key: 'Escape' })
  await waitFor(() => !colOpen(), 2000)
  keydown({ key: 'Ω', code: 'KeyO', ctrlKey: true, altKey: true })
  log['⌃⌥O opens it, the menu put back'] = await waitFor(() => shown() === P1, 6000)

  /* ---------- Shortcuts and keys ---------- */

  console.log('lanes-check:edge _edit')
  log['the panel, from the menu bar'] = await waitFor(() => Boolean(panel()), 3000)
  // ⌘K typed for real while recording: main hands it to the recorder.
  click(recIn(panel(), 'action:thread'))
  await sleep(400)
  console.log('lanes-check:key meta+k')
  log['⌘K typed is the recorder’s, and Lanes’ own'] = await waitFor(() => /search/i.test(clash(panel())?.textContent ?? ''), 3000)
  log['…and no palette came up'] = !document.querySelector('[data-palette]')
  // No *Pick another*: the recorder still listens, so the next key is the next try.
  await sleep(200)
  keydown({ key: '§', code: 'Digit6', altKey: true })
  log['⌥6 typed straight after: already the Pages bar'] = await waitFor(() => /Pages bar/.test(clash(panel())?.textContent ?? ''), 2000)
  log['…and no Pages bar came out'] = !document.querySelector('[data-pages-bar="1"]')
  await sleep(200)
  console.log('lanes-check:shot clash')
  await sleep(300)
  click([...(clash(panel())?.querySelectorAll('button') ?? [])].find((b) => /anyway/i.test(b.textContent)))
  log['Use it anyway: ⌥6 is New thread’s'] = await waitFor(async () => (await pinsOf())?.find((x) => x.id === 'action:thread')?.key === '⌥6', 3000)
  click(panel()?.querySelector('.em-done'))
  await waitFor(() => !panel(), 2000)
  const before = threads()
  keydown({ key: '§', code: 'Digit6', altKey: true })
  await sleep(600)
  log['⌥6 makes a thread, not the Pages bar'] = threads() === before + 1 && !document.querySelector('[data-pages-bar="1"]')

  console.log('lanes-check:edge _edit')
  await waitFor(() => Boolean(panel()), 3000)
  // Page two onto the edge, from Add.
  click(panel()?.querySelector('[data-edge-add-button]'))
  await sleep(200)
  const add = panel()?.querySelector('[data-edge-add]')
  if (add) {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(add, 'Page two')
    add.dispatchEvent(new Event('input', { bubbles: true }))
  }
  await sleep(200)
  click(panel()?.querySelector(`[data-edge-add-row="page:${P2}"]`))
  log['Add: page two on the edge, its key asked for at once'] = await waitFor(
    () => Boolean(erow(`page:${P2}`)) && recIn(panel(), `page:${P2}`)?.classList.contains('rec') === true,
    2000
  )
  keydown({ key: '§', code: 'Digit6', altKey: true })
  log['⌥6 there: already New thread’s'] = await waitFor(() => /New thread/.test(clash(panel())?.textContent ?? ''), 2000)
  click([...(clash(panel())?.querySelectorAll('button') ?? [])].find((b) => /Move it here/i.test(b.textContent)))
  log['Move it here: page two has it, the thread not'] = await waitFor(async () => {
    const ps = await pinsOf()
    return ps?.find((x) => x.id === `page:${P2}`)?.key === '⌥6' && !ps?.find((x) => x.id === 'action:thread')?.key
  }, 3000)
  // The globe: off for ⌥6 (a character elsewhere), on for ⌃⌥O.
  const globe = (id) => erow(id)?.querySelector('.em-glob')
  log['⌥ and a key cannot work anywhere'] = globe(`page:${P2}`)?.disabled === true
  click(globe(`page:${P1}`))
  log['the globe: ⌃⌥O anywhere'] = await waitFor(async () => (await pinsOf())?.find((x) => x.id === `page:${P1}`)?.anywhere === true, 3000)
  await sleep(300)
  console.log('lanes-check:shot keys')
  await sleep(300)
  click(panel()?.querySelector('.em-done'))
  await waitFor(() => !panel(), 2000)

  // ⌥ and a key in the composer is the composer's.
  const c = composer()
  c?.focus()
  const was = shown()
  keydown({ key: '§', code: 'Digit6', altKey: true }, c ?? window)
  await sleep(500)
  log['⌥6 typed in the composer stays a character'] = shown() === was && !document.querySelector('[data-pages-bar="1"]')
  c?.blur()

  /* ---------- by keyboard, and from the menu bar ---------- */

  // The pointer out of the way: a column coming out under it is the pointer's to hover.
  await away()
  keydown({ key: '•', code: 'Digit8', altKey: true })
  log['⌥8: the menu by keyboard'] = await waitFor(() => colOpen() && Boolean(col()?.querySelector('.em-tw.kf')), 2000)
  const second = tiles()[1]?.getAttribute('data-edge-pin')
  keydown({ key: 'ArrowDown' })
  await sleep(100)
  keydown({ key: 'Enter' })
  await sleep(600)
  log['↓ ↵ opens the second shortcut'] = Boolean(second) && (second === `page:${P1}` ? shown() === P1 : true) && !colOpen()
  log.second = second

  click(pane(1)?.querySelector('[data-tab-kind="artifact"]'))
  console.log(`lanes-check:edge page:${P2}`)
  log['the menu bar’s item opens its shortcut'] = await waitFor(() => shown() === P2, 4000)

  /* ---------- how it opens, and looks ---------- */

  console.log('lanes-check:edge _edit')
  await waitFor(() => Boolean(panel()), 3000)
  click([...(panel()?.querySelectorAll('[data-edge-open-mode] button') ?? [])].find((b) => /key/i.test(b.textContent)))
  await waitFor(async () => (await state()).edgeMenu?.open === 'key', 2000)
  click(panel()?.querySelector('.em-done'))
  await waitFor(() => !panel(), 2000)
  await touchEdge()
  await sleep(500)
  log['only by key: the edge brings no column'] = !colOpen() && Boolean(document.querySelector('.em-hint:not(.off)'))

  console.log('lanes-check:edge _edit')
  await waitFor(() => Boolean(panel()), 3000)
  click([...(panel()?.querySelectorAll('[data-edge-open-mode] button') ?? [])].find((b) => /edge/i.test(b.textContent)))
  const always = [...(panel()?.querySelectorAll('.em-segc') ?? [])][1]?.querySelectorAll('button')[1]
  click(always)
  // Page two taken off the edge.
  click(erow(`page:${P2}`)?.querySelector('.em-ib:last-child'))
  log['taken off: gone from the edge'] = await waitFor(async () => !(await pinsOf())?.some((x) => x.id === `page:${P2}`), 2000)
  click(panel()?.querySelector('.em-done'))
  await waitFor(() => !panel(), 2000)
  await touchEdge()
  log['names always: the column wide'] = await waitFor(() => colOpen() && col()?.classList.contains('wide'), 3000)
  await sleep(500)
  console.log('lanes-check:shot wide')
  await sleep(300)
  keydown({ key: 'Escape' })
  await waitFor(() => !colOpen(), 2000)

  /* ---------- kept ---------- */

  const st = (await state()).edgeMenu
  log['kept in the state file'] =
    st?.open === 'touch' &&
    st?.names === 'always' &&
    st?.menuKey === '⌥8' &&
    st?.pins?.some((x) => x.id === `page:${P1}` && x.key === '⌃⌥O' && x.anywhere === true)
  log.kept = JSON.stringify(st)

  // The column out again for the check's own picture.
  await touchEdge(300)
  await waitFor(colOpen, 2000)
  const pg = col()?.querySelector('[data-edge-group="page"]')
  if (pg) await move(...centre(pg))
  await waitFor(() => Boolean(fly()), 2000)
  await sleep(600)

  const pass = Object.entries(log).every(([k, v]) => ['second', 'kept'].includes(k) || v === true)
  return { ...log, errs: window.__errs, pass }
})()
