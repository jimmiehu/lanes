// THE HEAD IN ONE LINE, AND THE BARS FOLDED AWAY (⌥0).
//
// Simon, 9 Dec 2026: with a page on the right there were six rows above it —
// the top bar with its search, the tab row, ARTIFACT and its folder, the
// title, *updated …*, and *comment · show in Finder · open as text* — before
// the page itself began. Too much, and he wanted a way to have nearly all of
// it gone without giving the page the whole window, so the thread pane can
// still come in beside it.
//
// Held here:
//
//  - AN ARTIFACT'S HEAD IS ONE LINE: its kind, its folder, *updated …* and at
//    the line's end comment, show in Finder and open as text — no title (the
//    tab says it, and the page). The page starts under that one line.
//  - A THREAD'S (AND A NOTE'S) META SITS ON THE KIND'S LINE, above the title,
//    not on a line of its own under it — and is still the details' disclosure.
//  - ⌥0 FOLDS THE BARS AWAY: no top bar, no head in either pane, the page
//    right under its tab row; every tab row ends with the sign that brings
//    them back, and a ▾ that brings that pane's head back for a while (and
//    puts it away again). A thread scrolled down draws no compact bar.
//  - THE THREAD PANE STILL COMES AND GOES: ⌥2 puts it away and brings it
//    back, the bars still folded.
//  - THE WINDOW'S OWN BUTTONS: with the top bar gone, the rail starts a strip
//    lower, and with the rail away the leftmost tab row starts past them.
//  - ⌥0 WITH THE CARET IN THE PAGE folds and unfolds them too.
//  - A NOTE KEEPS ITS TITLE, and in WRITE the title is still the field you
//    type into; its writing bar goes. Kept in the state file.
//  - HOW LONG A NOTE IS: its meta says words and characters, its details
//    words, characters, without spaces and reading time, and what is
//    selected is counted in its writing bar.
//
// Wants the `artifact` stand-in CLI and the sample vault. Red before: six
// rows, no ⌥0, no characters anywhere.
;(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const pane = (i) => document.querySelector(`[data-pane="${i}"]`)
  const key = (k, extra = {}) =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key: k, metaKey: true, bubbles: true, cancelable: true, ...extra }))
  const alt = (d) =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key: d === '0' ? 'º' : d, code: `Digit${d}`, altKey: true, bubbles: true, cancelable: true }))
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
  const openByName = async (name) => {
    key('k')
    await sleep(600)
    const input = document.querySelector('[data-palette-input]')
    if (!input) return false
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, name)
    input.dispatchEvent(new Event('input', { bubbles: true }))
    for (let i = 0; i < 40; i++) {
      const on = document.querySelector('.pal-row[data-pal-on="1"]')
      if ((on?.textContent ?? '').toLowerCase().includes(name.toLowerCase())) break
      await sleep(100)
    }
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await sleep(1800)
    return true
  }
  const slimSaved = async () => Boolean((await window.lanes.bootstrap()).state.slimBars)
  const topBar = () => Boolean(document.querySelector('[data-topbar="1"]'))
  const row = (i) => pane(i)?.querySelector('[data-tabrow="1"]') ?? null
  const frame = () => pane(1)?.querySelector('iframe[data-artifact-frame]') ?? null
  const head = (i) => pane(i)?.querySelector('[data-head="1"]') ?? null
  const box = (el) => el?.getBoundingClientRect() ?? null
  const frameTop = () => Math.round(box(frame())?.top ?? -1)
  const rowBottom = (i) => Math.round(box(row(i))?.bottom ?? -1)
  const sign = (i, what) => pane(i)?.querySelector(`[data-${what}-sign]`) ?? null
  /** The compact bar, as head.js finds it. */
  const barShown = (i) =>
    [...(pane(i)?.querySelectorAll('div') ?? [])].some((d) => d.style.position === 'absolute' && d.style.zIndex === '6')
  const page =
    '<!doctype html><html><head><meta charset="utf-8"><title>Weekly board</title></head><body style="margin:0;padding:24px"><h1>Weekly board</h1>' +
    Array.from({ length: 30 }, (_, i) => `<p>Row ${i + 1}</p>`).join('') +
    '</body></html>'
  const pressPage = async () => {
    const r = box(frame())
    if (!r) return false
    console.log(`lanes-check:press ${Math.round(r.left + r.width / 2)} ${Math.round(r.top + r.height - 40)}`)
    return waitFor(() => document.activeElement === frame(), 3000)
  }
  const typed = async (k) => {
    console.log(`lanes-check:key ${k}`)
    await sleep(400)
  }

  const log = {}
  await sleep(2000)
  log.startsWithTheBars = topBar() && !(await slimSaved())

  key('t')
  await sleep(600)
  await send(['A page: [the board](file:slim/board.html).', '<<write slim/board.html', page, '>>'].join('\n'))
  const link = () => pane(0)?.querySelector('[data-artifact-link="slim/board.html"]')
  log.linkDrawn = await waitFor(() => Boolean(link()))
  if (!log.linkDrawn) return JSON.stringify({ ...log, pass: false })
  click(link())
  log.pageOpened = await waitFor(() => Boolean(frame()) && Boolean(head(1)), 10000)
  await sleep(900)

  /* ---------- the head, one line ---------- */

  const h1 = box(head(1))
  log['an artifact head is one line'] = Boolean(h1) && h1.height <= 26
  const words = (head(1)?.innerText ?? '').replace(/\s+/g, ' ')
  log['it says the kind and when it changed'] = /ARTIFACT/.test(words) && /updated/.test(words)
  log['it draws no title: the tab and the page say it'] = !/Weekly board/.test(words)
  const onLine = (mark) => {
    const el = pane(1)?.querySelector(`[data-artifact-action="${mark}"]`)
    const r = box(el)
    return Boolean(r) && Boolean(h1) && r.top >= h1.top - 2 && r.bottom <= h1.bottom + 2
  }
  log['comment, show in Finder, open as text are on that line'] = onLine('comment') && onLine('reveal') && onLine('source')
  log.rowsAbovePage = frameTop() - rowBottom(1)
  log['the page starts under that line'] = log.rowsAbovePage > 0 && log.rowsAbovePage <= 44

  const threadMeta = box(pane(0)?.querySelector('[data-meta="1"]'))
  const threadHead = box(head(0))
  // The thread scrolls to its live edge; its head is at the top of it.
  const scroller0 = pane(0)?.querySelector('[data-find-scope]')
  if (scroller0) {
    scroller0.scrollTop = 0
    await sleep(500)
  }
  const tm = box(pane(0)?.querySelector('[data-meta="1"]'))
  const th = box(head(0))
  log["a thread's meta is on its kind's line, above the title"] =
    Boolean(tm) && Boolean(th) && Boolean(threadMeta) && Boolean(threadHead) && tm.top - th.top <= 6
  click(pane(0)?.querySelector('[data-meta="1"]'))
  await sleep(500)
  log['and still opens the details'] = /Model|Turns|Lane/.test(pane(0)?.innerText ?? '')
  click(pane(0)?.querySelector('[data-meta="1"]'))
  await sleep(300)

  /* ---------- ⌥0: the bars folded away ---------- */

  log['every tab row offers to fold the bars'] = sign(0, 'slim')?.dataset.slimSign === 'off' && sign(1, 'slim')?.dataset.slimSign === 'off'
  log['no ▾ while the bars are out'] = !sign(0, 'peek') && !sign(1, 'peek')
  alt('0')
  await sleep(900)
  log['⌥0: no top bar'] = !topBar()
  log['no head in the page pane'] = !head(1)
  log['no head in the thread pane'] = !head(0)
  log['the page right under its tab row'] = Math.abs(frameTop() - rowBottom(1)) <= 2
  log['both panes still there'] = Boolean(pane(0)) && Boolean(pane(1))
  log['the signs say folded, and offer the head'] =
    sign(0, 'slim')?.dataset.slimSign === 'on' && sign(1, 'slim')?.dataset.slimSign === 'on' && Boolean(sign(0, 'peek')) && Boolean(sign(1, 'peek'))
  log['kept in the state file'] = await waitFor(slimSaved, 3000)
  if (scroller0) {
    scroller0.scrollTop = scroller0.scrollHeight
    await sleep(800)
  }
  log['a thread scrolled down draws no compact bar'] = !barShown(0)

  // The ▾: this pane's head, for a while.
  click(sign(1, 'peek'))
  await sleep(600)
  log['▾ brings the page pane its head back'] = Boolean(head(1)) && frameTop() - rowBottom(1) > 10 && sign(1, 'peek')?.dataset.peekSign === 'on'
  log['and only that pane'] = !head(0) && !topBar()
  click(sign(1, 'peek'))
  await sleep(600)
  log['▾ again puts it away'] = !head(1) && Math.abs(frameTop() - rowBottom(1)) <= 2

  /* ---------- the thread pane still comes and goes ---------- */

  // The page's pane is the one you are in: ⌥2 leaves it, and puts the thread pane away.
  click(pane(1))
  await sleep(300)
  alt('2')
  await sleep(1200)
  const alone = !pane(0) && Boolean(pane(1))
  alt('2')
  await sleep(1200)
  log['⌥2 puts the thread pane away and brings it back, bars still folded'] = alone && Boolean(pane(0)) && Boolean(pane(1)) && !topBar() && !head(1)

  /* ---------- clear of the window's own buttons ---------- */

  const shell = () => document.querySelector('[data-rail-shell]')
  log.railTop = Math.round(box(shell())?.top ?? -1)
  log['the rail starts a strip lower'] = shell()?.dataset.railShell === 'open' && log.railTop >= 38
  alt('1')
  await sleep(900)
  const firstTab = box(row(0)?.querySelector('[data-tab="1"]'))
  log.firstTabLeft = Math.round(firstTab?.left ?? -1)
  log['with the rail away the leftmost tab row starts past them'] = shell()?.dataset.railShell === 'shut' && log.firstTabLeft >= 83
  const rightTab = box(row(1)?.querySelector('[data-tab="1"]'))
  log['the pane beside it is not pushed'] = Boolean(rightTab) && rightTab.left - box(pane(1)).left < 80
  alt('1')
  await sleep(900)

  /* ---------- ⌥0 with the caret in the page ---------- */

  log.pagePressed = await pressPage()
  await typed('alt+0')
  log['⌥0 in the page brings the bars back'] = await waitFor(() => topBar() && Boolean(head(1)), 3000)
  await pressPage()
  await typed('alt+0')
  log['and folds them again'] = await waitFor(() => !topBar() && !head(1), 3000)

  /* ---------- a note keeps its title ---------- */

  pane(0)?.click()
  await openByName('Everything a note can hold')
  const noteOn = await waitFor(() => Boolean(pane(1)?.querySelector('[data-head-bare="1"]')), 6000)
  const bareText = pane(1)?.querySelector('[data-head-bare="1"]')?.innerText ?? ''
  log['a note keeps its title alone'] = noteOn && /Everything a note can hold/.test(bareText) && !/NOTE/.test(bareText) && !/words/.test(bareText)
  log['and no writing bar'] = !pane(1)?.querySelector('[data-writing-bar="1"]')
  key('e')
  await sleep(1200)
  log['in WRITE its title is still the field'] = Boolean(pane(1)?.querySelector('[data-note-title="1"]')) && Boolean(pane(1)?.querySelector('.cm-content'))

  /* ---------- the bars back ---------- */

  alt('0')
  await sleep(900)
  log['⌥0 again: the bars back'] =
    topBar() && Boolean(pane(1)?.querySelector('[data-writing-bar="1"]')) && Boolean(pane(1)?.querySelector('[data-meta="1"]')) && !(await slimSaved())

  /* ---------- how long a note is ---------- */

  const meta = pane(1)?.querySelector('[data-meta="1"]')?.innerText ?? ''
  log.meta = meta
  log['its meta says words and characters'] = /[\d,]+ words · [\d,]+ characters/.test(meta)
  click(pane(1)?.querySelector('[data-meta="1"]'))
  await sleep(600)
  const fact = (label) => pane(1)?.querySelector(`[data-fact="${label}"]`)?.children[1]?.textContent?.trim() ?? null
  log.facts = { words: fact('Words'), chars: fact('Characters'), solid: fact('Without spaces'), read: fact('Reading time') }
  const num = (s) => Number(String(s ?? '').replace(/[^\d]/g, ''))
  log['its details count words, characters, without spaces and reading time'] =
    num(log.facts.words) > 0 && num(log.facts.chars) > num(log.facts.solid) && num(log.facts.solid) > 0 && /min/.test(log.facts.read ?? '')
  log['the same words as its meta'] = meta.includes(`${log.facts.words} words`) && meta.includes(`${log.facts.chars} characters`)
  click(pane(1)?.querySelector('[data-meta="1"]'))
  await sleep(300)

  // What is selected, counted.
  const line = [...(pane(1)?.querySelectorAll('.cm-line') ?? [])].find((l) => l.textContent.startsWith('Lanes reads markdown'))
  if (line) {
    const r = document.createRange()
    r.selectNodeContents(line)
    const sel = window.getSelection()
    sel.removeAllRanges()
    sel.addRange(r)
  }
  const counted = () => pane(1)?.querySelector('[data-selection-count]')?.getAttribute('data-selection-count') ?? null
  await waitFor(() => Boolean(counted()), 3000)
  const text = line?.textContent ?? ''
  log.selected = counted()
  log.selectedSays = pane(1)?.querySelector('[data-selection-count]')?.textContent ?? ''
  log['what is selected is counted'] =
    Boolean(line) &&
    log.selected === `${text.split(/[\s#>*_`~[\]()|-]+/).filter(Boolean).length}:${[...text].length}` &&
    /selected/.test(log.selectedSays)

  log.pass = Object.entries(log).every(([k, v]) => typeof v !== 'boolean' || v)
  return JSON.stringify(log, null, 1)
})()
