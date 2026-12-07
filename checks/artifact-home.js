// HOME: ONE ARTIFACT A PERSON ALWAYS COMES BACK TO — THE HOUSE IN THE TOP BAR, AND ⌥4.
//
//  - No home: no house in the top bar, and ⌥4 opens nothing.
//  - *Use as home* on an artifact tab's menu: the house appears, titled after
//    the page with its key, lit while home is in front; the menu then says
//    *Stop using as home*.
//  - A note in front of it on the right: the house brings home forward, the
//    note's tab still there.
//  - Home in front, scrolled down: the house takes it back to its top and its
//    `onHome` runs, at the top already, without loading it again; a callback
//    the page stopped is not told. A press of the house is a press:
//    `state.set` keeps without one on the page. ⌥4 does the same.
//  - The top is then the place kept for it: loaded again, it starts there.
//    Away and back after, scrolled down meanwhile: it comes back where it was,
//    kept standing — not loaded again.
//  - ⌥4 typed with the caret in the page, where the window cannot hear it:
//    the page passes it on, and it goes home the same.
//  - A page posting itself a pressed home: not taken. A page saying ⌥4
//    itself, with no key: home is brought back, but it is no press, and what
//    the page keeps then is not kept.
//  - Its tab closed: ⌥4 opens it again, in a tab of its own.
//  - Its file taken away from outside: the house opens a tab that says it is
//    not in the vault, and stays in the top bar.
//  - Settings, Interface: the Home row names the path and that it is not in
//    the vault; *Clear*, and the house goes; ⌥4 opens nothing.
//
// What the page shows is read the way the window can: its own script and its
// agent say so. Its file is taken away by the stand-in's `<<remove path>>`.
//
// Wants the `artifact` stand-in CLI (see checks/README.md), the sample vault
// and a fresh state. Red before: there was no home.
;(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const pane = (i) => document.querySelector(`[data-pane="${i}"]`)
  const key = (k, extra = {}) =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key: k, metaKey: true, bubbles: true, cancelable: true, ...extra }))
  const press = (k, on = window) => on?.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
  const click = (el, extra = {}) => el?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...extra }))
  const waitFor = async (test, ms = 10000) => {
    for (let t = 0; t < ms && !(await test()); t += 100) await sleep(100)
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
  /** ⌥4 as a Mac types it: the key is ¢, the code the digit. */
  const altFour = () =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '¢', code: 'Digit4', altKey: true, bubbles: true, cancelable: true }))
  const frame = () => pane(1)?.querySelector('iframe[data-artifact-frame]') ?? null
  const page = (msg) => frame()?.contentWindow?.postMessage(msg, '*')
  const house = () => document.querySelector('[data-home-button]')
  const lit = () => house()?.getAttribute('data-on') === '1'
  const tabs = () => [...(pane(1)?.querySelectorAll('[data-tab="1"]') ?? [])]
  const artifactTabs = () => tabs().filter((t) => t.querySelector('[data-tab-kind="artifact"]'))
  const shown = () => pane(1)?.querySelector('[data-artifact]')?.getAttribute('data-artifact') ?? null
  const PATH = 'projects/garden/home.html'

  // The page's own script: says it is here on each load, and where it stands
  // a moment after (the window has put it back by then); scrolls itself down
  // when asked; keeps a value when asked, touched or not; and, by `onHome`,
  // says where it stands when home is pressed.
  const TEST = `<script>
const tell = (m) => parent.postMessage(m, '*')
addEventListener('message', (e) => {
  const d = e.data
  if (e.source !== parent || !d || !d.test) return
  if (d.test === 'down') { scrollTo(0, d.y); setTimeout(() => tell({ tested: 'down', y: scrollY }), 300) }
  if (d.test === 'set') window.lanes.state.set(d.value).then((r) => tell({ tested: 'set', result: r }))
  if (d.test === 'where') tell({ tested: 'where', y: scrollY })
  if (d.test === 'focus') document.getElementById('grab').focus({ preventScroll: true })
  if (d.test === 'forge') parent.postMessage({ lanes: 1, type: 'homeKey' }, '*')
  if (d.test === 'self') window.postMessage({ lanes: 1, type: 'home', pressed: true }, '*')
})
addEventListener('load', () => {
  const has = typeof (window.lanes && window.lanes.onHome)
  tell({ tested: 'here', has })
  if (has === 'function') {
    window.lanes.onHome(() => tell({ tested: 'home', y: scrollY }))
    const stop = window.lanes.onHome(() => tell({ tested: 'stopped' }))
    stop()
  }
  setTimeout(() => tell({ tested: 'settled', y: scrollY }), 1200)
})
</script>`
  const html =
    `<!doctype html><html><head><meta charset="utf-8"><title>Garden home</title><style>body{margin:0}</style></head><body>` +
    `<input id="grab" style="position:fixed;top:0;right:0;width:80px">` +
    `<h1>This week</h1><div style="height:3200px">Sow the peas</div>${TEST}</body></html>`
  const log = {}
  await sleep(2000)

  /* ---------- no home ---------- */

  log.noHouseAtFirst = !house()
  const before = tabs().length
  altFour()
  await sleep(800)
  log.withNoHomeAltFourOpensNothing = tabs().length === before && !shown()

  key('t')
  await sleep(600)
  await send(['The [home page](file:projects/garden/home.html).', `<<write ${PATH}`, html, '>>'].join('\n'))
  const link = () => pane(0)?.querySelector(`[data-artifact-link="${PATH}"]`)
  log.linkDrawn = await waitFor(() => Boolean(link()), 15000)
  if (!log.linkDrawn) return { ...log, pass: false }
  click(link())
  await waitFor(() => Boolean(frame()), 5000)
  await waitFor(() => composer()?.placeholder === 'Reply', 10000)

  // Heard from the page wherever it stands: in front, or kept behind another tab.
  const heard = []
  window.addEventListener('message', (e) => {
    const from = [...document.querySelectorAll('iframe')].some((f) => f.contentWindow === e.source)
    if (from && e.data && (e.data.tested || e.data.lanes === 1)) heard.push({ at: Date.now(), ...e.data })
  })
  const count = (what) => heard.filter((h) => h.tested === what).length
  const said = async (what, n, ms = 5000) =>
    (await waitFor(() => count(what) >= n, ms)) && heard.filter((h) => h.tested === what)[n - 1]
  const down = async (y) => {
    const n = count('down')
    page({ test: 'down', y })
    return (await said('down', n + 1))?.y ?? null
  }
  const where = async () => {
    const n = count('where')
    page({ test: 'where' })
    return (await said('where', n + 1))?.y ?? null
  }
  const setNow = async (value) => {
    const n = count('set')
    page({ test: 'set', value })
    return (await said('set', n + 1, 6000))?.result ?? null
  }
  // The agent tells the window where the page stands; the window keeps the
  // last as the place to put it back. Waited for, so the place is known.
  const toldAt = (y, after) => waitFor(() => heard.some((h) => h.type === 'scroll' && h.at >= after && Math.abs(h.y - y) <= 2), 3000)

  /* ---------- the tab's menu makes it home ---------- */

  const menuEl = () => [...document.querySelectorAll('div')].find((d) => d.style.zIndex === '51' && d.style.minWidth === '172px')
  const openMenu = async (tab) => {
    tab?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 900, clientY: 120 }))
    await waitFor(() => Boolean(menuEl()), 2000)
    return (menuEl()?.innerText ?? '').split('\n').map((s) => s.trim()).filter(Boolean)
  }
  const choose = async (label) => {
    // An item acts on mousedown; its words are its label, and its keys after.
    const item = [...(menuEl()?.querySelectorAll('div') ?? [])].find(
      (d) => d.style.height === '27px' && d.textContent.replace('⌘W', '').trim() === label
    )
    item?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
    await waitFor(() => !menuEl(), 2000)
  }
  const shut = async () => {
    press('Escape')
    await sleep(200)
    if (menuEl()) {
      ;[...document.querySelectorAll('div')]
        .find((d) => d.style.zIndex === '50' && d.style.inset === '0px')
        ?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
      await sleep(200)
    }
  }
  const homeTab = () => artifactTabs()[0]
  const first = await openMenu(homeTab())
  log.theMenuOffersUseAsHome = first.includes('Use as home')
  await choose('Use as home')
  log.theHouseAppears = await waitFor(() => Boolean(house()), 3000)
  log.titledAfterThePageWithItsKey = house()?.getAttribute('title') === 'Home: Garden home (⌥4)'
  if (!log.titledAfterThePageWithItsKey) log.houseTitle = house()?.getAttribute('title') ?? null
  log.litWhileHomeIsInFront = lit()
  const second = await openMenu(homeTab())
  log.thenTheMenuSaysStopUsingAsHome = second.includes('Stop using as home') && !second.includes('Use as home')
  await shut()

  /* ---------- a note in front: the house brings home forward ---------- */

  const noteRow = document.querySelector('[data-rail-row="note"]')
  click(noteRow, { metaKey: true })
  log.aNoteComesInFront = await waitFor(() => !shown() && tabs().length === 2, 5000)
  log.notLitWithTheNoteInFront = await waitFor(() => !lit(), 2000)
  const loads = count('here')
  click(house())
  log.theHouseBringsHomeForward = await waitFor(() => shown() === PATH && Boolean(frame()), 5000)
  log.theNotesTabStays = tabs().length === 2
  log.litAgain = await waitFor(() => lit(), 2000)
  await said('here', loads + 1, 6000)
  await sleep(1500)

  /* ---------- home in front: back to its top, onHome told ---------- */

  const loadsInFront = count('here')
  const t0 = Date.now()
  log.scrolledDown = (await down(900)) === 900 && (await toldAt(900, t0))
  const homes = count('home')
  click(house())
  const told = await said('home', homes + 1, 4000)
  log.itsOnHomeRuns = Boolean(told)
  log.atTheTopAlready = told && told.y === 0
  log.andStaysThere = (await where()) === 0
  await sleep(1200)
  log.withoutLoadingAgain = count('here') === loadsInFront
  log.aStoppedCallbackIsNotTold = count('stopped') === 0
  log.stillHome = shown() === PATH && tabs().length === 2
  const kept = await setNow({ view: 'overview' })
  log.theHousePressCountsAsAPress = kept?.ok === true
  if (!log.theHousePressCountsAsAPress) log.setSaid = kept

  /* ---------- ⌥4 the same ---------- */

  const t1 = Date.now()
  await down(1400)
  await toldAt(1400, t1)
  const homes2 = count('home')
  altFour()
  const told2 = await said('home', homes2 + 1, 4000)
  log.altFourDoesTheSame = Boolean(told2) && told2.y === 0 && (await where()) === 0
  log.altFourLoadsNothing = count('here') === loadsInFront

  /* ---------- ⌥4 with the caret in the page ---------- */

  // Typed there for real — main types it, through the debugger — where the
  // window cannot hear it: the page passes it on.
  const t3 = Date.now()
  await down(1100)
  await toldAt(1100, t3)
  frame()?.focus()
  page({ test: 'focus' })
  await sleep(400)
  const homes3 = count('home')
  console.log('lanes-check:key alt+4')
  const told3 = await said('home', homes3 + 1, 4000)
  log.withTheCaretInThePageAltFourGoesHomeToo = Boolean(told3) && told3.y === 0
  log.andLoadsNothing = count('here') === loadsInFront

  /* ---------- the place forgotten; away and back, kept ---------- */

  // Loaded again: at the top, not where it was before home.
  const loadsReload = count('here')
  click(pane(1)?.querySelector('[data-artifact-action="reload"]'))
  log.loadedAgain = Boolean(await said('here', loadsReload + 1, 6000))
  const settled = await said('settled', count('settled') + 1, 6000)
  log.loadedAgainItStartsAtTheTop = settled && settled.y === 0
  if (!log.loadedAgainItStartsAtTheTop) log.settledAt = settled?.y ?? null
  // Down again, away to the note, back: where it was — home pressed once in
  // this tab before is not pressed again by coming back.
  const t2 = Date.now()
  await down(700)
  await toldAt(700, t2)
  const loadsAway = count('here')
  click(tabs().find((t) => !t.querySelector('[data-tab-kind="artifact"]')))
  await waitFor(() => !shown(), 3000)
  await sleep(300)
  click(homeTab())
  await waitFor(() => shown() === PATH, 3000)
  await sleep(300)
  const back = await where()
  log.awayAndBackItIsWhereItWas = back !== null && Math.abs(back - 700) <= 2
  if (!log.awayAndBackItIsWhereItWas) log.backAt = back
  // Kept standing behind the note: what it was is what comes back.
  await sleep(1400)
  log.awayAndBackItIsNotLoadedAgain = count('here') === loadsAway

  /* ---------- ⌥4 said by the page, with no key ---------- */

  // Loaded again by ↻ above, kept since, and untouched. A home it posts to
  // itself, pressed, is not taken: home comes by the port. Then it says ⌥4
  // itself: home is brought back, as the house would — but no press was
  // made, so what it keeps then is not kept.
  const homes5 = count('home')
  page({ test: 'self' })
  await sleep(800)
  log.aHomeThePagePostsItselfIsNotTaken = count('home') === homes5
  const homes4 = count('home')
  page({ test: 'forge' })
  const told4 = await said('home', homes4 + 1, 4000)
  log.aPageSayingAltFourItselfGoesHome = Boolean(told4)
  const forged = await setNow({ view: 'forged' })
  log.butThatIsNoPress = forged?.ok === false && forged.reason === 'no-input'
  if (!log.butThatIsNoPress) log.forgedSaid = forged

  /* ---------- its tab closed: ⌥4 opens it again ---------- */

  await openMenu(homeTab())
  await choose('Close')
  log.itsTabCloses = await waitFor(() => artifactTabs().length === 0, 3000)
  log.theHouseStaysWhenItsTabCloses = Boolean(house()) && !lit()
  altFour()
  log.altFourOpensItAgain = await waitFor(() => shown() === PATH && artifactTabs().length === 1 && Boolean(frame()), 5000)
  log.inATabOfItsOwn = tabs().length === 2

  /* ---------- its file taken away ---------- */

  await waitFor(() => composer()?.placeholder === 'Reply', 10000)
  await sleep(600)
  await send(['Taken away.', `<<remove ${PATH}>>`].join('\n'))
  await waitFor(async () => (await window.lanes.artifactInfo(PATH)) === null, 8000)
  await openMenu(homeTab())
  await choose('Close')
  await waitFor(() => artifactTabs().length === 0, 3000)
  click(house())
  log.goneTheHouseOpensATabThatSaysSo = await waitFor(
    () => artifactTabs().length === 1 && /this artifact is not in the vault/.test(pane(1)?.textContent ?? ''),
    5000
  )
  log.andTheHouseStays = Boolean(house())

  /* ---------- Settings: named, gone, cleared ---------- */

  key(',')
  await waitFor(() => Boolean(document.querySelector('[data-settings-more="1"]')), 3000)
  click(document.querySelector('[data-settings-more="1"]'))
  await sleep(200)
  click(document.querySelector('[data-settings-tab="interface"]'))
  const row = () => document.querySelector('[data-home-path]')
  log.settingsNameTheHomePath = await waitFor(() => (row()?.textContent ?? '').startsWith(PATH), 3000)
  log.andSayItIsNotInTheVault = await waitFor(
    () => row()?.getAttribute('data-home-gone') === '1' && (row()?.textContent ?? '').includes('not in the vault'),
    3000
  )
  click(document.querySelector('[data-home-clear]'))
  log.clearTakesTheHouseAway = await waitFor(() => !house(), 3000)
  log.theRowSaysNone = await waitFor(() => row()?.textContent === 'none', 2000)
  press('Escape')
  await waitFor(() => !document.querySelector('[data-settings-tab]'), 3000)
  const tabsNow = tabs().length
  altFour()
  await sleep(800)
  log.clearedAltFourOpensNothing = tabs().length === tabsNow && !house()

  const notes = new Set(['houseTitle', 'setSaid', 'settledAt', 'backAt', 'forgedSaid'])
  log.pass = Object.entries(log).every(([k, v]) => notes.has(k) || v === true)
  return log
})()
