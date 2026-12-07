// A NOTE HANDS ON ITS LINK FROM A RIGHT-CLICK, WHEREVER IT SHOWS.
//
// Asked for as "Copy link to this note" on a right-click — on a tab, on a link
// to a note — copying where the note's file is. So every menu a note opens
// offers it: a tab's, a rail row's, a link's in READ and in WRITE (which had no
// menu at all: a right-click on a link while writing did nothing). It copies
// the file, whole: the vault's folder and the note's path in it. A second row
// copies the [[link]] the editor's [[ would write — the bare name when that
// lands on this very note, the path when a name two folders share would land
// on the other one, and the title after a bar when it is not the name — and
// whatever it copies has to land back on the note it was copied from. The row
// says Copied, then the menu goes. A path to any other file, from its own
// menu, copies where it was found.
//
// The clipboard is recorded on the way through, as copy-block.js does: a
// driven window is not always the front one, and a background document may
// not write to the clipboard at all. Rows are found by their data attributes,
// so the same run holds in German (`--seed '{"language":"de"}'`).
//
// Ends with a note's menu open, for the capture. Seeds its own notes through
// the app's IPC. Run against a throwaway LANES_VAULT and LANES_STATE. See
// checks/README.md.
;(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const pane = (i) => document.querySelector(`[data-pane="${i}"]`)
  const key = (k, extra = {}) =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key: k, metaKey: true, bubbles: true, ...extra }))
  const click = (el) => el && el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  const press = (el) => el && el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
  const rightClick = (el) => {
    if (!el) return false
    const r = el.getBoundingClientRect()
    el.dispatchEvent(
      new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        button: 2,
        clientX: r.left + Math.min(12, r.width / 2),
        clientY: r.top + r.height / 2
      })
    )
    return true
  }
  const waitFor = async (get, tries = 40, ms = 100) => {
    for (let i = 0; i < tries; i++) {
      const v = await get()
      if (v) return v
      await sleep(ms)
    }
    return get()
  }
  const log = {}
  await sleep(2500)

  /* ---------- the clipboard, recorded on the way through ---------- */

  const handed = []
  const clip = navigator.clipboard
  const realWrite = clip.writeText.bind(clip)
  clip.writeText = (text) => {
    handed.push(text)
    return realWrite(text).catch((e) => {
      log.clipboardRefused = String(e?.message ?? e)
    })
  }
  const last = () => handed[handed.length - 1]

  const vault = (await window.lanes.bootstrap()).vault
  log.vault = vault
  const whole = (p) => `${vault.replace(/\/+$/, '')}/${p}`
  const bare = (p) => p.replace(/\.md$/, '').split('/').pop()
  const inner = (link) => (/^\[\[([^|\]]+)(?:\|[^\]]*)?\]\]$/.exec(link ?? '') ?? [])[1] ?? null

  /* ---------- the notes ---------- */

  const stamp = Date.now().toString(36)
  const seed = async (title, into, body) => {
    const made = await window.lanes.noteCreate(title, into)
    await window.lanes.noteWrite(made.path, body ?? `# ${title}\n\nA note to link to.\n`)
    return made.path
  }
  const TARGET_TITLE = `Link target ${stamp}`
  const TARGET = await seed(TARGET_TITLE, 'projects')
  // One name, two folders: a bare [[name]] can land on only one of them.
  const TWIN_TITLE = `Twin ${stamp}`
  const TWIN = await seed(TWIN_TITLE, 'projects')
  const TWIN2 = await seed(TWIN_TITLE, 'reading')
  const FROM_TITLE = `Pointing ${stamp}`
  const FROM = await seed(
    FROM_TITLE,
    'projects',
    `# ${FROM_TITLE}\n\nA first line, for the caret.\n\nSee [[${bare(TARGET)}]], and the folder \`projects/garden/\`.\n\nThe twins: [[${TWIN.replace(/\.md$/, '')}]] and [[${TWIN2.replace(/\.md$/, '')}]].\n`
  )
  log.seeded = { TARGET, TWIN, TWIN2, FROM }
  log.twinsShareAName = bare(TWIN) === bare(TWIN2) && TWIN !== TWIN2
  await waitFor(async () => (await window.lanes.resolveLink(`reading/${bare(TWIN2)}`)) === TWIN2, 40, 150)

  /** Opens a note by the palette, picking its own row — not an offer a typed name also makes. */
  const open = async (path, title) => {
    key('k')
    const box = await waitFor(() => document.querySelector('[data-palette-input]'))
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(box, title)
    box.dispatchEvent(new Event('input', { bubbles: true }))
    const row = await waitFor(() => document.querySelector(`.pal-row[data-pal-id="${CSS.escape(path)}"]`), 80)
    log[`opened ${path}`] = Boolean(row)
    click(row)
    await waitFor(() => onTab()?.dataset.tabKey?.includes(path) || onTab()?.textContent?.includes(title), 30)
    await sleep(900)
  }
  const onTab = () => pane(1)?.querySelector('[data-tab-on="1"]')

  /* ---------- a tab ---------- */

  const tabRow = (as) => document.querySelector(`[data-tab-copy="${as}"]`)
  const tabMenuOpen = () => Boolean(document.querySelector('[data-tab-menu-item]'))
  /** Right-click the tab in front, press one copy row, and say what happened. */
  const fromTab = async (as) => {
    rightClick(onTab())
    const row = await waitFor(() => tabRow(as), 20)
    if (!row) return { row: false }
    const before = handed.length
    press(row)
    await sleep(250)
    const said = tabRow(as)?.dataset.copied === '1'
    const text = handed.length > before ? last() : null
    await sleep(900)
    return { row: true, said, text, closed: !tabMenuOpen() }
  }

  await open(TARGET, TARGET_TITLE)
  log.targetTab = onTab()?.textContent?.trim()
  log.tabPath = await fromTab('path')
  log.tabCopiesTheFile = log.tabPath.text === whole(TARGET)
  log.tabSaysCopiedThenGoes = Boolean(log.tabPath.said && log.tabPath.closed)
  log.tabLink = await fromTab('link')
  log.wantLink = `[[${bare(TARGET)}|${TARGET_TITLE}]]`
  log.tabCopiesTheLink = log.tabLink.text === log.wantLink

  /* ---------- a rail row ---------- */

  const ctxRow = (as) => document.querySelector(`[data-ctx-menu] [data-ctx-copy="${as}"]`)
  const ctxOpen = () => Boolean(document.querySelector('[data-ctx-menu]'))
  /** Press one copy row of the note menu that is open, and say what happened. */
  const fromCtx = async (as) => {
    const row = await waitFor(() => ctxRow(as), 20)
    if (!row) return { row: false }
    const before = handed.length
    click(row)
    await sleep(250)
    const said = ctxRow(as)?.dataset.copied === '1'
    const text = handed.length > before ? last() : null
    await sleep(900)
    return { row: true, said, text, closed: !ctxOpen() }
  }

  const railRow =
    document.querySelector(`[data-rail-row="note"][data-rail-id="${TARGET}"]`) ??
    document.querySelector('[data-rail-row="note"][data-rail-id]')
  const railId = railRow?.getAttribute('data-rail-id')
  log.railId = railId
  rightClick(railRow)
  log.railPath = await fromCtx('path')
  log.railCopiesTheFile = Boolean(railId) && log.railPath.text === whole(railId)
  log.railSaysCopiedThenGoes = Boolean(log.railPath.said && log.railPath.closed)

  /* ---------- a link to a note, in READ ---------- */

  await open(FROM, FROM_TITLE)
  const mode = (m) => pane(1)?.querySelector(`[data-mode="${m}"]`)
  if (mode('READ')?.dataset.on !== '1') click(mode('READ'))
  const readWiki = (target) => pane(1)?.querySelector(`[data-wiki="${target}"]:not(.cm-md-wiki)`)
  const readLink = await waitFor(() => readWiki(bare(TARGET)), 40)
  log.readLinkFound = Boolean(readLink)
  rightClick(readLink)
  await waitFor(() => ctxOpen(), 30)
  // The note's menu, named for this note: by its title, or by the name the
  // link gave it while the index has yet to read the new note's heading.
  const head = document.querySelector('[data-ctx-menu]')?.firstElementChild?.textContent ?? ''
  log.readMenuHead = head
  log.readMenuIsTheNotes = head.includes(TARGET_TITLE) || head.includes(bare(TARGET))
  log.readPath = await fromCtx('path')
  log.readLinkCopiesTheFile = log.readPath.text === whole(TARGET)

  // The twins: each one's link lands on that one, and the one the bare name
  // does not reach is written by its path.
  const twinLinks = {}
  for (const path of [TWIN, TWIN2]) {
    rightClick(readWiki(path.replace(/\.md$/, '')))
    await waitFor(() => ctxOpen(), 30)
    const got = await fromCtx('link')
    twinLinks[path] = {
      text: got.text,
      lands: got.text ? await window.lanes.resolveLink(inner(got.text)) : null
    }
  }
  log.twinLinks = twinLinks
  log.eachTwinLinkLandsOnIt = [TWIN, TWIN2].every((p) => twinLinks[p].lands === p)
  log.aTwinIsWrittenByItsPath = [TWIN, TWIN2].some((p) => inner(twinLinks[p].text) === p.replace(/\.md$/, ''))

  // A path to a folder, in backticks: its own menu, and where it was found.
  const folderCode = await waitFor(() => pane(1)?.querySelector('[data-path-code="projects/garden/"]'), 20)
  rightClick(folderCode)
  const fileMenu = await waitFor(() => document.querySelector('[data-file-menu]'), 30)
  const found = await window.lanes.locate('projects/garden/', FROM)
  // The place's last row: Open, Show in Finder, Copy path.
  const placeRows = fileMenu ? [...fileMenu.querySelectorAll('[data-file-place] [data-file-item]')] : []
  const before = handed.length
  click(placeRows[placeRows.length - 1])
  await sleep(250)
  log.folderRows = placeRows.length
  log.folderHanded = handed.length > before ? last() : null
  log.folderWant = found.found[0]?.path ?? null
  log.folderCopiesWhereItWasFound = Boolean(log.folderWant) && log.folderHanded === log.folderWant
  await sleep(900)
  log.folderMenuGoes = !document.querySelector('[data-file-menu]')

  /* ---------- the same link, in WRITE ---------- */

  // No menu left standing from before, so the one that opens is the editor's.
  if (ctxOpen()) click(document.querySelector('[data-ctx-menu]')?.parentElement)
  click(mode('WRITE'))
  const writeLink = await waitFor(() => pane(1)?.querySelector(`.cm-content [data-wiki="${bare(TARGET)}"]`), 40)
  log.writeLinkFound = Boolean(writeLink)
  log.noMenuBeforeWrite = !ctxOpen()
  rightClick(writeLink)
  await waitFor(() => ctxOpen(), 30)
  log.writeOpensTheMenu = ctxOpen()
  log.writeLink = await fromCtx('link')
  log.writeLinkCopiesTheLink = log.writeLink.text === log.wantLink

  /* ---------- left open, for the capture ---------- */

  click(mode('READ'))
  const shown = await waitFor(() => readWiki(bare(TARGET)), 30)
  rightClick(shown)
  await waitFor(() => ctxOpen(), 30)

  log.handed = handed
  log.pass = Boolean(
    log.tabCopiesTheFile &&
      log.tabSaysCopiedThenGoes &&
      log.tabCopiesTheLink &&
      log.twinsShareAName &&
      log.eachTwinLinkLandsOnIt &&
      log.aTwinIsWrittenByItsPath &&
      log.railCopiesTheFile &&
      log.railSaysCopiedThenGoes &&
      log.readLinkFound &&
      log.readMenuIsTheNotes &&
      log.readLinkCopiesTheFile &&
      log.folderCopiesWhereItWasFound &&
      log.folderMenuGoes &&
      log.noMenuBeforeWrite &&
      log.writeOpensTheMenu &&
      log.writeLinkCopiesTheLink
  )
  return log
})()
