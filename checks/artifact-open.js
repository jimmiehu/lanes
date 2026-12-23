// AN ARTIFACT OPENS ON THE RIGHT, AND THE THREAD STAYS WHERE IT WAS.
//
// An artifact is an `.html` file in the vault — a page Claude wrote. It opens
// in the note pane, drawn by its own page in a sandboxed frame, by three roads,
// and each leaves the thread it was opened from in front of you, untouched:
//
//  - a link to it — in one of Claude's replies, as a `file:` address or a bare
//    one, or in a note; a link to a page that is not there opens nothing and
//    says so where it stands;
//  - *open* on the Write or Edit tool row that wrote it;
//  - ⌘K, whose ARTIFACTS lists the vault's pages by the titles they give
//    themselves — a page written a moment ago included, once the sweep after
//    the turn has seen it, and ↵ opens it the moment its row is drawn: the
//    list can change under an open palette, and ↵ acts on the list drawn.
//
// Each time the pane's head says ARTIFACT and the page's `<title>`, the frame
// is sandboxed `allow-scripts allow-popups` and nothing more, and the page
// really is in it: its agent says hello from inside the frame, with the title.
// The tab row's end offers reload and the whole window (checks/artifact-full.js
// and artifact-window.js hold what they do), the line under the head show in
// Finder and open as text; the details say its folder, file, and when it was
// made and written; the tab's menu offers pin, show in Finder, close, a star
// and the header to hide, and no rename;
// and a tab closed comes back with ⇧⌘T.
//
// Wants the `artifact` stand-in CLI, which writes the pages a message asks for
// behind Write and Edit tool rows (see checks/README.md), the sample vault,
// and a fresh state. Red before: there were no artifacts — the link was a file
// shown in the Finder, the row had nothing to open, ⌘K had no such list.
;(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const pane = (i) => document.querySelector(`[data-pane="${i}"]`)
  const key = (k, extra = {}) =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key: k, metaKey: true, bubbles: true, cancelable: true, ...extra }))
  const press = (k, on = window) => on.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
  const click = (el, mods = {}) => el?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...mods }))
  const waitFor = async (test, ms = 15000) => {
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
  const typeInPalette = async (text) => {
    const input = document.querySelector('[data-palette-input]')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, text)
    input?.dispatchEvent(new Event('input', { bubbles: true }))
  }
  /** What the thread pane is showing: its tab in front, the turns on its page, and where it is scrolled. */
  const thread = () => {
    const tab = pane(0)?.querySelector('[data-tab-on="1"]')
    return {
      key: tab?.dataset.tabKey ?? null,
      turns: pane(0)?.querySelectorAll('[data-msg-role]').length ?? 0,
      top: Math.round(pane(0)?.querySelector('[data-find-scope]')?.scrollTop ?? -1)
    }
  }
  /** The thread pane once it has stopped moving: a turn that just landed is still followed to its end. */
  const settled = async () => {
    let was = thread()
    for (let still = 0, t = 0; still < 600 && t < 5000; t += 100) {
      await sleep(100)
      const now = thread()
      still = now.top === was.top && now.turns === was.turns ? still + 100 : 0
      was = now
    }
    return was
  }
  const shown = () => pane(1)?.querySelector('[data-artifact]')?.getAttribute('data-artifact') ?? null
  const head = () => (pane(1)?.querySelector('[data-head="1"]')?.textContent ?? '').replace(/\s+/g, ' ')
  /** What the tab in front says the page is called — the page's title is the tab's to say, not the head's (9 Dec 2026). */
  const tabSays = () => (pane(1)?.querySelector('[data-tab-on="1"]')?.getAttribute('title') ?? '').replace(/\s+/g, ' ')
  const frame = () => pane(1)?.querySelector('iframe[data-artifact-frame]') ?? null
  const noteTabs = () => pane(1)?.querySelectorAll('[data-tab]').length ?? 0
  /** What the agent in each page on the right last said its title was, by the page's window: the one in
   *  front saying the title is proof the page itself is drawn there — loaded just now, or kept standing
   *  behind another tab and loaded again in the background when its file changed. */
  const hellos = []
  const saidBy = new Map()
  window.addEventListener('message', (e) => {
    if (e.data?.lanes !== 1 || (e.data.type !== 'hello' && e.data.type !== 'title')) return
    if (![...(pane(1)?.querySelectorAll('iframe') ?? [])].some((f) => f.contentWindow === e.source)) return
    saidBy.set(e.source, e.data.title)
    hellos.push(e.data.title)
  })
  const page = (title) =>
    `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title></head><body><h1>${title}</h1><p>A page Claude wrote.</p></body></html>`
  /** Everything an open must be: on the right, drawn, sandboxed, and the thread as it was. */
  const opened = async (path, title, before, tag) => {
    const there = await waitFor(() => shown() === path && tabSays().includes(title) && saidBy.get(frame()?.contentWindow) === title, 10000)
    const f = frame()
    log[`${tag}: on the right`] = there
    log[`${tag}: the head says ARTIFACT`] = head().includes('ARTIFACT')
    log[`${tag}: the frame is sandboxed, scripts and popups only`] = f?.getAttribute('sandbox') === 'allow-scripts allow-popups'
    log[`${tag}: from the vault, through the scheme`] = Boolean(f?.src.startsWith(`lanes-artifact://vault/${path}`))
    const after = thread()
    log[`${tag}: the thread stays where it was`] =
      after.key === before.key && Boolean(after.key) && after.turns === before.turns && Math.abs(after.top - before.top) <= 2
    if (!log[`${tag}: the thread stays where it was`]) log[`${tag}: thread before, after`] = [before, after]
    log[`${tag}: its tab is an artifact's`] = Boolean(pane(1)?.querySelector('[data-tab-on="1"] [data-tab-kind="artifact"]'))
  }
  const log = {}
  await sleep(2000)

  // A new thread to work in.
  key('t')
  await sleep(600)

  /* ---------- a link in a reply ---------- */

  log.sent = await send(
    [
      'The plan is in [the bed plan](file:artifacts/beds.html); [the old one](artifacts/missing.html) is gone.',
      '<<write artifacts/beds.html',
      page('Bed plan'),
      '>>'
    ].join('\n')
  )
  const link = (p) => pane(0)?.querySelector(`[data-artifact-link="${p}"]`)
  log.linkDrawn = await waitFor(() => Boolean(link('artifacts/beds.html')))
  // No link to an artifact, no artifacts: nothing below has anything to open.
  if (!log.linkDrawn) return { ...log, pass: false }
  let before = await settled()
  click(link('artifacts/beds.html'))
  await opened('artifacts/beds.html', 'Bed plan', before, 'link')

  // What the tab offers.
  for (const mark of ['reload', 'whole']) {
    log[`the tab row offers ${mark}`] = Boolean(pane(1)?.querySelector(`[data-tabrow="1"] [data-artifact-action="${mark}"]`))
  }
  for (const mark of ['reveal', 'source']) {
    log[`the line under the head offers ${mark}`] = Boolean(pane(1)?.querySelector(`[data-artifact] [data-artifact-action="${mark}"]`))
  }
  click(pane(1)?.querySelector('[data-meta="1"]'))
  await waitFor(() => Boolean(pane(1)?.querySelector('[data-fact="Edited"]')), 3000)
  const fact = (label) => (pane(1)?.querySelector(`[data-fact="${label}"]`)?.textContent ?? '').replace(/\s+/g, ' ')
  log.detailsSayFolderAndFile = fact('Folder').includes('artifacts') && fact('File').includes('beds.html')
  log.detailsSayWhen = Boolean(fact('Created')) && Boolean(fact('Edited'))
  click(pane(1)?.querySelector('[data-meta="1"]'))
  pane(1)
    ?.querySelector('[data-tab-on="1"]')
    ?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 900, clientY: 120 }))
  await sleep(300)
  const menu = [...document.querySelectorAll('div')].find((d) => d.style.zIndex === '51' && d.style.minWidth === '172px')
  const items = (menu?.innerText ?? '').split('\n').map((s) => s.trim()).filter(Boolean)
  log.menu = items
  log.menuOffersPinFinderClose = ['Pin tab', 'Show in Finder', 'Close'].every((i) => items.includes(i))
  log.menuOffersAStarAndTheHeader = items.includes('Star this page') && items.includes('Hide the header')
  log.menuOffersNoRename = items.length > 0 && !items.some((i) => i.startsWith('Rename'))
  press('Escape')
  await sleep(200)
  if ([...document.querySelectorAll('div')].some((d) => d.style.zIndex === '51' && d.style.minWidth === '172px')) {
    ;[...document.querySelectorAll('div')]
      .find((d) => d.style.zIndex === '50' && d.style.inset === '0px')
      ?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    await sleep(200)
  }

  // A link to a page that is not there: nothing opens, and it says so.
  const tabsNow = noteTabs()
  click(link('artifacts/missing.html'))
  log.missingSaysSo = await waitFor(() => Boolean(link('artifacts/missing.html')?.querySelector('[data-link-nowhere]')), 3000)
  log.missingOpensNothing = noteTabs() === tabsNow && shown() === 'artifacts/beds.html'

  /* ---------- a Write tool row, and an Edit one ---------- */

  await send(['Done.', '<<write artifacts/kitchen.html', page('Kitchen rota'), '>>'].join('\n'))
  const row = (p) => pane(0)?.querySelector(`[data-tool-open="${p}"]`)
  log.writeRowOffersOpen = await waitFor(() => Boolean(row('artifacts/kitchen.html')))
  before = await settled()
  click(row('artifacts/kitchen.html'))
  await opened('artifacts/kitchen.html', 'Kitchen rota', before, 'Write row')

  await send(['Revised.', '<<edit artifacts/beds.html', page('Bed plan, revised'), '>>'].join('\n'))
  const editRow = () =>
    [...(pane(0)?.querySelectorAll('[data-tool-open="artifacts/beds.html"]') ?? [])].find((el) =>
      (el.parentElement?.textContent ?? '').startsWith('Edit')
    )
  log.editRowOffersOpen = await waitFor(() => Boolean(editRow()))
  before = await settled()
  click(editRow())
  await opened('artifacts/beds.html', 'Bed plan, revised', before, 'Edit row')

  /* ---------- ⌘K ---------- */

  await send(['Done.', '<<write artifacts/compost.html', page('Compost bays'), '>>'].join('\n'))
  await waitFor(() => Boolean(row('artifacts/compost.html')))
  before = await settled()
  key('k')
  await sleep(500)
  click(document.querySelector('[data-pal-seg="artifacts"]'))
  await typeInPalette('Compost')
  const listed = () => document.querySelector('.pal-row[data-pal-on="1"][data-pal-kind="artifact"][data-pal-id="artifacts/compost.html"]')
  // Listed once the sweep after the turn has seen it: a moment, not thirty seconds.
  log.listedInPalette = await waitFor(() => Boolean(listed()), 12000)
  log.paletteSaysArtifact = (listed()?.textContent ?? '').includes('ARTIFACT') && (listed()?.textContent ?? '').includes('Compost bays')
  // Pressed the moment the row is there: what is drawn is what ↵ opens.
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
  await opened('artifacts/compost.html', 'Compost bays', before, '⌘K')

  /* ---------- closed, and back with ⇧⌘T ---------- */

  const tabsOpen = noteTabs()
  click(pane(1)?.querySelector('[data-tab-on="1"] [data-x]'))
  log.closed = await waitFor(() => noteTabs() === tabsOpen - 1 && shown() !== 'artifacts/compost.html', 3000)
  before = await settled()
  hellos.length = 0
  key('t', { shiftKey: true })
  await opened('artifacts/compost.html', 'Compost bays', before, '⇧⌘T')

  /* ---------- a link in a note ---------- */

  const stamp = Date.now().toString(36)
  const TITLE = `Artifacts in a note ${stamp}`
  const made = await window.lanes.noteCreate(TITLE, 'notes')
  await window.lanes.noteWrite(made.path, `# ${TITLE}\n\nThe rota is [the kitchen rota](artifacts/kitchen.html).\n`)
  key('k')
  await sleep(500)
  await typeInPalette(TITLE)
  // The note itself, not the offer to make one by that name, which says it too.
  await waitFor(() => {
    const t = (document.querySelector('.pal-row[data-pal-on="1"]')?.textContent ?? '').trim()
    return t.includes(TITLE) && !t.startsWith('+')
  }, 8000)
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
  const noteLink = () => pane(1)?.querySelector('[data-artifact-link="artifacts/kitchen.html"]')
  log.noteLinkDrawn = await waitFor(() => Boolean(noteLink()), 6000)
  before = await settled()
  hellos.length = 0
  click(noteLink())
  await opened('artifacts/kitchen.html', 'Kitchen rota', before, 'a note’s link')

  log.hellos = hellos
  log.pass = Object.entries(log).every(([k, v]) => ['hellos', 'menu'].includes(k) || k.endsWith('before, after') || v === true)
  return log
})()
