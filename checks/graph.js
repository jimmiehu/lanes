// THE GRAPH, IN THE APP: ⌥5 OPENS IT ON THE RIGHT, IT DRAWS WHAT THE DETAILS
// PANEL SAYS, A CLICK PICKS A NOTE AND THE PANEL SAYS HOW IT RELATES, AND A
// DOUBLE-CLICK IS A LINK.
//
// docs/graph.md says each of these, and this is where each is asked:
//
//   - ⌥5 opens the graph in a tab of its own on the right, beside whatever
//     the left pane holds, which it leaves alone; opened from a note, the
//     graph picks that note, and the panel beside it is about that note.
//   - It draws every note in the vault and every link between two of them
//     that the details panel's LINKED FROM is read from — no more, no fewer —
//     two notes that link to each other being one line; the notes with no
//     link at all stand on the shelf, and only they do.
//   - The panel's LINKS for the note picked are that note's links, each way,
//     and its KEYSTONES are the notes the canvas draws as keystones.
//   - The pointer resting on note after note names each, and never changes
//     which other notes are named: the hover used to drop every name in the
//     picture but the hovered note's neighbours, and bring them all back as
//     it left, so a pointer crossing the graph reshuffled it at every note.
//   - A click picks a note and stays in the graph; ⇧-click asks for the
//     shortest way to another, which the panel lists, each step a link; esc
//     lets go of the way, then of the note.
//   - FOCUS steps back every note further than it says; a lane switched off
//     in SHOW steps its notes back, and the state file keeps it switched off.
//   - A double-click follows a note as a link does: the graph's tab becomes
//     the note, and ⌘[ comes back to the graph as it was left — the same
//     view — with that note picked; ↵ does the same for the note picked.
//   - ⌘-click gives the note a tab of its own, and the graph stays.
//   - How the ground is cut is kept in the state file; clusters is a cut.
//   - ⌥5 puts it away; the top bar's chip does both; ⌘K finds it by name.
//
// The sample vault, as the runner lays it down. See checks/README.md.
;(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const waitFor = async (test, ms = 10000) => {
    for (let t = 0; t < ms; t += 100) {
      try {
        if (await test()) return true
      } catch {
        /* not there yet */
      }
      await sleep(100)
    }
    try {
      return Boolean(await test())
    } catch {
      return false
    }
  }
  const key = (k, extra = {}, at = window) =>
    at.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...extra }))
  // ⌥5 types ∞ on a Mac; the app reads the key's place, not what it types,
  // as it does for ⌥1 and ⌥2. (The graph was ⌥3 until ⌥3 went to an
  // artifact and the whole window.)
  const alt5 = () => key('∞', { code: 'Digit5', altKey: true })
  const click = (el, mods = {}) => el?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...mods }))
  const pane = (i) => document.querySelector(`[data-pane="${i}"]`)
  const tabs = (i = 1) => (pane(i) ? [...pane(i).querySelectorAll('[data-tab]')] : [])
  const front = (i = 1) => tabs(i).find((t) => t.getAttribute('data-tab-on') === '1')
  // The tab's own title attribute: a crowded strip sheds a tab's words, not its name.
  const label = (t) => (t ? t.getAttribute('title') || t.innerText.replace(/×$/, '').trim() : null)
  const graphTabs = () => tabs().filter((t) => t.querySelector('[data-tab-kind="graph"]'))
  // A note's tab is titled as the strip titles it: `Note — <its title>`.
  const noteTab = (path) => `Note — ${known.get(path).title}`
  const frontIsGraph = () => Boolean(front()?.querySelector('[data-tab-kind="graph"]'))
  const root = () => pane(1)?.querySelector('[data-graph="vault"]')
  const canvas = () => root()?.querySelector('[data-graph-canvas]')
  const api = () => canvas()?.lanesGraph
  const settled = () => waitFor(() => frontIsGraph() && api()?.settled(), 15000)
  const act = (mark) => root()?.querySelector(`[data-graph-action="${CSS.escape(mark)}"]`)
  const rows = (kind) => [...(root()?.querySelectorAll(`[data-graph-row="${kind}"]`) ?? [])].map((r) => r.dataset.graphId)
  const picked = () => root()?.dataset.graphSelected ?? ''
  const pointer = (type, x, y, mods = {}) =>
    canvas().dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        clientX: x,
        clientY: y,
        button: 0,
        buttons: type === 'pointerdown' ? 1 : 0,
        pointerId: 1,
        pointerType: 'mouse',
        isPrimary: true,
        metaKey: Boolean(mods.meta),
        shiftKey: Boolean(mods.shift)
      })
    )
  /** A note's point on screen, if the pane shows it — fitted first if it does not. */
  const visible = async (path) => {
    const inside = () => {
      const p = api()?.pointOf(path)
      const r = canvas()?.getBoundingClientRect()
      return p && r && p.x > r.left + 8 && p.x < r.right - 8 && p.y > r.top + 8 && p.y < r.bottom - 8 ? p : null
    }
    if (inside()) return inside()
    click(act('fit'))
    await settled()
    return inside()
  }
  /** Over a note, as a person comes to one: the pane is asked which it is once the pointer has rested. */
  const overs = []
  const over = async (path) => {
    const p = await visible(path)
    if (!p) return null
    const t0 = performance.now()
    const seen = []
    pointer('pointermove', p.x, p.y)
    for (let k = 0; k < 11; k++) {
      await sleep(20)
      const h = root()?.dataset.graphHover ?? ''
      if (seen[seen.length - 1]?.h !== h) seen.push({ t: Math.round(performance.now() - t0), h })
    }
    const after = api()?.pointOf(path)
    overs.push({ path, at: [Math.round(p.x), Math.round(p.y)], moved: after ? [Math.round(after.x - p.x), Math.round(after.y - p.y)] : null, seen })
    return { p, hovered: root()?.dataset.graphHover ?? null }
  }
  /** A click on a note, as a person makes one: over it (so the pane says which), down, up. */
  const press = async (path, mods = {}) => {
    const o = await over(path)
    if (!o) return { hovered: null, view: null }
    const view = api()?.view()
    pointer('pointerdown', o.p.x, o.p.y, mods)
    pointer('pointerup', o.p.x, o.p.y, mods)
    return { hovered: o.hovered, view, p: o.p }
  }
  const dblclick = (p) => canvas().dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, clientX: p.x, clientY: p.y }))
  const typeInPalette = (text) => {
    const input = document.querySelector('[data-palette-input]')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, text)
    input?.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort())
  const log = {}
  // A person has one pointer. The machine's own, resting wherever it was left
  // over the window, sends a move of its own each time the window is brought
  // forward — which the run does every 700 ms, to hold focus — and the pane,
  // rightly, follows it. Those are kept from the page, so the pointer this
  // check moves is the only one. Red without: with the cursor parked over the
  // graph, eachNoteNamedInTurn and metaHoverNamesIt, the pane following the
  // real cursor between the check's move and its look.
  let trusted = 0
  const real = ['pointer', 'mouse'].flatMap((k) => ['move', 'over', 'out', 'enter', 'leave', 'down', 'up'].map((t) => k + t))
  for (const type of [...real, 'click', 'dblclick', 'wheel', 'contextmenu'])
    window.addEventListener(
      type,
      (e) => {
        if (!e.isTrusted) return
        trusted += 1
        e.stopImmediatePropagation()
      },
      true
    )
  await sleep(2800)

  /* ---------- what the details panel says: the lines the graph must draw ---------- */

  const notes = await window.lanes.notesList()
  const known = new Map(notes.map((n) => [n.path, n]))
  const pairs = new Set()
  const near = new Map(notes.map((n) => [n.path, new Set()]))
  const outOf = new Map(notes.map((n) => [n.path, new Set()]))
  for (const n of notes) {
    const { out } = await window.lanes.noteLinks(n.path)
    for (const o of out) {
      if (o.path === n.path || !known.has(o.path)) continue
      pairs.add(n.path < o.path ? `${n.path}\n${o.path}` : `${o.path}\n${n.path}`)
      near.get(n.path).add(o.path)
      near.get(o.path).add(n.path)
      outOf.get(n.path).add(o.path)
    }
  }
  log.vault = { notes: notes.length, linkPairs: pairs.size }
  /** How many links apart two notes are, by the details panel's own links. */
  const stepsBetween = (a, b) => {
    const seen = new Map([[a, 0]])
    const queue = [a]
    for (let k = 0; k < queue.length; k++) {
      for (const w of near.get(queue[k])) {
        if (seen.has(w)) continue
        seen.set(w, seen.get(queue[k]) + 1)
        queue.push(w)
      }
    }
    return seen.get(b) ?? Infinity
  }

  /* ---------- opened from a note ---------- */

  // The most linked note the rail lists, so there are neighbours to click.
  const railRows = [...document.querySelectorAll('[data-rail-row="note"]')].filter((r) => near.has(r.dataset.railId))
  railRows.sort((a, b) => near.get(b.dataset.railId).size - near.get(a.dataset.railId).size)
  const start = railRows[0]?.dataset.railId
  log.start = start
  if (!start || !near.get(start).size) {
    log.error = 'no linked note in the rail to start from'
    log.pass = false
    return JSON.stringify(log, null, 1)
  }
  click(railRows[0])
  log.startOpened = await waitFor(() => label(front()) === noteTab(start))
  const leftBefore = label(front(0))
  const tabsBefore = tabs().length

  alt5()
  log.opened = await settled()
  log.inATabOfItsOwn = tabs().length === tabsBefore + 1 && graphTabs().length === 1 && tabs().some((t) => label(t) === noteTab(start))
  log.headSaysGraph = (pane(1)?.querySelector('[data-head="1"]')?.textContent ?? '').includes('GRAPH')
  log.picksTheNoteItWasOpenedFrom = api()?.focused() === start && picked() === start
  log.panelIsAboutIt = root()?.querySelector('[data-graph-picked]')?.dataset.graphPicked === start

  /* ---------- every note, every line, no more ---------- */

  log.drawn = { notes: Number(root()?.dataset.graphNotes), links: Number(root()?.dataset.graphLinks) }
  log.everyNote = log.drawn.notes === notes.length && api()?.ids().length === notes.length && api().ids().every((id) => known.has(id))
  log.everyLine = log.drawn.links === pairs.size
  const loose = notes.filter((n) => !near.get(n.path).size).map((n) => n.path)
  log.shelfIsTheLooseNotes = same(api()?.shelf() ?? [], loose)
  if (!log.shelfIsTheLooseNotes) log.shelf = { drawn: api()?.shelf(), loose }

  /* ---------- the panel: the note's links, each way; the keystones ---------- */

  const linkRows = rows('link')
  log.linksAreItsLinks = same(linkRows, near.get(start))
  const both = [...near.get(start)].filter((o) => outOf.get(start).has(o) && outOf.get(o).has(start))
  const marks = [...root().querySelectorAll('[data-graph-row="link"]')].map((r) => r.firstElementChild?.textContent)
  log.bothWaysMarked = marks.filter((m) => m === '⇄').length === both.length
  // Let go, and the panel is about the vault.
  key('Escape', {}, canvas())
  log.escLetsGo = await waitFor(() => picked() === '' && !root()?.querySelector('[data-graph-picked]'))
  log.keystonesListed = rows('keystone').length > 0 && same(rows('keystone'), api()?.keystones() ?? [])
  if (!log.keystonesListed) log.keystones = { rows: rows('keystone'), drawn: api()?.keystones() }

  /* ---------- the keystones' colour: their own, and only theirs ---------- */

  // The colour as the browser resolves it, and the pixel at a keystone's middle.
  const rgb = (css) => {
    const probe = document.createElement('div')
    probe.style.color = css
    document.body.appendChild(probe)
    const m = getComputedStyle(probe).color.match(/[\d.]+/g)?.map(Number) ?? []
    probe.remove()
    return m.slice(0, 3)
  }
  const lum = ([r, g, b]) => {
    const lin = (c) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
  }
  const contrast = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05)
  const near3 = (a, b, by) => a.length === 3 && b.length === 3 && a.every((x, k) => Math.abs(x - b[k]) <= by)
  const keyRgb = rgb('var(--graphKey)')
  const sheetRgb = rgb('var(--sheet)')
  const others = ['--find', '--findNow', '--warn', '--alarm', '--hl'].map((t) => rgb(`var(${t})`))
  log.keyColour = { key: keyRgb, contrast: Number(contrast(keyRgb, sheetRgb).toFixed(2)) }
  // A hue, readable on the sheet as text is, and none of find's, the clock's or a highlight's.
  log.keyColourItsOwn =
    keyRgb.length === 3 &&
    Math.max(...keyRgb) - Math.min(...keyRgb) > 60 &&
    contrast(keyRgb, sheetRgb) >= 4.5 &&
    others.every((o) => !near3(o, keyRgb, 40))
  // A dot's own pixels, out to 4px from its middle. A name may run across
  // part of a dot, so each claim is on what of the dot shows, not on one
  // pixel a name can cover: in teal, a quarter of them at least; plain, none.
  const dotAt = (path) => {
    const c = canvas()
    const p = api()?.pointOf(path)
    if (!c || !p) return []
    const r = c.getBoundingClientRect()
    const dpr = c.width / r.width
    const reach = Math.round(4 * dpr)
    const d = c.getContext('2d').getImageData(Math.round((p.x - r.left) * dpr) - reach, Math.round((p.y - r.top) * dpr) - reach, reach * 2 + 1, reach * 2 + 1).data
    const out = []
    for (let y = -reach; y <= reach; y++)
      for (let x = -reach; x <= reach; x++) {
        if (x * x + y * y > reach * reach) continue
        const o = ((y + reach) * (reach * 2 + 1) + x + reach) * 4
        out.push([d[o], d[o + 1], d[o + 2]])
      }
    return out
  }
  const inTeal = (px) => px.length > 0 && px.filter((c) => near3(c, keyRgb, 10)).length >= px.length / 4
  const drawnPlain = (px) => px.length > 0 && px.every((c) => !near3(c, keyRgb, 40) && Math.max(...c) - Math.min(...c) < 24)
  const teal = (px) => `${px.filter((c) => near3(c, keyRgb, 10)).length} of ${px.length} in teal`
  const keystone = (api()?.keystones() ?? [])[0]
  if (keystone) {
    await visible(keystone)
    await settled()
    const lit = dotAt(keystone)
    log.keystoneDrawnInIt = inTeal(lit)
    const marked = api().keystones().length
    click(act('keystones'))
    const unmarked = await waitFor(() => (api()?.keystones() ?? []).length === 0)
    await sleep(100)
    await settled()
    const plain = dotAt(keystone)
    log.markOffDrawsItPlain = unmarked && drawnPlain(plain)
    log.markOffKept = await waitFor(async () => (await window.lanes.bootstrap()).state.graphView?.keystones === false, 4000)
    click(act('keystones'))
    const remarked = await waitFor(() => (api()?.keystones() ?? []).length === marked)
    await sleep(100)
    await settled()
    const again = dotAt(keystone)
    log.markOnAgain = remarked && inTeal(again)
    if (!log.keystoneDrawnInIt || !log.markOffDrawsItPlain || !log.markOnAgain)
      log.keystonePixels = { keystone, marked: teal(lit), plain: teal(plain), again: teal(again) }
  } else log.keystoneDrawnInIt = log.markOffDrawsItPlain = log.markOffKept = log.markOnAgain = 'not run: no keystone'

  /* ---------- the pointer: each note named in turn, the rest left as they were ---------- */

  // The whole vault in view first, so the tour moves only the pointer, not the view.
  click(act('fit'))
  await settled()
  const tour = [...near.get(start)].sort().slice(0, 4)
  for (const path of tour) await visible(path)
  await settled()
  const namedBefore = api()?.named() ?? []
  const view = api()?.view()
  const steady = []
  const named = []
  const moved = []
  for (const path of tour) {
    const o = await over(path)
    named.push(o?.hovered === path)
    const now = api()?.named() ?? []
    steady.push(same(now, namedBefore))
    moved.push({ gained: now.filter((x) => !namedBefore.includes(x)), lost: namedBefore.filter((x) => !now.includes(x)) })
  }
  log.eachNoteNamedInTurn = named.length > 1 && named.every(Boolean)
  log.namesHoldStillUnderThePointer = namedBefore.length > 0 && steady.every(Boolean)
  if (!log.namesHoldStillUnderThePointer) log.named = { before: namedBefore, moved, viewKept: JSON.stringify(view) === JSON.stringify(api()?.view()) }

  /* ---------- a click picks; ⇧-click finds the way; esc lets go ---------- */

  const nb = [...near.get(start)].sort()[0]
  log.neighbour = nb
  const tabsWithGraph = tabs().length
  const first = await press(nb)
  log.hoverNamesIt = first.hovered === nb
  log.clickPicks = await waitFor(() => picked() === nb && api()?.focused() === nb)
  log.clickStaysInTheGraph = frontIsGraph() && tabs().length === tabsWithGraph

  const far = [...near.keys()].filter((p) => stepsBetween(nb, p) >= 2 && stepsBetween(nb, p) < Infinity).sort()[0]
  log.far = far ?? null
  if (far) {
    await press(far, { shift: true })
    const way = rows('path')
    log.theWay = way
    log.wayRunsBetweenThem = way[0] === nb && way[way.length - 1] === far
    log.wayIsShortest = way.length - 1 === stepsBetween(nb, far)
    log.eachStepALink = way.every((p, k) => !k || near.get(way[k - 1]).has(p))
    log.wayDrawn = same(api()?.path() ?? [], way)
    log.shiftKeepsThePick = picked() === nb
    key('Escape', {}, canvas())
    log.escLetsGoOfTheWayFirst = await waitFor(() => rows('path').length === 0 && picked() === nb)
  } else log.wayRunsBetweenThem = log.wayIsShortest = log.eachStepALink = log.wayDrawn = log.shiftKeepsThePick = log.escLetsGoOfTheWayFirst = 'not run: nothing two steps away'

  /* ---------- the filters: focus, and a lane switched off ---------- */

  click(act('depth-1'))
  const within = new Set([nb, ...near.get(nb)])
  log.focusStepsBackTheRest = await waitFor(() => same(api()?.ghosted() ?? [], [...known.keys()].filter((p) => !within.has(p))))
  click(act('depth-0'))
  log.focusAllBringsThemBack = await waitFor(() => (api()?.ghosted() ?? []).length === 0)
  key('Escape', {}, canvas())
  await waitFor(() => picked() === '')

  const boot = await window.lanes.bootstrap()
  const lane = (boot.state.lanes ?? []).find((l) => notes.some((n) => n.path.startsWith(`${l.folder}/`)))
  log.lane = lane?.id ?? null
  if (lane) {
    click(act(`ground:${lane.id}`))
    const inLane = notes.filter((n) => n.path.startsWith(`${lane.folder}/`)).map((n) => n.path)
    log.laneOffStepsItsNotesBack = await waitFor(() => same(api()?.ghosted() ?? [], inLane))
    log.laneOffKept = await waitFor(async () => ((await window.lanes.bootstrap()).state.graphView?.hidden ?? []).includes(lane.id), 4000)
    click(act(`ground:${lane.id}`))
    log.laneOnAgain = await waitFor(() => (api()?.ghosted() ?? []).length === 0)
  } else log.laneOffStepsItsNotesBack = log.laneOffKept = log.laneOnAgain = 'not run: no lane holds a note'

  // Edited within a week: the notes written longer ago step back, by the
  // times the note index itself keeps (the runner gives a few notes back their age).
  const weekAgo = Date.now() - 7 * 86_400_000
  const older = notes.filter((n) => n.edited > 0 && n.edited < weekAgo).map((n) => n.path)
  log.olderThanAWeek = older
  if (older.length && older.length < notes.length) {
    click(act('edited-7'))
    log.editedWeekStepsBackTheOlder = await waitFor(() => same(api()?.ghosted() ?? [], older))
    if (!log.editedWeekStepsBackTheOlder) log.ghostedByEdited = api()?.ghosted()
    click(act('edited-0'))
    log.editedAnyBringsThemBack = await waitFor(() => (api()?.ghosted() ?? []).length === 0)
  } else log.editedWeekStepsBackTheOlder = log.editedAnyBringsThemBack = 'not run: no note older than a week, or every note'

  /* ---------- a double-click is a link; ↵ is too ---------- */

  await settled()
  const second = await press(nb)
  dblclick(second.p)
  log.followedInPlace = await waitFor(() => !frontIsGraph() && label(front()) === noteTab(nb))
  log.tabReplaced = tabs().length === tabsWithGraph && graphTabs().length === 0

  key('[', { metaKey: true })
  log.backToTheGraph = await settled()
  log.picksTheNoteYouLeftBy = api()?.focused() === nb && picked() === nb
  // Back, the vault is read again a beat later — and nothing in it changed,
  // so the picture is not built again from it: a build drops what the
  // pointer lit, and works the keystones out again. Red while every read was
  // a new graph: a hover landing in that beat went out under the pointer.
  await sleep(700)
  log.comingBackReadsOnce = api()?.reads() === 1
  if (!log.comingBackReadsOnce) log.readsAfterComingBack = api()?.reads()
  // The picture as it was left: the same zoom, the same place. Red while
  // coming back fitted the whole graph again.
  const back = api()?.view()
  log.sameView = Boolean(
    second.view && back && Math.abs(back.k - second.view.k) < 1e-6 && Math.abs(back.x - second.view.x) < 0.5 && Math.abs(back.y - second.view.y) < 0.5
  )
  if (!log.sameView) log.views = { left: second.view, back }

  key('Enter', {}, canvas())
  log.enterOpensThePick = await waitFor(() => !frontIsGraph() && label(front()) === noteTab(nb))
  key('[', { metaKey: true })
  await settled()

  /* ---------- ⌘-click: a tab of its own, and the graph stays ---------- */

  const other = [...near.get(nb)].filter((p) => p !== start && p !== nb).sort()[0] ?? [...near.get(start)].filter((p) => p !== nb).sort()[0]
  log.other = other ?? null
  if (other) {
    const before = tabs().length
    const third = await press(other, { meta: true })
    log.metaHoverNamesIt = third.hovered === other
    log.metaClickNewTab = await waitFor(() => tabs().length === before + 1 && tabs().some((t) => label(t) === noteTab(other)))
    if (!log.metaClickNewTab) log.tabsAfterMetaClick = tabs().map(label)
    log.graphStays = graphTabs().length === 1
  } else log.metaHoverNamesIt = log.metaClickNewTab = log.graphStays = 'not run: no second neighbour'

  /* ---------- how it is cut, kept ---------- */

  click(graphTabs()[0])
  await settled()
  log.lanesOffered = Boolean(act('lanes'))
  click(act('folders'))
  log.cutByFolders = await waitFor(() => root()?.dataset.graphGroup === 'folders')
  log.keptInState = await waitFor(async () => (await window.lanes.bootstrap()).state.graphView?.group === 'folders', 4000)
  click(act('clusters'))
  log.cutByClusters = await waitFor(() => root()?.dataset.graphGroup === 'clusters')
  click(act('lanes'))
  log.cutByLanesAgain = await waitFor(() => root()?.dataset.graphGroup === 'lanes')

  /* ---------- the vault changing under the pointer ---------- */

  // A note written while the pointer rests on another: the new note is
  // drawn, with its line, and the note under the pointer stays lit. Red while
  // a build let go of the hover: the light went out until the pointer moved.
  await settled()
  const held = nb
  const resting = await over(held)
  const notesBefore = Number(root()?.dataset.graphNotes)
  const linesBefore = Number(root()?.dataset.graphLinks)
  const wrote = performance.now()
  const made = await window.lanes.noteCreate('Oslo ferry times', 'travel')
  if (made?.path) await window.lanes.noteWrite(made.path, `# Oslo ferry times\n\nThe crossing, from [[${held.replace(/\.md$/, '')}]].\n`)
  log.made = made?.path ?? null
  log.newNoteDrawn = await waitFor(
    () => Number(root()?.dataset.graphNotes) === notesBefore + 1 && Number(root()?.dataset.graphLinks) === linesBefore + 1 && api()?.ids().includes(made?.path),
    35000
  )
  log.newNoteDrawnAfterMs = Math.round(performance.now() - wrote)
  if (!log.newNoteDrawn)
    log.afterTheWrite = { notes: [notesBefore, Number(root()?.dataset.graphNotes)], lines: [linesBefore, Number(root()?.dataset.graphLinks)], drawn: api()?.ids().includes(made?.path), listed: (await window.lanes.notesList()).some((n) => n.path === made?.path), links: (await window.lanes.noteLinks(made?.path ?? '')).out?.map((o) => o.path) }
  await sleep(300)
  log.hoverHoldsWhileTheVaultChanges = resting?.hovered === held && root()?.dataset.graphHover === held
  if (!log.hoverHoldsWhileTheVaultChanges) log.hoverAfterTheWrite = { before: resting?.hovered, after: root()?.dataset.graphHover }

  /* ---------- put away, and back: ⌥5, the chip, ⌘K ---------- */

  alt5()
  log.alt5PutsItAway = await waitFor(() => graphTabs().length === 0)
  const chip = document.querySelector('[data-graph-button]')
  click(chip)
  log.chipOpens = await settled()
  click(chip)
  log.chipPutsItAway = await waitFor(() => graphTabs().length === 0)

  key('k', { metaKey: true })
  await sleep(500)
  typeInPalette('graph')
  log.paletteRow = await waitFor(() => Boolean(document.querySelector('.pal-row[data-pal-on="1"][data-pal-kind="graph"]')), 4000)
  key('Enter')
  log.paletteOpens = await settled()

  log.leftUntouched = label(front(0)) === leftBefore

  const run = (v) => v === true || (typeof v === 'string' && v.startsWith('not run'))
  log.realPointerKeptOut = trusted
  // Each look at the hover, in the 220 ms after a move, when one went wrong.
  if (!log.eachNoteNamedInTurn || !log.hoverNamesIt || log.metaHoverNamesIt === false) log.overs = overs
  log.pass = Boolean(
    log.startOpened &&
      log.opened &&
      log.inATabOfItsOwn &&
      log.headSaysGraph &&
      log.picksTheNoteItWasOpenedFrom &&
      log.panelIsAboutIt &&
      log.everyNote &&
      log.everyLine &&
      log.shelfIsTheLooseNotes &&
      log.linksAreItsLinks &&
      log.bothWaysMarked &&
      log.escLetsGo &&
      log.keystonesListed &&
      log.keyColourItsOwn &&
      run(log.keystoneDrawnInIt) &&
      run(log.markOffDrawsItPlain) &&
      run(log.markOffKept) &&
      run(log.markOnAgain) &&
      log.eachNoteNamedInTurn &&
      log.namesHoldStillUnderThePointer &&
      log.hoverNamesIt &&
      log.clickPicks &&
      log.clickStaysInTheGraph &&
      run(log.wayRunsBetweenThem) &&
      run(log.wayIsShortest) &&
      run(log.eachStepALink) &&
      run(log.wayDrawn) &&
      run(log.shiftKeepsThePick) &&
      run(log.escLetsGoOfTheWayFirst) &&
      log.focusStepsBackTheRest &&
      log.focusAllBringsThemBack &&
      run(log.laneOffStepsItsNotesBack) &&
      run(log.laneOffKept) &&
      run(log.laneOnAgain) &&
      run(log.editedWeekStepsBackTheOlder) &&
      run(log.editedAnyBringsThemBack) &&
      log.followedInPlace &&
      log.tabReplaced &&
      log.backToTheGraph &&
      log.picksTheNoteYouLeftBy &&
      log.sameView &&
      log.comingBackReadsOnce &&
      log.newNoteDrawn &&
      log.hoverHoldsWhileTheVaultChanges &&
      log.enterOpensThePick &&
      log.metaHoverNamesIt === true &&
      log.metaClickNewTab === true &&
      log.graphStays === true &&
      log.lanesOffered &&
      log.cutByFolders &&
      log.keptInState &&
      log.cutByClusters &&
      log.cutByLanesAgain &&
      log.alt5PutsItAway &&
      log.chipOpens &&
      log.chipPutsItAway &&
      log.paletteRow &&
      log.paletteOpens &&
      log.leftUntouched
  )
  return JSON.stringify(log, null, 1)
})()
