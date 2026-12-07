// A LINK TO A DOCUMENT OPENS THE DOCUMENT — wherever on this Mac it is.
//
// Claude ends a turn on the document it made: a letter, as a PDF and a Word
// file, in a Dropbox folder beside the vault — `Kündigung Gartenparzelle
// 12 2026-12-02.pdf` — linked by its path. A click on that link only ever
// looked in the vault, so it said `not in the vault`; a right-click read a
// path with a space in it as words, and said it was nowhere on this Mac. A link to a file that WAS in the vault only showed
// it in the Finder.
//
// Held in the fixture's thread (checks/thread-fixture.mjs), where the letter
// sits in a folder beside the vault and is linked every way Claude links one:
//
// - by its whole path, percent-encoded; as a `file://` address; its folder,
//   from the vault's own, up and over; a file in the vault whose name has
//   spaces and a pair of parentheses; a markdown file outside the vault, in
//   angle brackets; a vault path on the reply's last line. A click on each
//   opens it — and says nothing, since it went somewhere. What opened, and
//   that nothing else did, is read after the run from main's open log
//   (`LANES_OPEN_LOG`, checks/open-log.mjs): nothing is really opened.
// - one that is not there says `not found on this Mac`, and opens nothing.
// - a right-click on the letter's link, on its path in backticks, on the
//   outside markdown file and on the folder finds each in the one place it is,
//   with Open and Show in Finder; on the one not there, says so.
//
// Wants the thread fixture and LANES_OPEN_LOG (manifest.json).
;(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const pane = (i) => document.querySelector(`[data-pane="${i}"]`)
  const LETTER = 'Kündigung Gartenparzelle 12 2026-12-02'
  const byText = (sel, text) => [...(pane(0)?.querySelectorAll(sel) ?? [])].find((e) => e.textContent === text)
  const fileLink = (text) => byText('[data-file-link]', text)
  const click = (el, mods = {}) =>
    el?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: 200, clientY: 200, ...mods }))
  const rightClick = (el) => {
    if (!el) return false
    const r = el.getBoundingClientRect()
    el.dispatchEvent(
      new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        button: 2,
        clientX: r.left + r.width / 2,
        clientY: r.top + r.height / 2
      })
    )
    return true
  }
  const nowhere = (el) => el?.querySelector('[data-link-nowhere]')?.textContent ?? ''
  const fileMenu = () => document.querySelector('[data-file-menu]')
  /** What the open file menu says, then closes it. */
  const readMenu = async () => {
    for (let i = 0; i < 30 && !fileMenu(); i++) await sleep(100)
    const m = fileMenu()
    if (!m) return null
    const out = {
      kind: m.firstElementChild?.firstElementChild?.textContent?.trim(),
      places: [...m.querySelectorAll('[data-file-place]')].map((p) => ({
        path: p.dataset.filePlace,
        items: [...p.querySelectorAll('[data-file-item]')].map((x) => x.textContent.trim())
      })),
      none: Boolean(m.querySelector('[data-file-none]'))
    }
    m.parentElement?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await sleep(250)
    return out
  }
  const onePlace = (m, kind, end) =>
    Boolean(m) &&
    m.kind === kind &&
    m.places.length === 1 &&
    m.places[0].path.endsWith(end) &&
    m.places[0].items.includes('Open') &&
    m.places[0].items.includes('Show in Finder')
  const log = {}
  await sleep(2000)
  for (let i = 0; i < 50 && !fileLink(`${LETTER}.pdf`); i++) await sleep(150)
  log.threadUp = Boolean(fileLink(`${LETTER}.pdf`))
  if (!log.threadUp) return { ...log, pass: false }
  pane(0)?.querySelector('[data-file-link]')?.scrollIntoView({ block: 'center' })
  await sleep(300)

  /* ---------- a click opens it, wherever it is ---------- */

  // In this order: open-log.mjs reads them back in it.
  const opened = [
    ['letterPdf', fileLink(`${LETTER}.pdf`)],
    ['letterDocx', fileLink('the Word file')],
    ['itsFolder', fileLink('its folder')],
    ['spacedInVault', fileLink('Expense form (1).xlsx')],
    ['outsideMarkdown', byText('[data-wiki]', 'the bed plan')],
    ['vaultPathInProse', byText('[data-file-link]', 'notes/sheet.xlsx')]
  ]
  for (const [name, el] of opened) {
    log[`${name}IsALink`] = Boolean(el)
    click(el)
    await sleep(1500)
    log[`${name}SaysNothing`] = Boolean(el) && !nowhere(el)
  }
  log.outsideMarkdownIsANoteAddress = byText('[data-wiki]', 'the bed plan')?.dataset.address === '1'

  const gone = fileLink('the old letter')
  click(gone)
  for (let i = 0; i < 30 && !nowhere(gone); i++) await sleep(100)
  log.goneSays = nowhere(gone)
  log.goneSaysNotOnThisMac = log.goneSays === 'not found on this Mac'

  /* ---------- a right-click finds it ---------- */

  rightClick(fileLink(`${LETTER}.pdf`))
  log.letterMenu = await readMenu()
  log.letterMenuOnePlace = onePlace(log.letterMenu, 'FILE', `/Verein/${LETTER}.pdf`)

  rightClick(pane(0)?.querySelector(`[data-path-code$="/Verein/${LETTER}.pdf"]`))
  log.codeMenu = await readMenu()
  log.codeMenuOnePlace = onePlace(log.codeMenu, 'FILE', `/Verein/${LETTER}.pdf`)

  rightClick(byText('[data-wiki]', 'the bed plan'))
  log.markdownMenu = await readMenu()
  log.markdownMenuOnePlace = onePlace(log.markdownMenu, 'FILE', '/bed plan.md')

  rightClick(fileLink('its folder'))
  log.folderMenu = await readMenu()
  log.folderMenuOnePlace = onePlace(log.folderMenu, 'FOLDER', '/Verein')

  rightClick(gone)
  log.goneMenu = await readMenu()
  log.goneMenuSaysNone = Boolean(log.goneMenu?.none) && !log.goneMenu.places.length

  log.pass = Boolean(
    log.threadUp &&
      opened.every(([name]) => log[`${name}IsALink`] && log[`${name}SaysNothing`]) &&
      log.outsideMarkdownIsANoteAddress &&
      log.goneSaysNotOnThisMac &&
      log.letterMenuOnePlace &&
      log.codeMenuOnePlace &&
      log.markdownMenuOnePlace &&
      log.folderMenuOnePlace &&
      log.goneMenuSaysNone
  )
  return log
})()
