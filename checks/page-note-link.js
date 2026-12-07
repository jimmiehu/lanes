// A PAGE'S LINK TO A NOTE SHOWS THE NOTE FIRST, AND THE PAGE STAYS.
//
// A page in the vault links a note the way a dashboard does: a plain
// `<a href="../notes/target-note.md" target="_blank">`, relative to the page's
// own folder, or the same link without a target. A real press on it (made
// through main, `lanes-check:press`) brings the note up in a card over the
// window (NotePeek): its title, its words as READ draws them, read from disk at
// that moment (**bold** drawn bold), and the page still the tab in front under it. Esc puts the card
// away and opens nothing; ✕ too. ↵ — or Open — takes the note to a NEW tab of
// its own on the right, and the page keeps its tab. A note whose name is not ASCII comes up the same way.
// (A ⌘-click asks for a tab and gets one at once: main's setWindowOpenHandler,
// which the press here cannot hold a key for.)
//
// Wants the `artifact` stand-in CLI and the sample vault. Red before: the
// press replaced the page with the note — no card, the page gone from view.
;(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const pane = (i) => document.querySelector(`[data-pane="${i}"]`)
  const key = (k, extra = {}) =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key: k, metaKey: true, bubbles: true, cancelable: true, ...extra }))
  const press = (k, on, extra = {}) => on?.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...extra }))
  const click = (el) => el?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  const waitFor = async (test, ms = 10000) => {
    for (let t = 0; t < ms && !(await test()); t += 100) await sleep(100)
    return Boolean(await test())
  }
  const typeIn = (el, text) => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(el, text)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const send = async (text) => {
    const c = pane(0)?.querySelector('textarea')
    if (!c) return false
    typeIn(c, text)
    await sleep(200)
    press('Enter', c)
    return true
  }
  const frame = () => pane(1)?.querySelector('iframe[data-artifact-frame]') ?? null
  const shown = () => pane(1)?.querySelector('[data-artifact]')?.getAttribute('data-artifact') ?? null
  const right = () => (pane(1)?.textContent ?? '').replace(/\s+/g, ' ')
  const peek = () => document.querySelector('[data-note-peek]')
  const peekText = () => (peek()?.textContent ?? '').replace(/\s+/g, ' ')
  const tabs = () => pane(1)?.querySelectorAll('[data-tab]').length ?? 0
  const PATH = 'daily/board.html'
  const log = {}
  await sleep(2000)

  const a = await window.lanes.noteCreate('Target note', 'notes')
  await window.lanes.noteWrite(a.path, '# Target note\n\nTARGET-BODY-ONE with **bold** words.\n')
  const b = await window.lanes.noteCreate('Brûlée', 'notes')
  await window.lanes.noteWrite(b.path, '# Brûlée\n\nTARGET-BODY-TWO\n')
  const c = await window.lanes.noteCreate('Same frame note', 'notes')
  await window.lanes.noteWrite(c.path, '# Same frame note\n\nTARGET-BODY-THREE\n')
  const rel = (p) => '../' + p.split('/').map(encodeURIComponent).join('/')
  const html =
    `<!doctype html><html><head><meta charset="utf-8"><title>Board</title>` +
    `<style>body{margin:0}a{position:absolute;left:20px;width:240px;height:40px;display:block;background:#eee}</style></head><body>` +
    `<a id="one" style="top:20px" href="${rel(a.path)}" target="_blank" rel="noopener">blank</a>` +
    `<a id="two" style="top:80px" href="${rel(c.path)}">same frame</a>` +
    `<a id="three" style="top:140px" href="../${b.path}" target="_blank" rel="noopener">unicode</a>` +
    `</body></html>`

  key('t')
  await sleep(600)
  await send(['The [board](file:daily/board.html).', `<<write ${PATH}`, html, '>>'].join('\n'))
  const link = () => pane(0)?.querySelector(`[data-artifact-link="${PATH}"]`)
  log.linkDrawn = await waitFor(() => Boolean(link()), 15000)
  if (!log.linkDrawn) return { ...log, pass: false }
  click(link())
  log.pageOpen = await waitFor(() => shown() === PATH && Boolean(frame()), 8000)
  await sleep(1500)
  const pressAt = (top) => {
    const r = frame().getBoundingClientRect()
    console.log(`lanes-check:press ${Math.round(r.left + 120)} ${Math.round(r.top + top + 20)}`)
  }
  const tabsBefore = tabs()

  // target=_blank: the card, the note in it, the page still in front
  pressAt(20)
  log.blankPeeks = await waitFor(() => peek()?.getAttribute('data-note-peek-state') === 'shown', 5000)
  log.blankNoteInCard = peekText().includes('Target note') && peekText().includes('TARGET-BODY-ONE')
  log.boldDrawn = [...(peek()?.querySelectorAll('span') ?? [])].some((el) => el.textContent === 'bold' && Number(getComputedStyle(el).fontWeight) >= 600)
  log.pageStays = shown() === PATH && tabs() === tabsBefore && !right().includes('TARGET-BODY-ONE')
  log.cardHasFocus = Boolean(peek()?.contains(document.activeElement))
  // esc: away, nothing opened
  press('Escape', document.activeElement ?? peek())
  log.escCloses = await waitFor(() => !peek(), 3000)
  log.escOpensNothing = shown() === PATH && tabs() === tabsBefore

  // in place: the card too; ✕ puts it away
  pressAt(80)
  log.sameFramePeeks = await waitFor(() => peekText().includes('TARGET-BODY-THREE'), 5000)
  log.sameFramePageStays = shown() === PATH
  click(document.querySelector('[data-note-peek-close]'))
  log.closeCloses = await waitFor(() => !peek(), 3000)

  // a name that is not ASCII: the card; Open takes it to a tab
  pressAt(140)
  log.unicodePeeks = await waitFor(() => peekText().includes('TARGET-BODY-TWO'), 5000)
  const keys = () => [...(pane(1)?.querySelectorAll('[data-tab]') ?? [])].map((el) => el.getAttribute('data-tab-key'))
  const keysBefore = keys()
  click(document.querySelector('[data-note-peek-open]'))
  log.openOpens = await waitFor(() => !peek() && right().includes('TARGET-BODY-TWO') && shown() !== PATH, 5000)
  // in a tab of its own: one more tab, and every tab there was, the page's among them, still there
  log.openIsNewTab = keys().length === keysBefore.length + 1 && keysBefore.every((k) => keys().includes(k))
  log.pageTabKept = keysBefore.length > 0 && tabs() === tabsBefore + 1

  // back to the page; ↵ in the card opens too
  click(link())
  await waitFor(() => shown() === PATH && Boolean(frame()), 8000)
  await sleep(1200)
  pressAt(20)
  await waitFor(() => peek()?.getAttribute('data-note-peek-state') === 'shown', 5000)
  press('Enter', document.activeElement ?? peek())
  log.enterOpens = await waitFor(() => !peek() && right().includes('TARGET-BODY-ONE') && shown() !== PATH, 5000)

  log.pass = Object.values(log).every((v) => v === true)
  return log
})()
