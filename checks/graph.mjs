// THE GRAPH — what is a line, where the ground goes, and that the picture holds still.
//
// The graph pane draws every note and every `[[link]]` between two of them,
// on the ground of the lanes. Three things about it can only be believed by
// looking unless they are held here:
//
//   - WHAT IS A LINE. The graph is built from the note index's own `outlinks`,
//     the map LINKED FROM reads, by `graphFrom`. A link to a note that is not
//     there, a note to itself and a pair named twice are not lines, and two
//     notes that link to each other are one.
//   - WHERE THE GROUND GOES. Notes stand on their lane's ground (or their
//     top-level folder's, or none), each lane's notes nearer their own lane's
//     middle than any other's, and the grounds clear of each other.
//   - THAT IT HOLDS STILL. The layout settles and stops; built again with the
//     places it had, nothing moves; and a note added moves its neighbourhood,
//     not the vault. Red before the fix: the lanes went round the ring biggest
//     first, so the note that made Essays the biggest lane swung every lane a
//     third of the way round, and the whole picture with them.
//   - THAT IT IS ORDERLY. No two notes on top of each other once it settles,
//     a densely linked vault's notes standing evenly rather than bead
//     against bead on circles, the notes with no links set out on a shelf
//     under the rest, in order, and clusters found the same way every time.
//   - THE VAULT'S SHAPE (shared/graphShape.ts): the mainland, its islands and
//     the loose notes; how many notes each note holds on; how many of the
//     shortest ways run through it; which notes are keystones; the shortest
//     way between two notes; the notes a few steps away; the notes that share
//     neighbours without a link; and how the links run between grounds.
//
// And the find, the fit, the hit test and the name placing the pane is driven by.
//
// A pure module, so this runs under node rather than against the app:
//
//   node --experimental-strip-types checks/graph.mjs
import {
  graphFrom,
  linkPairs,
  graphViewIn,
  sameGraph,
  DEFAULT_GRAPH_VIEW,
  buildModel,
  tick,
  moving,
  positions,
  radiusOf,
  topFolder,
  chance,
  fit,
  zoomAt,
  nodeAt,
  findIn,
  hull,
  placeLabels,
  placeFirst,
  ZOOM_MIN,
  ZOOM_MAX,
  SPACE,
  SHELF_STEP,
  fade,
  reachOf
} from '../src/shared/graph.ts'
import {
  adjacency,
  shapeOf,
  holdsOf,
  partsOf,
  pathsThrough,
  pathBetween,
  stepsFrom,
  sharedNeighbours,
  crossings,
  clustersOf,
  keystoneCap,
  KEYSTONE_SHARE,
  EXACT_UP_TO
} from '../src/shared/graphShape.ts'

let failed = 0
let passed = 0
const is = (got, want, what) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (ok) passed++
  else {
    failed++
    console.log(`  ✗ ${what}\n      got ${JSON.stringify(got)}\n     want ${JSON.stringify(want)}`)
  }
  return ok
}
const yes = (cond, what, detail = '') => {
  if (cond) passed++
  else {
    failed++
    console.log(`  ✗ ${what}${detail ? `\n      ${detail}` : ''}`)
  }
  return cond
}

const note = (path, title = path.replace(/\.md$/, '').split('/').pop()) => {
  const at = path.lastIndexOf('/')
  return { path, title, folder: at < 0 ? '.' : path.slice(0, at) }
}
const settle = (m, cap = 2000) => {
  let steps = 0
  while (moving(m) && steps < cap) {
    tick(m, 1)
    steps++
  }
  return steps
}
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)] ?? 0
}

/* ---------- what is a line ---------- */

{
  const notes = [note('a.md'), note('b.md'), note('c.md'), note('d.md')]
  const out = new Map([
    ['a.md', ['b.md', 'b.md', 'gone.md', 'a.md']], // a pair twice, a target not there, itself
    ['b.md', ['a.md', 'c.md']], // back to a: a second link, the same line
    ['gone.md', ['c.md']] // from a note the index does not hold
  ])
  const g = graphFrom(notes, out)
  is(g.links, [[0, 1], [1, 0], [1, 2]], 'a link to nothing, to itself or twice is not a link')
  is(linkPairs(g), 2, 'two notes that link to each other are one line')
  is(g.notes.length, 4, 'every note is a point, linked or not')

  const threads = new Map([
    ['t1', ['c.md', 'a.md', 'c.md', 'gone.md']],
    ['t2', ['gone.md']]
  ])
  const gt = graphFrom(notes, out, threads)
  is(gt.threads, [{ id: 't1', notes: [2, 0] }], "a thread's notes, by index, once each; a thread with none of them is not drawn")
}

/* ---------- how it is looked at, as the state file keeps it ---------- */

is(graphViewIn(undefined), DEFAULT_GRAPH_VIEW, 'nothing kept is the default')
is(
  DEFAULT_GRAPH_VIEW,
  { group: 'lanes', threads: false, unlinked: true, panel: true, keystones: true, islands: true, edited: 0, hidden: [] },
  'the default: by lanes, no threads, every note, the panel open, keystones and islands marked, no filter'
)
is(graphViewIn({ group: 'folders' }), { ...DEFAULT_GRAPH_VIEW, group: 'folders' }, 'a field kept is kept, the rest default')
is(graphViewIn({ group: 'clusters' }).group, 'clusters', 'clusters is a way to cut it')
is(
  graphViewIn({ group: 'planets', threads: 'yes', unlinked: false, panel: 0, keystones: 'no', edited: 14, hidden: 'garden' }),
  { ...DEFAULT_GRAPH_VIEW, unlinked: false },
  'a field that is not one of its values is the default'
)
is(graphViewIn({ edited: 30 }).edited, 30, 'edited keeps a choice it offers')
is(graphViewIn({ hidden: ['garden', 7, 'garden', '', null] }).hidden, ['garden', ''], 'hidden keeps its strings, once each — "" is the notes no ground holds')
is(graphViewIn({ panel: false, keystones: false, islands: false }), { ...DEFAULT_GRAPH_VIEW, panel: false, keystones: false, islands: false }, 'the switches keep false')

/* ---------- the pieces ---------- */

is(topFolder('projects/garden/beds.md'), 'projects', 'a path is under its top-level folder')
is(topFolder('Start here.md'), null, 'a note at the root is under none')
yes(radiusOf(0) < radiusOf(1) && radiusOf(1) < radiusOf(9), 'a more linked note is bigger')
yes(radiusOf(10000) === radiusOf(1e9), 'and there is a biggest', `${radiusOf(10000)} vs ${radiusOf(1e9)}`)
{
  const a = chance(42)
  const b = chance(42)
  is([a(), a(), a()], [b(), b(), b()], 'the same seed is the same chance')
}

/* ---------- the ground ---------- */

const LANES = [
  { id: 'garden', name: 'Garden', folder: 'projects/garden' },
  { id: 'essays', name: 'Essays', folder: 'essays' },
  { id: 'kitchen', name: 'Kitchen', folder: 'projects/kitchen' }
]

{
  const notes = [
    note('projects/garden/beds.md'),
    note('projects/garden/seeds.md'),
    note('projects/other.md'),
    note('essays/river.md'),
    note('Start here.md')
  ]
  const out = new Map([
    ['projects/garden/beds.md', ['projects/garden/seeds.md']],
    ['essays/river.md', ['Start here.md']]
  ])
  const g = graphFrom(notes, out)
  const groups = (view) => buildModel(g, { view: { ...DEFAULT_GRAPH_VIEW, ...view }, lanes: LANES }).nodes.map((n) => n.group)
  is(groups({ group: 'lanes' }), ['garden', 'garden', null, 'essays', null], 'by lanes: a note stands on its lane, or on none')
  is(groups({ group: 'folders' }), ['projects', 'projects', 'projects', 'essays', null], 'by folders: on its top-level folder, a root note on none')
  is(groups({ group: 'none' }), [null, null, null, null, null], 'by nothing: no ground')
  const m = buildModel(g, { view: DEFAULT_GRAPH_VIEW, lanes: LANES })
  is(m.groups.map((x) => x.label), ['GARDEN', 'ESSAYS'], 'a ground is labelled as the chrome sets its lane, in capitals, in the rail order')
  is(m.links, 2, 'the model counts its lines')
  is(m.unlinked, 1, 'and its notes with no link either way')
  is(m.nodes.map((n) => n.degree), [1, 1, 0, 1, 1], 'a note’s degree is the notes it links with, either way')

  const lean = buildModel(g, { view: { ...DEFAULT_GRAPH_VIEW, unlinked: false }, lanes: LANES })
  is(lean.nodes.map((n) => n.id).includes('projects/other.md'), false, 'unlinked off leaves out a note with no links')
  is(lean.unlinked, 0, 'and counts none drawn')
}

/* ---------- threads among their notes ---------- */

{
  const notes = [note('essays/river.md'), note('essays/sea.md'), note('projects/garden/beds.md'), note('inbox/lone.md')]
  const out = new Map([['essays/river.md', ['essays/sea.md']]])
  const threads = new Map([
    ['s1', ['essays/river.md', 'inbox/lone.md']],
    ['s2', ['projects/garden/beds.md']]
  ])
  const g = graphFrom(notes, out, threads)
  const named = [{ id: 's1', title: 'River essay', lane: 'essays' }] // s2 not known by name: not drawn
  const off = buildModel(g, { view: DEFAULT_GRAPH_VIEW, lanes: LANES, threads: named })
  is(off.nodes.filter((n) => n.kind === 'thread').length, 0, 'threads off: no thread is drawn')
  const on = buildModel(g, { view: { ...DEFAULT_GRAPH_VIEW, threads: true }, lanes: LANES, threads: named })
  const t = on.nodes.findIndex((n) => n.kind === 'thread')
  is(on.nodes.filter((n) => n.kind === 'thread').map((n) => [n.id, n.title, n.group]), [['s1', 'River essay', 'essays']], 'threads on: each thread known by name, on its lane')
  is(
    on.edges.filter((e) => e.kind === 'work').map((e) => [on.nodes[e.s].id, on.nodes[e.t].id]),
    [['s1', 'essays/river.md'], ['s1', 'inbox/lone.md']],
    'a thread is drawn to the notes it worked on'
  )
  is(on.links, 1, 'and those are not links: the count is still notes to notes')
  is(on.nodes[t].degree, 2, 'a thread’s degree is its notes')
  const lean = buildModel(g, { view: { group: 'lanes', threads: true, unlinked: false }, lanes: LANES, threads: named })
  is(lean.nodes.some((n) => n.id === 'inbox/lone.md'), true, 'unlinked off still draws a note a drawn thread worked on')
  is(lean.nodes.some((n) => n.id === 'projects/garden/beds.md'), false, 'but not one only an undrawn thread did')
  const byFolder = buildModel(g, { view: { group: 'folders', threads: true, unlinked: true }, lanes: LANES, threads: named })
  is(byFolder.nodes.find((n) => n.kind === 'thread').group, 'essays', 'cut by folders, a thread stands where most of its notes are')
}

/* ---------- the layout: a made-up vault of three lanes and some loose ends ---------- */

function vault(seed, per = 40, loose = 30) {
  const r = chance(seed)
  const notes = []
  const out = new Map()
  for (const l of LANES) for (let i = 0; i < per; i++) notes.push(note(`${l.folder}/n${i}.md`, `${l.name} ${i}`))
  for (let i = 0; i < loose; i++) notes.push(note(`inbox/l${i}.md`, `Loose ${i}`))
  LANES.forEach((l, li) => {
    for (let i = 0; i < per; i++) {
      const t = []
      const k = 1 + Math.floor(r() * 3)
      for (let j = 0; j < k; j++) t.push(`${l.folder}/n${Math.floor(r() * per)}.md`)
      // One note in twenty cites another lane: the lanes are not islands.
      if (r() < 0.05) t.push(`${LANES[(li + 1) % 3].folder}/n${Math.floor(r() * per)}.md`)
      out.set(`${l.folder}/n${i}.md`, t)
    }
  })
  for (let i = 0; i < loose; i++) if (r() < 0.5) out.set(`inbox/l${i}.md`, [`inbox/l${Math.floor(r() * loose)}.md`])
  return { notes, out, g: graphFrom(notes, out) }
}

for (const seed of [1, 2, 3, 4, 5]) {
  const { g } = vault(seed)
  const m = buildModel(g, { view: DEFAULT_GRAPH_VIEW, lanes: LANES })
  is(m.alpha, 1, `vault ${seed}: a model with nothing kept starts hot`)
  const steps = settle(m)
  yes(steps <= 300, `vault ${seed}: it settles and stops`, `${steps} steps`)
  yes(m.nodes.every((n) => Number.isFinite(n.x) && Number.isFinite(n.y)), `vault ${seed}: every node has a place`)

  // The shelf's notes are set out under the graph, not on their lane's
  // ground: the ground is where the laid-out notes stand.
  const mid = {}
  for (const gr of m.groups) {
    const ms = m.nodes.filter((n) => n.group === gr.key && !n.shelf)
    const cx = ms.reduce((s, n) => s + n.x, 0) / ms.length
    const cy = ms.reduce((s, n) => s + n.y, 0) / ms.length
    mid[gr.key] = { cx, cy, r: median(ms.map((n) => Math.hypot(n.x - cx, n.y - cy))) }
  }
  const strays = m.nodes.filter((n) => {
    if (!n.group || n.shelf) return false
    let best = null
    let bd = Infinity
    for (const k in mid) {
      const d = Math.hypot(n.x - mid[k].cx, n.y - mid[k].cy)
      if (d < bd) [best, bd] = [k, d]
    }
    return best !== n.group
  })
  is(strays.map((n) => n.id), [], `vault ${seed}: every lane's note stands nearer its own lane's middle than any other's`)
  const keys = Object.keys(mid)
  for (let i = 0; i < keys.length; i++)
    for (let j = i + 1; j < keys.length; j++) {
      const a = mid[keys[i]]
      const b = mid[keys[j]]
      const d = Math.hypot(a.cx - b.cx, a.cy - b.cy)
      yes(d > a.r + b.r + SPACE, `vault ${seed}: ${keys[i]} and ${keys[j]} stand clear of each other`, `${d.toFixed(0)} apart, ${(a.r + b.r).toFixed(0)} of ground`)
    }

  // Built again with the places it had: nothing new, nothing moves.
  const keep = positions(m)
  const again = buildModel(g, { view: DEFAULT_GRAPH_VIEW, lanes: LANES, keep })
  is([again.fresh, again.alpha], [0, 0], `vault ${seed}: built again with its places, it starts still`)
  yes(
    again.nodes.every((n) => n.x === keep.get(n.id).x && n.y === keep.get(n.id).y),
    `vault ${seed}: and every node is where it was`
  )
}

{
  // The same vault, the same seed: the same picture, so a graph opened twice
  // is not a new puzzle each time.
  const a = buildModel(vault(9).g, { view: DEFAULT_GRAPH_VIEW, lanes: LANES })
  const b = buildModel(vault(9).g, { view: DEFAULT_GRAPH_VIEW, lanes: LANES })
  settle(a)
  settle(b)
  yes(a.nodes.every((n, i) => n.x === b.nodes[i].x && n.y === b.nodes[i].y), 'the same vault lays out the same way twice')
}

/* ---------- a note added moves its neighbourhood, not the vault ---------- */

{
  // Three lanes of forty, so the note added to Essays makes it the biggest —
  // the case that swung the ring.
  const { notes, out, g } = vault(3)
  const m = buildModel(g, { view: DEFAULT_GRAPH_VIEW, lanes: LANES })
  settle(m)
  const keep = positions(m)
  const out2 = new Map(out)
  out2.set('essays/new.md', ['essays/n3.md'])
  const g2 = graphFrom([...notes, note('essays/new.md', 'New one')], out2)
  const m2 = buildModel(g2, { view: DEFAULT_GRAPH_VIEW, lanes: LANES, keep })
  is(m2.fresh, 1, 'one note added is the one node placed afresh')
  yes(m2.alpha > 0 && m2.alpha < 0.1, 'and the layout is warmed a little, not started again', `alpha ${m2.alpha}`)
  const turn = (gr) => Math.atan2(gr.ay, gr.ax)
  const swing = Math.max(...m.groups.map((gr) => Math.abs(turn(gr) - turn(m2.groups.find((x) => x.key === gr.key)))))
  yes(swing < (5 * Math.PI) / 180, 'the lane that becomes the biggest leaves every lane where it stood on the ring', `${((swing * 180) / Math.PI).toFixed(1)}°`)
  const fresh = m2.nodes.find((n) => n.id === 'essays/new.md')
  const near = m2.nodes.find((n) => n.id === 'essays/n3.md')
  yes(Math.hypot(fresh.x - near.x, fresh.y - near.y) <= SPACE, 'the new note starts beside the note it links to', `${Math.hypot(fresh.x - near.x, fresh.y - near.y).toFixed(1)}`)
  settle(m2)
  const moved = m2.nodes.filter((n) => n !== fresh).map((n) => Math.hypot(n.x - keep.get(n.id).x, n.y - keep.get(n.id).y))
  yes(median(moved) < SPACE / 4, 'once settled, the rest of the vault has barely moved', `median ${median(moved).toFixed(1)} of a ${SPACE}-unit note`)
}

/* ---------- a vault the size of a big one ---------- */

{
  // Three thousand notes: the layout is n log n a step, so it settles in the
  // same three hundred steps as thirty notes do, in seconds. The pane spends
  // at most 8 ms of a frame on it, so the picture moves while it settles.
  const { g } = vault(11, 900, 300)
  const t0 = performance.now()
  const m = buildModel(g, { view: DEFAULT_GRAPH_VIEW, lanes: LANES })
  const steps = settle(m)
  const secs = (performance.now() - t0) / 1000
  yes(g.notes.length === 3000 && steps <= 300, 'three thousand notes settle in the same three hundred steps', `${g.notes.length} notes, ${steps} steps`)
  yes(secs < 8, 'and in seconds', `${secs.toFixed(1)} s`)
  yes(m.nodes.every((n) => Number.isFinite(n.x) && Number.isFinite(n.y)), 'every one of them with a place')
  // And none on top of another. Thirty notes never crowd; three thousand do,
  // round the hubs, where the push between notes is outweighed by the pull
  // of the links. Red before the layout parted them: notes overlapping by
  // nearly four units, a dot half under its neighbour.
  const laid = m.nodes.filter((n) => !n.shelf)
  const cell = new Map()
  const at = (x, y) => `${Math.floor(x / 40)},${Math.floor(y / 40)}`
  for (const n of laid) (cell.get(at(n.x, n.y)) ?? cell.set(at(n.x, n.y), []).get(at(n.x, n.y))).push(n)
  let worst = 0
  for (const n of laid) {
    const cx = Math.floor(n.x / 40)
    const cy = Math.floor(n.y / 40)
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (const o of cell.get(`${cx + dx},${cy + dy}`) ?? []) if (o !== n) worst = Math.max(worst, n.r + o.r - Math.hypot(n.x - o.x, n.y - o.y))
  }
  yes(worst <= 0.5, 'and no note on top of another, even round the hubs', `worst overlap ${worst.toFixed(1)} units`)
}

/* ---------- a vault as densely linked as a working one ---------- */

{
  // Sixteen hundred notes, each citing two to eight earlier ones, the
  // well-linked likelier: the shape a vault grows into when every note cites
  // what it builds on. Zoomed out, its notes stand evenly, each with room of
  // its own. Red while a note's push stopped dead at a fixed distance: the
  // notes piled up on circles of that radius round every crowd, bead against
  // bead, one in six pressed against two others. Red too with that edge
  // growing with the vault but still sharp (fewer, bigger circles), and with
  // it smooth but not growing (the middle packed bead against bead).
  const r = chance(17)
  const notes = []
  const out = new Map()
  const ends = []
  for (let i = 0; i < 1600; i++) {
    const path = `${i % 5 === 4 ? 'projects/garden' : 'essays'}/d${i}.md`
    notes.push(note(path, `Dense ${i}`))
    const t = []
    const k = i === 0 ? 0 : 2 + Math.floor(r() * 7)
    for (let j = 0; j < k; j++) {
      const to = ends.length && r() < 0.7 ? ends[Math.floor(r() * ends.length)] : Math.floor(r() * i)
      t.push(notes[to].path)
      ends.push(to, i)
    }
    out.set(path, t)
  }
  const g = graphFrom(notes, out)
  const m = buildModel(g, { view: DEFAULT_GRAPH_VIEW, lanes: LANES })
  const steps = settle(m)
  yes(linkPairs(g) > 3000 && steps <= 300, 'a densely linked vault settles in the same three hundred steps', `${linkPairs(g)} lines, ${steps} steps`)
  const laid = m.nodes.filter((n) => !n.shelf)
  const cell = new Map()
  const at = (x, y) => `${Math.floor(x / 40)},${Math.floor(y / 40)}`
  for (const n of laid) (cell.get(at(n.x, n.y)) ?? cell.set(at(n.x, n.y), []).get(at(n.x, n.y))).push(n)
  // Pressed: within a little more than the least room two notes keep.
  const pressed = laid.filter((n) => {
    const cx = Math.floor(n.x / 40)
    const cy = Math.floor(n.y / 40)
    let close = 0
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (const o of cell.get(`${cx + dx},${cy + dy}`) ?? []) if (o !== n && Math.hypot(n.x - o.x, n.y - o.y) - n.r - o.r < 6) close++
    return close >= 2
  })
  yes(
    pressed.length <= laid.length / 100,
    'and its notes stand evenly, not bead against bead on circles',
    `${pressed.length} of ${laid.length} notes pressed against two others`
  )

  // What holds it: the push fades out with no step, and reaches as far as
  // the picture is wide.
  const R2 = 1000 ** 2
  is([fade(0, R2), fade(R2 / 4, R2), fade(R2, R2), fade(R2 * 2, R2)], [1, 1, 0, 0], "a note's push is whole to half its reach and nothing past it")
  let jump = 0
  for (let k = 1; k <= 1000; k++) jump = Math.max(jump, Math.abs(fade((k / 1000) * R2, R2) - fade(((k - 1) / 1000) * R2, R2)))
  yes(jump < 0.005, 'and fades out between with no step', `largest step ${jump.toFixed(4)}`)
  is(reachOf(30), SPACE * 14, 'a small vault keeps the reach it had')
  yes(Math.abs(reachOf(40000) / reachOf(10000) - 2) < 1e-9, 'a big one reaches with the square root of its notes, as its picture widens', `${reachOf(10000).toFixed(0)} → ${reachOf(40000).toFixed(0)}`)
}

/* ---------- the find: ⌘K's rule ---------- */

{
  const notes = [
    note('people/krakow-trip.md', 'Kraków trip'),
    note('reading/river-notes.md', 'River notes'),
    note('reading/notes-on-a-river.md', 'Notes on a river'),
    note('essays/rivers.md', 'Rivers'),
    note('essays/hub.md', 'Hub')
  ]
  const out = new Map([
    ['essays/hub.md', ['reading/notes-on-a-river.md', 'essays/rivers.md']],
    ['essays/rivers.md', ['reading/notes-on-a-river.md']]
  ])
  const g = graphFrom(notes, out, new Map([['t', ['essays/hub.md']]]))
  const m = buildModel(g, { view: { ...DEFAULT_GRAPH_VIEW, threads: true }, lanes: [], threads: [{ id: 't', title: 'River thread', lane: null }] })
  const ids = (q) => findIn(m, q).map((i) => m.nodes[i].id)
  is(ids('krakow'), ['people/krakow-trip.md'], 'diacritics fold: krakow finds Kraków')
  is(ids('river notes'), ['reading/river-notes.md', 'reading/notes-on-a-river.md'], 'the phrase beats every word somewhere')
  is(ids('river'), ['reading/notes-on-a-river.md', 'essays/rivers.md', 'reading/river-notes.md'], 'among equals, the more linked note first')
  is(ids('thread'), [], 'a thread is not a note to find')
  is(ids('   '), [], 'nothing typed finds nothing')
}

/* ---------- looking: fit, zoom, and what is under the pointer ---------- */

{
  const { g } = vault(4, 12, 6)
  const m = buildModel(g, { view: DEFAULT_GRAPH_VIEW, lanes: LANES })
  settle(m)
  const W = 640
  const H = 480
  const PAD = 40
  const v = fit(m, W, H, PAD)
  const inside = m.nodes.every((n) => {
    const x = n.x * v.k + v.x
    const y = n.y * v.k + v.y
    const r = n.r * v.k
    return x - r >= PAD - 0.5 && x + r <= W - PAD + 0.5 && y - r >= PAD - 0.5 && y + r <= H - PAD + 0.5
  })
  yes(inside, 'fit shows every note whole inside the padding')
  const one = fit(m, W, H, PAD, [0])
  is(one.k, 2.2, 'fit to one note stops short of filling the pane with it')
  yes(Math.abs(m.nodes[0].x * one.k + one.x - W / 2) < 1e-6 && Math.abs(m.nodes[0].y * one.k + one.y - H / 2) < 1e-6, 'and puts it in the middle')
  is(fit({ nodes: [] }, W, H), { k: 1, x: W / 2, y: H / 2 }, 'fit with nothing to show is the middle, unzoomed')

  const z = zoomAt({ k: 1, x: 10, y: 20 }, 2, 300, 200)
  const before = { x: (300 - 10) / 1, y: (200 - 20) / 1 }
  is([(300 - z.x) / z.k, (200 - z.y) / z.k], [before.x, before.y], 'a zoom keeps the point under the pointer where it is')
  is(zoomAt({ k: 1, x: 0, y: 0 }, 1e6, 0, 0).k, ZOOM_MAX, 'zoom in stops')
  is(zoomAt({ k: 1, x: 0, y: 0 }, 1e-6, 0, 0).k, ZOOM_MIN, 'zoom out stops')

  const pts = {
    nodes: [
      { x: 0, y: 0, r: 5 },
      { x: 8, y: 0, r: 5 },
      { x: 100, y: 100, r: 3 }
    ]
  }
  const at1 = { k: 1, x: 0, y: 0 }
  is(nodeAt(pts, at1, 0, 0), 0, 'the node under its own centre')
  is(nodeAt(pts, at1, 5, 0), 1, 'of two discs over the point, the nearer centre')
  is(nodeAt(pts, at1, 106, 100), 2, 'a few pixels past a small disc still hits it')
  is(nodeAt(pts, at1, 50, 50), -1, 'empty ground is no node')
  const far = { k: 0.1, x: 0, y: 0 }
  is(nodeAt(pts, far, 10.6, 10), 2, 'zoomed out, the slack is in pixels, not graph units')
}

/* ---------- the ground's outline, and labels that do not collide ---------- */

{
  const square = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 10 },
    { x: 0, y: 10 },
    { x: 5, y: 5 },
    { x: 5, y: 0 }
  ]
  is(hull(square), [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }], 'the hull is the corners, counter-clockwise, no point inside or on an edge')
  is(hull([{ x: 1, y: 1 }, { x: 0, y: 0 }]), [{ x: 0, y: 0 }, { x: 1, y: 1 }], 'two points are their own outline')
  is(
    placeLabels([
      { x: 0, y: 0, w: 50, h: 10 },
      { x: 40, y: 5, w: 50, h: 10 },
      { x: 60, y: 0, w: 20, h: 10 },
      { x: 0, y: 20, w: 50, h: 10 }
    ]),
    [true, false, true, true],
    'a label that would cover one already drawn is left out; the first is never the one dropped'
  )
  is(
    placeFirst([
      [{ x: 0, y: 0, w: 50, h: 10 }],
      [
        { x: 10, y: 0, w: 50, h: 10 },
        { x: 0, y: 12, w: 50, h: 10 }
      ],
      [{ x: 20, y: 5, w: 10, h: 10 }]
    ]),
    [0, 1, -1],
    'a label whose first place is taken takes its next; one with nowhere left is left out'
  )
  is(placeFirst([[{ x: 0, y: 0, w: 10, h: 10 }]], [{ x: 5, y: 5, w: 10, h: 10 }]), [-1], 'and what is already down — a lane’s name — is not covered')
}

/* ---------- orderly: nothing on top of anything, loose notes on a shelf ---------- */

for (const seed of [1, 2, 3]) {
  const { g } = vault(seed)
  const m = buildModel(g, { view: DEFAULT_GRAPH_VIEW, lanes: LANES })
  settle(m)
  const laid = m.nodes.filter((n) => !n.shelf)
  let worst = 0
  for (let i = 0; i < laid.length; i++)
    for (let j = i + 1; j < laid.length; j++) {
      const a = laid[i]
      const b = laid[j]
      worst = Math.max(worst, a.r + b.r - Math.hypot(a.x - b.x, a.y - b.y))
    }
  yes(worst <= 0.5, `vault ${seed}: once settled, no two notes overlap`, `worst overlap ${worst.toFixed(1)} units`)

  const loose = m.nodes.filter((n) => n.kind === 'note' && m.adj[m.nodes.indexOf(n)].length === 0)
  is(
    m.shelf.map((i) => m.nodes[i].id).sort(),
    loose.map((n) => n.id).sort(),
    `vault ${seed}: the shelf holds the notes with no links, and only them`
  )
  const bottom = Math.max(...laid.map((n) => n.y + n.r))
  yes(
    m.shelf.every((i) => m.nodes[i].y > bottom + SPACE),
    `vault ${seed}: the shelf stands under every laid-out note, with room for its name between`
  )
  const shelfOrder = m.shelf.map((i) => m.nodes[i])
  const rank = (n) => (n.group === null ? 99 : m.groups.findIndex((gr) => gr.key === n.group))
  yes(
    shelfOrder.every((n, k) => !k || rank(shelfOrder[k - 1]) < rank(n) || (rank(shelfOrder[k - 1]) === rank(n) && shelfOrder[k - 1].title.localeCompare(n.title) <= 0)),
    `vault ${seed}: in order — by ground as the ring goes, then by title`
  )
  let tight = Infinity
  for (let a = 0; a < shelfOrder.length; a++)
    for (let b = a + 1; b < shelfOrder.length; b++)
      tight = Math.min(tight, Math.hypot(shelfOrder[a].x - shelfOrder[b].x, shelfOrder[a].y - shelfOrder[b].y))
  yes(tight >= SHELF_STEP - 1e-6, `vault ${seed}: a step apart, each from the next`, `${tight.toFixed(1)}`)
  const cols = new Set(shelfOrder.map((n) => n.x.toFixed(3))).size
  const rows = new Set(shelfOrder.map((n) => n.y.toFixed(3))).size
  yes(shelfOrder.length < 9 || cols >= rows, `vault ${seed}: a block wider than it is deep, not one long line or a tower`, `${cols}×${rows}`)
}

{
  // A vault of nothing but loose notes is still drawn — all of it shelf.
  const g = graphFrom([note('a.md'), note('b.md'), note('c.md')], new Map())
  const m = buildModel(g, { view: DEFAULT_GRAPH_VIEW, lanes: [] })
  is([m.shelf.length, m.alpha], [3, 0], 'a vault with no links is all shelf, and has nothing to lay out')
  settle(m)
  yes(m.nodes.every((n) => Number.isFinite(n.x) && Number.isFinite(n.y)), 'and every note on it has a place')
  const off = buildModel(g, { view: { ...DEFAULT_GRAPH_VIEW, unlinked: false }, lanes: [] })
  is(off.nodes.length, 0, 'loose notes off: the shelf is not drawn')
}

{
  // A note on the shelf is passed over when a filter steps it back.
  const pts = { nodes: [{ x: 0, y: 0, r: 5 }, { x: 20, y: 0, r: 5 }] }
  is(nodeAt(pts, { k: 1, x: 0, y: 0 }, 0, 0, 4, (i) => i === 0), -1, 'a note a filter stepped back is not under the pointer')
  is(nodeAt(pts, { k: 1, x: 0, y: 0 }, 20, 0, 4, (i) => i === 0), 1, 'the rest still are')
}

{
  // Edited, carried through from the index; a note without it has none.
  const g = graphFrom([{ path: 'a.md', title: 'A', folder: '.', edited: 1700000000000 }, note('b.md')], new Map([['a.md', ['b.md']]]))
  is([g.notes[0].edited, 'edited' in g.notes[1]], [1700000000000, false], 'a note keeps when it was written, for the panel’s filter')
}

{
  // A read that says what the last one said is the same graph: kept, so the
  // picture is not built again for it. Anything it draws or filters by is not.
  const read = () =>
    graphFrom(
      [{ path: 'a.md', title: 'Oslo', folder: '.', edited: 5 }, note('b.md'), note('c.md')],
      new Map([['a.md', ['b.md']], ['b.md', ['c.md']]]),
      new Map([['t1', ['a.md', 'c.md']]])
    )
  const g = read()
  is(sameGraph(g, read()), true, 'the same vault read twice is the same graph')
  const edit = (f) => {
    const x = structuredClone(g)
    f(x)
    return sameGraph(g, x)
  }
  is(
    [
      edit((x) => (x.notes[0].title = 'Vienna')),
      edit((x) => (x.notes[0].edited = 6)),
      edit((x) => (x.notes[1].folder = 'garden')),
      edit((x) => x.notes.push(note('d.md'))),
      edit((x) => (x.links[1] = [2, 1])),
      edit((x) => x.links.pop()),
      edit((x) => (x.threads[0].notes = [0])),
      edit((x) => (x.threads[0].id = 't2'))
    ],
    new Array(8).fill(false),
    'a title, a time, a folder, a note, a link turned round or gone, a thread’s notes or its id: another graph'
  )
}

/* ---------- the vault's shape ---------- */

const mk = (n, links) => ({ notes: Array.from({ length: n }, (_, i) => note(`n${i}.md`)), links, threads: [] })
const r3 = (xs) => xs.map((x) => Math.round(x * 1000) / 1000)

{
  const a = adjacency(mk(4, [[0, 1], [1, 0], [1, 2], [2, 2], [3, 9]]))
  is(a.adj, [[1], [0, 2], [1], []], 'neighbours either way, a pair once, never a note itself, never a note not there')
  is([a.out[1], a.in[1]], [[0, 2], [0]], 'and which way each link goes')
}

{
  // A mainland of five in a line, an island of three, two loose notes.
  const s = shapeOf(mk(10, [[0, 1], [1, 2], [2, 3], [3, 4], [5, 6], [6, 7]]))
  is(s.parts, [[0, 1, 2, 3, 4], [5, 6, 7]], 'the parts: notes joined by links, biggest first')
  is([s.main, s.islands, s.loose], [0, [1], [8, 9]], 'the biggest is the mainland, the rest islands, a note with no links loose')
  is(s.partOf, [0, 0, 0, 0, 0, 1, 1, 1, -1, -1], 'each note knows its part')
  is(s.holds, [0, 1, 2, 1, 0, 0, 1, 0, 0, 0], 'a note holds the notes that would lose the rest without it')
  is(r3(s.between.slice(0, 5)), [0, 0.5, 0.667, 0.5, 0], 'the share of the ways between other notes that run through each, in a line')
  is(s.keystones, [2, 1, 3], 'the keystones, most travelled first')
}

{
  // The middle of a three-note island beside a mainland of twelve in a ring:
  // the one way through it is one of the island's, and next to the
  // mainland's sixty-six pairs it is not a keystone's share.
  const L = []
  for (let i = 0; i < 12; i++) L.push([i, (i + 1) % 12])
  L.push([12, 13], [13, 14])
  const s = shapeOf(mk(15, L))
  yes(
    s.between[13] < KEYSTONE_SHARE && !s.keystones.includes(13),
    'the middle of a small island is not mistaken for a keystone: its share is of the mainland’s ways',
    `${s.between[13]}`
  )
}

{
  // A star: everything hangs on the middle.
  const s = shapeOf(mk(6, [[0, 1], [0, 2], [0, 3], [0, 4], [0, 5]]))
  is([s.holds[0], s.between[0], s.keystones], [4, 1, [0]], 'a star’s middle holds all but one of the rest, every way runs through it, and it is the one keystone')
}

{
  // Two clusters of five, every note linked to every other, joined by one
  // note between them: that note and the two it joins are what holds it.
  const L = []
  for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) L.push([i, j], [i + 6, j + 6])
  L.push([4, 5], [5, 6])
  const s = shapeOf(mk(11, L))
  is(s.keystones, [5, 4, 6], 'the bridge and its two ends are the keystones, the bridge first')
  is([s.holds[4], s.holds[5], s.holds[6]], [4, 5, 4], 'and each holds the far cluster on')
  is(s.between.filter((b, i) => ![4, 5, 6].includes(i)), new Array(8).fill(0), 'inside a cluster no way runs through anyone')
  const c = clustersOf(s.adj)
  yes(new Set(c.slice(0, 5)).size === 1 && new Set(c.slice(7)).size === 1 && c[0] !== c[8], 'clusters: each tight group is one cluster, the two apart', JSON.stringify(c))
  is(clustersOf(s.adj), c, 'clusters come out the same every time')
  is(clustersOf(mk(3, [[0, 1]]).links.length ? adjacency(mk(3, [[0, 1]])).adj : []), [0, 0, -1], 'a loose note is in no cluster')
}

{
  // Every note linked to every other: nothing stands out.
  const L = []
  for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) L.push([i, j])
  const s = shapeOf(mk(6, L))
  is([s.keystones, s.holds.every((h) => h === 0)], [[], true], 'a vault where every note links every other has no keystone, and no note holds another on')
  is(shapeOf(mk(3, [])).keystones, [], 'nor does a vault with no links')
}

{
  is([keystoneCap(25), keystoneCap(400), keystoneCap(1e6)], [3, 7, 12], 'more keystones in a bigger vault, never more than twelve')
  // Past EXACT_UP_TO linked notes the ways are counted from a sample:
  // seeded, so the same vault gives the same keystones, and the hub of a
  // vault of stars is still the first.
  const n = EXACT_UP_TO + 300
  const L = []
  for (let i = 1; i < n; i++) L.push([i, i % 40 === 0 ? 0 : i - (i % 40)])
  const g = mk(n, L)
  const a = pathsThrough(adjacency(g).adj, 3)
  const b = pathsThrough(adjacency(g).adj, 3)
  is([a.sampled, a.through.slice(0, 50)], [true, b.through.slice(0, 50)], 'a big vault is sampled, the same way twice')
  is(shapeOf(g).keystones[0], 0, 'and the hub everything hangs on is still the first keystone')
}

{
  const { adj } = adjacency(mk(7, [[0, 1], [1, 2], [0, 3], [3, 2], [2, 4], [5, 6]]))
  is(pathBetween(adj, 0, 4), [0, 1, 2, 4], 'the shortest way, the lower-numbered note on a tie')
  is(pathBetween(adj, 0, 6), null, 'no way between a note and an island')
  is(pathBetween(adj, 2, 2), [2], 'a note is its own way to itself')
  is([...stepsFrom(adj, 0, 2)].sort((x, y) => x[0] - y[0]), [[0, 0], [1, 1], [2, 2], [3, 1]], 'how many steps each note within two is')
  is(sharedNeighbours(adj, 0), [{ i: 2, common: 2 }], 'the note that shares two neighbours and has no link is the one to put beside it')
  is(sharedNeighbours(adj, 1), [{ i: 3, common: 2 }], 'and the same from the other side')
  const groupOf = (i) => ['a', 'a', 'b', 'b', null, 'a', 'a'][i]
  is(
    crossings(adj, groupOf),
    [
      { a: 'a', b: 'b', links: 2 },
      { a: 'b', b: null, links: 1 }
    ],
    'the links between grounds, each pair once, the most first; a note no ground holds counts as one'
  )
}

{
  // On a made-up vault: the three lanes are found as three clusters, near enough.
  const { g } = vault(2)
  const c = clustersOf(adjacency(g).adj)
  const lanes = ['projects/garden', 'essays', 'projects/kitchen']
  const pure = lanes.map((folder) => {
    const ids = g.notes.map((n, i) => (n.path.startsWith(folder) ? c[i] : -2)).filter((x) => x >= 0)
    const count = new Map()
    for (const x of ids) count.set(x, (count.get(x) ?? 0) + 1)
    return Math.max(...count.values()) / ids.length
  })
  yes(pure.every((x) => x >= 0.4), 'each lane’s notes mostly fall in a few clusters of their own', JSON.stringify(pure.map((x) => x.toFixed(2))))
  const m = buildModel(g, { view: { ...DEFAULT_GRAPH_VIEW, group: 'clusters' }, lanes: LANES })
  yes(m.groups.length >= 2 && m.groups.every((gr) => gr.size >= 3), 'cut by clusters, each cluster of three or more is a ground', `${m.groups.length} grounds`)
  yes(
    m.groups.every((gr) => gr.label === m.nodes.find((n) => n.id === gr.key).title.toUpperCase().slice(0, 26) || gr.label.endsWith('…')),
    'named for its most linked note, in capitals'
  )
}

console.log(failed ? `\n${failed} failed, ${passed} held` : `graph: all ${passed} held`)
process.exit(failed ? 1 : 0)
