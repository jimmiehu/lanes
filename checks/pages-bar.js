// THE PAGES BAR, AND ITS STRIP: THE FEW PAGES YOU KEEP, ON THE RIGHT.
//
//  - ⌥6 brings the bar out from the right edge: a card for each page starred,
//    in their order, each with its ⌥⌘ key, the page in front ringed; the
//    pages changed lately under them, each with a ☆.
//  - Each card shows its page as it last looked: a snapshot main took of the
//    part of the window the page was drawn in — the page's own colour, read
//    back from the image — taken while it was in front and starred.
//  - ↑ moves the selection; ⌥↑ moves the selected page up, and the order is
//    the one ⌥⌘1–9 and the rail count in. A card dragged onto the top half of
//    another lands before it. A digit opens the page with that key; esc puts
//    the bar back.
//  - ☆ on a page changed lately keeps it: the next card, the next key.
//  - Pinned, the bar is a strip at the window's edge: a tile per page, in
//    order, the one in front ringed; a click on a tile brings its page in
//    front; ☆ under them keeps the page in front when it is no star. The strip
//    stays with the right pane given the whole window (⌥3), and its tiles work
//    there.
//  - The pages kept stand behind their tabs once shown — five of them, where
//    four is the most of the others.
//  - ⌥6 typed with the caret in a page (a real key) brings the bar out too.
//  - The order and the strip are kept in the state file.
//
// Real presses and keys are made by main, through the debugger, at the
// check's word (`lanes-check:press`, `lanes-check:key`). Wants the `artifact`
// stand-in CLI, the sample vault and a fresh state. Red before: no bar, no
// ⌥6, no snapshots, no order but the order starred, no strip.
;(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const pane = (i) => document.querySelector(`[data-pane="${i}"]`)
  const key = (k, extra = {}) =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key: k, metaKey: true, bubbles: true, cancelable: true, ...extra }))
  const press = (k, on = window, extra = {}) =>
    on?.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...extra }))
  /** ⌥ and a digit, as a Mac types it: the key a character, the code the digit. ⌘ with it, `meta`. */
  const alt = (d, meta = false) =>
    window.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: { 1: '¡', 2: '™', 3: '£', 4: '¢', 6: '§' }[d],
        code: `Digit${d}`,
        altKey: true,
        metaKey: meta,
        bubbles: true,
        cancelable: true
      })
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
  const head = () => pane(1)?.querySelector('[data-head="1"]') ?? null
  const railShown = () => (document.querySelector('[data-rail-shell]')?.getBoundingClientRect().width ?? 0) > 0
  const whole = () => !pane(0) && !railShown() && Boolean(pane(1)?.querySelector('[data-tabrow="1"]'))
  const state = async () => (await window.lanes.bootstrap()).state
  const railPages = () => [...document.querySelectorAll('[data-starred-page]')].map((r) => r.getAttribute('data-starred-page'))
  const bar = () => document.querySelector('[data-pages-bar="1"]')
  const cards = () =>
    [...(bar()?.querySelectorAll('[data-pages-card]') ?? [])].map((el) => ({
      path: el.getAttribute('data-pages-card'),
      on: el.getAttribute('data-on') === '1',
      sel: el.getAttribute('data-sel') === '1',
      text: el.innerText.replace(/\s+/g, ' ').trim(),
      shot: el.querySelector('img[data-pages-shot]'),
      el
    }))
  const order = () => cards().map((c) => c.path).join(' ')
  const card = (p) => cards().find((c) => c.path === p)
  const row = (p) => bar()?.querySelector(`[data-pages-row="${p}"]`) ?? null
  const strip = () => document.querySelector('[data-pages-strip="1"]')
  const tiles = () => [...(strip()?.querySelectorAll('[data-pages-tile]') ?? [])]
  const tile = (p) => tiles().find((t) => t.getAttribute('data-pages-tile') === p)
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
  /** The colour at the middle of a snapshot, as [r, g, b]. */
  const middleOf = async (img) => {
    if (!img) return null
    await img.decode().catch(() => undefined)
    const c = document.createElement('canvas')
    c.width = img.naturalWidth
    c.height = img.naturalHeight
    const g = c.getContext('2d')
    g.drawImage(img, 0, 0)
    return [...g.getImageData(Math.round(c.width / 2), Math.round(c.height * 0.7), 1, 1).data].slice(0, 3)
  }
  const near = (got, want) => Boolean(got) && got.every((v, i) => Math.abs(v - want[i]) < 24)
  const COLOURS = { one: [47, 111, 219], two: [31, 157, 85], three: [232, 163, 61], four: [176, 58, 118], five: [90, 90, 90] }
  const page = (title, rgb) =>
    `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title></head>` +
    `<body style="margin:0;padding:24px;min-height:100vh;background:rgb(${rgb.join(',')});color:#fff;font:600 28px sans-serif">${title}</body></html>`
  const P = (n) => `pages/${n}.html`
  const [P1, P2, P3, P4, P5] = ['one', 'two', 'three', 'four', 'five'].map(P)

  const log = {}
  await sleep(2000)

  key('t')
  await sleep(600)
  await send(
    [
      'Five pages: ' + ['one', 'two', 'three', 'four', 'five'].map((n) => `[${n}](file:pages/${n}.html)`).join(', ') + '.',
      ...Object.entries(COLOURS).flatMap(([n, rgb]) => [`<<write pages/${n}.html`, page(`Page ${n}`, rgb), '>>'])
    ].join('\n')
  )
  const link = (p) => pane(0)?.querySelector(`[data-artifact-link="${p}"]`)
  log.linksDrawn = await waitFor(() => [P1, P2, P3, P4, P5].every((p) => Boolean(link(p))), 15000)
  if (!log.linksDrawn) return { ...log, pass: false }

  /* ---------- three starred, each seen ---------- */

  const headStar = () => head()?.querySelector('[data-head-star]') ?? null
  for (const p of [P1, P2, P3]) {
    click(link(p))
    await waitFor(() => shown() === p && Boolean(frame()), 8000)
    await sleep(400)
    click(headStar())
    await waitFor(() => railPages().includes(p), 3000)
    // In front and starred a moment: its snapshot taken.
    await sleep(2200)
  }
  log['three pages starred, in order'] = railPages().join(' ') === `${P1} ${P2} ${P3}`

  /* ---------- ⌥6: the bar ---------- */

  composer()?.focus()
  alt(6)
  log['⌥6: the bar out'] = await waitFor(() => Boolean(bar()), 3000)
  const right = bar()?.getBoundingClientRect()
  log['…at the window’s right edge'] = Boolean(right) && window.innerWidth - right.right < 20 && right.width > 200
  log['a card for each page starred, in order, with its key'] =
    order() === `${P1} ${P2} ${P3}` &&
    card(P1)?.text.includes('⌥⌘1') &&
    card(P2)?.text.includes('⌥⌘2') &&
    card(P3)?.text.includes('⌥⌘3')
  log['the page in front ringed, and selected'] = card(P3)?.on === true && card(P3)?.sel === true && !card(P1)?.on
  log['the pages changed lately under them, each with a ☆'] = Boolean(row(P4)?.querySelector('[data-pages-star]')) && !card(P4)
  log['each card with its snapshot'] = await waitFor(() => cards().length === 3 && cards().every((c) => Boolean(c.shot)), 4000)
  log['…of its own page, by its colour'] =
    near(await middleOf(card(P1)?.shot), COLOURS.one) &&
    near(await middleOf(card(P2)?.shot), COLOURS.two) &&
    near(await middleOf(card(P3)?.shot), COLOURS.three)

  /* ---------- order: keys, and drag ---------- */

  press('ArrowUp', bar())
  log['↑: the selection up one'] = await waitFor(() => card(P2)?.sel === true, 1000)
  press('ArrowUp', bar(), { altKey: true })
  log['⌥↑: that page moved up, with its key'] = await waitFor(
    () => order() === `${P2} ${P1} ${P3}` && card(P2)?.text.includes('⌥⌘1') && card(P2)?.sel === true,
    2000
  )
  log['…and the rail counts the same order'] = await waitFor(() => railPages().join(' ') === `${P2} ${P1} ${P3}`, 2000)
  const dt = new DataTransfer()
  const drag = (type, el, y) =>
    el?.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt, clientX: 100, clientY: y }))
  const top = card(P2)?.el.getBoundingClientRect().top ?? 0
  drag('dragstart', card(P3)?.el, 0)
  await sleep(100)
  drag('dragover', card(P2)?.el, top + 8)
  await sleep(100)
  drag('drop', card(P2)?.el, top + 8)
  drag('dragend', card(P3)?.el, top + 8)
  log['a card dragged onto the first: first, ⌥⌘1'] = await waitFor(
    () => order() === `${P3} ${P2} ${P1}` && card(P3)?.text.includes('⌥⌘1'),
    2000
  )

  /* ---------- a digit, ☆, esc ---------- */

  click(row(P4)?.querySelector('[data-pages-star]'))
  log['☆ on a page changed lately: the next card, ⌥⌘4'] = await waitFor(
    () => order() === `${P3} ${P2} ${P1} ${P4}` && card(P4)?.text.includes('⌥⌘4') && !row(P4),
    2000
  )
  press('2', bar(), { code: 'Digit2' })
  log['2 in the bar: the page with ⌥⌘2 in front, the bar put back'] = await waitFor(() => shown() === P2 && !bar(), 3000)
  alt(6)
  await waitFor(() => Boolean(bar()), 2000)
  press('Escape', bar())
  log['esc puts it back'] = await waitFor(() => !bar(), 2000)

  /* ---------- the strip ---------- */

  alt(6)
  await waitFor(() => Boolean(bar()), 2000)
  click(bar()?.querySelector('[data-pages-action="pin"]'))
  log['pinned: the strip at the edge'] = await waitFor(() => Boolean(strip()), 2000)
  const s = strip()?.getBoundingClientRect()
  log['…at the window’s right'] = Boolean(s) && window.innerWidth - s.right < 20 && s.width < 60
  log['…a tile per page, in order'] =
    tiles().map((t) => t.getAttribute('data-pages-tile')).join(' ') === `${P3} ${P2} ${P1} ${P4}`
  press('Escape', bar())
  await waitFor(() => !bar(), 2000)
  log['the strip stays with the bar put back'] = Boolean(strip())
  log['the tile of the page in front ringed'] = tile(P2)?.getAttribute('data-on') === '1'
  click(tile(P1))
  log['a click on a tile: its page in front'] = await waitFor(() => shown() === P1 && tile(P1)?.getAttribute('data-on') === '1', 3000)
  alt(4, true)
  await waitFor(() => shown() === P4, 6000)
  click(link(P5))
  await waitFor(() => shown() === P5, 8000)
  log['a page no star keeps: ☆ under the tiles'] = await waitFor(
    () => strip()?.querySelector('[data-pages-strip-star]')?.getAttribute('data-pages-strip-star') === P5,
    2000
  )
  click(strip()?.querySelector('[data-pages-strip-star]'))
  log['…which keeps it: its tile, last'] = await waitFor(
    () => tiles().map((t) => t.getAttribute('data-pages-tile')).join(' ') === `${P3} ${P2} ${P1} ${P4} ${P5}` && !strip()?.querySelector('[data-pages-strip-star]'),
    2000
  )
  log['the five kept standing behind their tabs'] =
    (pane(1)?.querySelectorAll('[data-artifact-kept] iframe').length ?? 0) >= 5

  alt(3)
  log['⌥3: the whole window, the strip still there'] = await waitFor(() => whole() && Boolean(strip()), 3000)
  click(tile(P3))
  log['a tile then: its page in front, the window still the pane’s'] = await waitFor(() => shown() === P3 && whole(), 3000)

  await pressPage()
  await typed('alt+6')
  log['⌥6 typed in a page: the bar out'] = await waitFor(() => Boolean(bar()), 3000)
  press('Escape', bar())
  await waitFor(() => !bar(), 2000)
  alt(3)
  await waitFor(() => !whole(), 3000)

  /* ---------- kept ---------- */

  const st = await state()
  log['the order kept in the stars'] = (st.marks ?? []).filter((m) => m.endsWith('.html')).join(' ') === `${P3} ${P2} ${P1} ${P4} ${P5}`
  log['the strip kept'] = st.pagesStrip === true
  click(document.querySelector('[data-pages-button]'))
  await waitFor(() => Boolean(bar()), 2000)
  click(bar()?.querySelector('[data-pages-action="pin"]'))
  log['unpinned from the bar: the strip gone, and kept so'] =
    (await waitFor(() => !strip(), 2000)) && (await waitFor(async () => (await state()).pagesStrip === false, 3000))
  press('Escape', bar())

  log.pass = Object.values(log).every((v) => v === true)
  return log
})()
