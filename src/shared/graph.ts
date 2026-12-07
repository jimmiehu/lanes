import { fold, parseQuery, rank } from './find.ts'
import { laneLabel, laneOfPath, type LaneLike } from './lanes.ts'
import { adjacency, clustersOf } from './graphShape.ts'

/**
 * THE GRAPH: every note in the vault as a point, every `[[link]]` between two
 * of them as a line, and the lanes as the ground they stand on.
 *
 * The links are the note index's own — `outlinks`, the map the details
 * panel's LINKED FROM and its Backlinks count are read from — so the graph
 * and the panel cannot disagree about what links to what: there is one map
 * and two ways of looking at it. A link is a `[[wikilink]]` that resolves to a
 * note; a note that links to itself is not a line anywhere.
 *
 * Everything here is pure — no DOM, no electron, no clock, and its one source
 * of chance seeded — so checks/graph.mjs can hold the shape of the model, the
 * layout and the find in node. The pane that draws it is
 * renderer/components/GraphPane.tsx.
 */

/* ---------- what main hands over ---------- */

export interface GraphNoteRef {
  path: string
  title: string
  /** As a NoteRef has it: `dirname`, so `.` for the vault's root. */
  folder: string
  /** When the note was last written, ms — what the panel's "edited" filter reads. 0 or absent: not known. */
  edited?: number
}

/** One thread's notes, by index into `notes` — the ones its details list as NOTES IN CONTEXT. */
export interface GraphThreadRef {
  id: string
  notes: number[]
}

/** The vault as a graph, as `lanes:graph` answers. Indices, not paths, so a big vault is a small message. */
export interface VaultGraph {
  notes: GraphNoteRef[]
  /** `[from, to]` into `notes`: one per note a body links out to, deduped, never a note to itself. */
  links: [number, number][]
  /** Each thread's notes. Roots only: a thread's paths are one conversation, and one point. */
  threads: GraphThreadRef[]
}

/**
 * The graph out of the note index's two maps. Pure, so the one rule for "what
 * is a line" is held by a check rather than believed: a link whose target is
 * not a note in `notes` is dropped, a note to itself is dropped, and a pair
 * named twice is one line.
 */
export function graphFrom(
  notes: readonly GraphNoteRef[],
  outlinks: ReadonlyMap<string, readonly string[]>,
  threads: ReadonlyMap<string, readonly string[]> = new Map()
): VaultGraph {
  const at = new Map<string, number>()
  notes.forEach((n, i) => at.set(n.path, i))
  const links: [number, number][] = []
  const seen = new Set<string>()
  for (const [from, targets] of outlinks) {
    const a = at.get(from)
    if (a === undefined) continue
    for (const to of targets) {
      const b = at.get(to)
      if (b === undefined || b === a) continue
      const key = `${a}>${b}`
      if (seen.has(key)) continue
      seen.add(key)
      links.push([a, b])
    }
  }
  const out: GraphThreadRef[] = []
  for (const [id, paths] of threads) {
    const idx = [...new Set(paths.map((p) => at.get(p)).filter((i): i is number => i !== undefined))]
    if (idx.length) out.push({ id, notes: idx })
  }
  return {
    notes: notes.map((n) =>
      n.edited ? { path: n.path, title: n.title, folder: n.folder, edited: n.edited } : { path: n.path, title: n.title, folder: n.folder }
    ),
    links,
    threads: out
  }
}

/**
 * Whether two reads of the vault say the same thing: the same notes, titles,
 * folders and times, the same links and the same threads, in the same order.
 * A read that changes nothing keeps the graph it would replace, so nothing is
 * built or worked out again for it — and nothing the pointer lit goes out.
 */
export function sameGraph(a: VaultGraph, b: VaultGraph): boolean {
  if (a === b) return true
  if (a.notes.length !== b.notes.length || a.links.length !== b.links.length || a.threads.length !== b.threads.length) return false
  for (let i = 0; i < a.notes.length; i += 1) {
    const x = a.notes[i]
    const y = b.notes[i]
    if (x.path !== y.path || x.title !== y.title || x.folder !== y.folder || (x.edited ?? 0) !== (y.edited ?? 0)) return false
  }
  for (let i = 0; i < a.links.length; i += 1) if (a.links[i][0] !== b.links[i][0] || a.links[i][1] !== b.links[i][1]) return false
  for (let i = 0; i < a.threads.length; i += 1) {
    const x = a.threads[i]
    const y = b.threads[i]
    if (x.id !== y.id || x.notes.length !== y.notes.length || x.notes.some((n, k) => n !== y.notes[k])) return false
  }
  return true
}

/**
 * How many lines the graph draws: links counted once a pair, so two notes
 * that link to each other are one line, and one link — what the head and the
 * details panel say.
 */
export function linkPairs(g: VaultGraph): number {
  const pair = new Set<string>()
  for (const [a, b] of g.links) pair.add(a < b ? `${a}:${b}` : `${b}:${a}`)
  return pair.size
}

/* ---------- the model the pane lays out ---------- */

/**
 * What the ground is cut by: the lanes, the vault's top-level folders, the
 * clusters its links make (graphShape.ts's `clustersOf`), or nothing.
 */
export type GraphGroup = 'lanes' | 'folders' | 'clusters' | 'none'

/** The "edited" filter's choices, in days: 0 is any time. */
export const EDITED_DAYS = [0, 7, 30, 90] as const
export type EditedDays = (typeof EDITED_DAYS)[number]

/** How the graph is looked at — kept in the state file, so it opens the way it was left. */
export interface GraphView {
  group: GraphGroup
  /** Threads drawn among the notes they worked on. */
  threads: boolean
  /** Notes with no link in or out, set out on the shelf under the graph. */
  unlinked: boolean
  /** The panel beside the graph: the vault's shape, the note picked, the filters. */
  panel: boolean
  /** Keystones drawn in their colour and always named. */
  keystones: boolean
  /** Islands drawn round with a dashed line and named. */
  islands: boolean
  /** Only notes written in the last this many days stand out; 0 is any time. */
  edited: EditedDays
  /** Grounds stepped back — lane ids, folders, clusters; '' for the notes no ground holds. */
  hidden: string[]
}

export const DEFAULT_GRAPH_VIEW: GraphView = {
  group: 'lanes',
  threads: false,
  unlinked: true,
  panel: true,
  keystones: true,
  islands: true,
  edited: 0,
  hidden: []
}

/** A graph view out of whatever the state file holds: each field its own, or the default's. */
export function graphViewIn(v: unknown): GraphView {
  const o = (typeof v === 'object' && v !== null ? v : {}) as Record<string, unknown>
  const flag = (k: 'threads' | 'unlinked' | 'panel' | 'keystones' | 'islands'): boolean =>
    typeof o[k] === 'boolean' ? (o[k] as boolean) : DEFAULT_GRAPH_VIEW[k]
  return {
    group:
      o.group === 'lanes' || o.group === 'folders' || o.group === 'clusters' || o.group === 'none' ? o.group : DEFAULT_GRAPH_VIEW.group,
    threads: flag('threads'),
    unlinked: flag('unlinked'),
    panel: flag('panel'),
    keystones: flag('keystones'),
    islands: flag('islands'),
    edited: (EDITED_DAYS as readonly unknown[]).includes(o.edited) ? (o.edited as EditedDays) : DEFAULT_GRAPH_VIEW.edited,
    hidden: Array.isArray(o.hidden)
      ? [...new Set(o.hidden.filter((h): h is string => typeof h === 'string' && h.length <= 512))].slice(0, 200)
      : []
  }
}

export interface GNode {
  kind: 'note' | 'thread'
  /** A vault path for a note, a session id for a thread. */
  id: string
  title: string
  /** A note's folder; a thread's is empty. */
  folder: string
  /** The ground it stands on, or null for none. */
  group: string | null
  /** A note's index in the graph's `notes`; -1 for a thread. */
  note: number
  /** A note with no line to anything drawn: set out on the shelf under the graph, out of the layout. */
  shelf: boolean
  x: number
  y: number
  vx: number
  vy: number
  /** Held where a drag put it, until the drag lets go. */
  fx: number | null
  fy: number | null
  /** Links in and out, other notes only. A thread's is the notes it worked on. */
  degree: number
  /** Drawn radius, in the graph's own units. */
  r: number
}

export interface GEdge {
  s: number
  t: number
  /** `link` is a `[[link]]` between notes; `work` is a thread to a note it worked on. */
  kind: 'link' | 'work'
}

export interface GGroup {
  key: string
  /** As the chrome sets a lane — in capitals. */
  label: string
  /** Where its notes are pulled to. */
  ax: number
  ay: number
  size: number
}

export interface GraphModel {
  nodes: GNode[]
  edges: GEdge[]
  groups: GGroup[]
  /** Each node's neighbours, by index — hover lights a node and these. */
  adj: number[][]
  /** The shelf's notes, by index, in the order they stand on it: by ground, then by title. */
  shelf: number[]
  /** How much the layout still has to move: 1 is a cold start, below ALPHA_MIN it is still. */
  alpha: number
  /** Where alpha is heading: 0 at rest, raised while something is dragged. */
  alphaTarget: number
  /** Links in the model, notes to notes. */
  links: number
  /** Notes with no link either way. */
  unlinked: number
  /** Nodes that had no place kept for them, and were placed afresh. */
  fresh: number
  /** The seeded chance the layout uses, carried so a merge goes on from where it was. */
  seed: number
}

export interface ThreadLike {
  id: string
  title: string
  lane: string | null
}

export interface ModelOptions {
  view: GraphView
  lanes: readonly LaneLike[]
  /** The threads the renderer knows by name; one not here is not drawn. */
  threads?: readonly ThreadLike[]
  /** Where each node stood last time, by id: kept, so a change to the vault moves only what changed. */
  keep?: ReadonlyMap<string, { x: number; y: number }>
  seed?: number
}

/** A note's radius: a hub is bigger, by the square root, so a note with forty links is not a planet. */
export const radiusOf = (degree: number): number => 3.2 + Math.min(11, Math.sqrt(degree) * 1.7)

/** The top-level folder a path is under, or null for a note at the vault's root. */
export function topFolder(path: string): string | null {
  const at = path.indexOf('/')
  return at > 0 ? path.slice(0, at) : null
}

/** A small, fast, seeded chance — mulberry32 — so the same vault lays out the same way twice. */
export function chance(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * The spacing everything else is measured in: the room a typical node takes.
 * The groups' ring grows with the square root of the vault, so thirty notes
 * and three thousand both open as a picture rather than a dot or a wall.
 */
export const SPACE = 34

/**
 * The model for one graph and one way of looking at it. Positions in `keep`
 * are kept; a node new to the model starts beside a neighbour that already
 * has a place, or at its group's anchor, never at the origin on top of
 * everything else.
 */
export function buildModel(g: VaultGraph, opts: ModelOptions): GraphModel {
  const { view } = opts
  const keep = opts.keep ?? new Map()
  const seed = opts.seed ?? 7

  // Degrees first, over every link: whether a note is unlinked is a fact
  // about the vault, not about what is drawn.
  const deg = new Array<number>(g.notes.length).fill(0)
  const pair = new Set<string>()
  const undirected: [number, number][] = []
  for (const [a, b] of g.links) {
    const key = a < b ? `${a}:${b}` : `${b}:${a}`
    if (pair.has(key)) continue
    pair.add(key)
    undirected.push([a, b])
    deg[a] += 1
    deg[b] += 1
  }

  const named = new Map((opts.threads ?? []).map((t) => [t.id, t]))
  const works = view.threads ? g.threads.filter((t) => named.has(t.id)) : []
  const worked = new Set<number>()
  for (const t of works) for (const n of t.notes) worked.add(n)

  // A note with no links is left out when asked — unless a thread drawn
  // beside it worked on it, which is a line of its own.
  const shown: number[] = []
  const slot = new Array<number>(g.notes.length).fill(-1)
  g.notes.forEach((_, i) => {
    if (!view.unlinked && deg[i] === 0 && !worked.has(i)) return
    slot[i] = shown.length
    shown.push(i)
  })

  // Clusters are found over the whole vault's links, as islands are: what
  // hangs together is a fact about the vault, whatever is drawn. A cluster is
  // named for its most linked note, and keyed by that note's path, so it
  // keeps its place on the ring while the vault changes round it. Fewer than
  // three notes is not a cluster: those stand in the middle with the rest.
  const clusterKey = new Map<number, string>()
  const clusterName = new Map<string, string>()
  if (view.group === 'clusters') {
    const of = clustersOf(adjacency(g).adj, seed)
    const members = new Map<number, number[]>()
    of.forEach((c, i) => {
      if (c < 0) return
      const list = members.get(c)
      if (list) list.push(i)
      else members.set(c, [i])
    })
    for (const list of members.values()) {
      if (list.length < 3) continue
      const hub = list.reduce((a, b) =>
        deg[b] > deg[a] || (deg[b] === deg[a] && g.notes[b].title.localeCompare(g.notes[a].title) < 0) ? b : a
      )
      const key = g.notes[hub].path
      clusterName.set(key, g.notes[hub].title)
      for (const i of list) clusterKey.set(i, key)
    }
  }

  const groupOf = (i: number): string | null => {
    const path = g.notes[i].path
    if (view.group === 'lanes') return laneOfPath(path, opts.lanes)?.id ?? null
    if (view.group === 'folders') return topFolder(path)
    if (view.group === 'clusters') return clusterKey.get(i) ?? null
    return null
  }

  const nodes: GNode[] = shown.map((i) => {
    const n = g.notes[i]
    return {
      kind: 'note',
      id: n.path,
      title: n.title,
      folder: n.folder,
      group: groupOf(i),
      note: i,
      shelf: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      fx: null,
      fy: null,
      degree: deg[i],
      r: radiusOf(deg[i])
    }
  })
  const edges: GEdge[] = []
  for (const [a, b] of undirected) {
    if (slot[a] < 0 || slot[b] < 0) continue
    edges.push({ s: slot[a], t: slot[b], kind: 'link' })
  }
  for (const t of works) {
    const notes = t.notes.map((n) => slot[n]).filter((s) => s >= 0)
    if (!notes.length) continue
    const info = named.get(t.id)!
    // A thread stands in its lane. Cut by folders, it stands in the folder
    // most of its notes are in; cut by nothing, nowhere in particular.
    let group: string | null = null
    if (view.group === 'lanes') group = info.lane && opts.lanes.some((l) => l.id === info.lane) ? info.lane : null
    else if (view.group === 'folders') {
      const count = new Map<string, number>()
      for (const s of notes) {
        const k = nodes[s].group
        if (k) count.set(k, (count.get(k) ?? 0) + 1)
      }
      let best = 0
      for (const [k, c] of count) if (c > best) [group, best] = [k, c]
    }
    const at = nodes.length
    nodes.push({
      kind: 'thread',
      id: t.id,
      title: info.title,
      folder: '',
      group,
      note: -1,
      shelf: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      fx: null,
      fy: null,
      degree: notes.length,
      r: 3.4
    })
    for (const s of notes) edges.push({ s: at, t: s, kind: 'work' })
  }

  const adj: number[][] = nodes.map(() => [])
  for (const e of edges) {
    adj[e.s].push(e.t)
    adj[e.t].push(e.s)
  }
  // A note with no line to anything drawn has nothing to stand beside: it is
  // set out on the shelf under the graph, in order, rather than scattered
  // round the edge of the picture by the push of everything else.
  nodes.forEach((n, i) => {
    if (n.kind === 'note' && !adj[i].length) n.shelf = true
  })

  // The ground, round a ring from the top — and the middle left for the notes
  // no lane holds, which is where a reader's eye goes first and where the
  // loose ends of a vault usually are. Lanes go round in the rail's order and
  // folders in the alphabet's, never by size: a lane that gains the note that
  // makes it the biggest must not swing every lane to a new place, when the
  // promise is that a change to the vault moves only what changed.
  const sizes = new Map<string, number>()
  for (const n of nodes) if (n.group && !n.shelf) sizes.set(n.group, (sizes.get(n.group) ?? 0) + 1)
  const label = (key: string): string => {
    if (view.group === 'lanes') {
      const lane = opts.lanes.find((l) => l.id === key)
      return lane ? laneLabel(lane) : key.toUpperCase()
    }
    if (view.group === 'clusters') {
      const name = (clusterName.get(key) ?? key).toUpperCase()
      return name.length > 26 ? `${name.slice(0, 25)}…` : name
    }
    return key.toUpperCase()
  }
  const railAt = new Map(opts.lanes.map((l, i) => [l.id, i]))
  const keys = [...sizes.keys()].sort((a, b) =>
    view.group === 'lanes' ? (railAt.get(a) ?? Infinity) - (railAt.get(b) ?? Infinity) || a.localeCompare(b) : a.localeCompare(b)
  )
  const loose = nodes.filter((n) => !n.shelf).length - [...sizes.values()].reduce((s, v) => s + v, 0)
  // The ring is as big as the groups need: round enough to seat each one's
  // disc beside the next without overlapping, and clear of the loose notes'
  // disc in the middle. A group's disc grows with the square root of its
  // notes, as the area they settle into does.
  const disc = (n: number): number => SPACE * Math.sqrt(n) * 0.8 + SPACE
  const discs = keys.map((k) => disc(sizes.get(k)!))
  const around = discs.reduce((s, d) => s + d * 2 + SPACE, 0) / (Math.PI * 2)
  const clear = (loose ? disc(loose) : 0) + Math.max(0, ...discs) + SPACE
  const ring = keys.length <= 1 && !loose ? 0 : Math.max(around, clear)
  // Each group takes an arc of the ring as wide as its disc, so a big lane
  // and a small one sit evenly spaced edge to edge, not centre to centre.
  const total = discs.reduce((s, d) => s + d * 2 + SPACE, 0) || 1
  let at = 0
  const groups: GGroup[] = keys.map((key, i) => {
    const share = (discs[i] * 2 + SPACE) / total
    const turn = -Math.PI / 2 + (at + share / 2) * Math.PI * 2
    at += share
    return { key, label: label(key), ax: Math.cos(turn) * ring, ay: Math.sin(turn) * ring, size: sizes.get(key)! }
  })
  const anchor = new Map(groups.map((gr) => [gr.key, gr]))
  // The shelf's order: by ground, in the ring's order, the notes no ground
  // holds last; then by title.
  const ringAt = new Map(keys.map((k, i) => [k, i]))
  const shelf = nodes
    .map((_, i) => i)
    .filter((i) => nodes[i].shelf)
    .sort((a, b) => {
      const ga = nodes[a].group
      const gb = nodes[b].group
      const ra = ga !== null ? (ringAt.get(ga) ?? keys.length) : keys.length + 1
      const rb = gb !== null ? (ringAt.get(gb) ?? keys.length) : keys.length + 1
      return ra - rb || nodes[a].title.localeCompare(nodes[b].title) || nodes[a].id.localeCompare(nodes[b].id)
    })

  // Places: kept where known; beside a placed neighbour where not; else
  // scattered round the group's anchor, a disc sized to the group.
  const rand = chance(seed)
  let fresh = 0
  const placed = new Array<boolean>(nodes.length).fill(false)
  nodes.forEach((n, i) => {
    const was = keep.get(n.id)
    if (was && Number.isFinite(was.x) && Number.isFinite(was.y)) {
      n.x = was.x
      n.y = was.y
      placed[i] = true
    }
  })
  nodes.forEach((n, i) => {
    if (placed[i] || n.shelf) return
    fresh += 1
    const near = adj[i].find((j) => placed[j])
    if (near !== undefined) {
      const a = rand() * Math.PI * 2
      n.x = nodes[near].x + Math.cos(a) * SPACE * 0.8
      n.y = nodes[near].y + Math.sin(a) * SPACE * 0.8
    } else {
      const gr = n.group ? anchor.get(n.group) : undefined
      const size = gr ? gr.size : Math.max(1, loose)
      const spread = SPACE * Math.sqrt(size) * 0.9
      const a = rand() * Math.PI * 2
      const d = Math.sqrt(rand()) * spread
      n.x = (gr?.ax ?? 0) + Math.cos(a) * d
      n.y = (gr?.ay ?? 0) + Math.sin(a) * d
    }
    placed[i] = true
  })

  const links = edges.filter((e) => e.kind === 'link').length
  const unlinked = nodes.filter((n) => n.kind === 'note' && n.degree === 0).length
  // A model whose every node was kept is already laid out, and starts still:
  // whoever built it knows whether anything else changed. One with new nodes
  // warms in proportion to how much of it is new; a cold one starts hot. The
  // shelf is not laid out, and counts for neither.
  const laid = nodes.length - shelf.length
  const alpha = !laid || !fresh ? 0 : fresh === laid ? 1 : Math.min(1, 0.06 + (fresh / laid) * 1.5)
  const m: GraphModel = {
    nodes,
    edges,
    groups,
    adj,
    shelf,
    alpha,
    alphaTarget: 0,
    links,
    unlinked,
    fresh,
    seed: Math.floor(rand() * 2 ** 31)
  }
  shelve(m)
  return m
}

/** The shelf's spacing: closer than the layout's, as a list is. */
export const SHELF_STEP = SPACE * 0.62
/** How far under the lowest note the shelf's first row stands — room for its name between. */
export const SHELF_GAP = SPACE * 2.4

/**
 * The shelf set out under the graph: a block of rows centred under it,
 * each note a step from the next. Asked again after every
 * step of the layout, so the shelf stays under the picture as it settles.
 */
export function shelve(m: GraphModel): void {
  if (!m.shelf.length) return
  let x0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const n of m.nodes) {
    if (n.shelf) continue
    if (n.x - n.r < x0) x0 = n.x - n.r
    if (n.x + n.r > x1) x1 = n.x + n.r
    if (n.y + n.r > y1) y1 = n.y + n.r
  }
  if (!Number.isFinite(x0)) {
    x0 = -SPACE * 4
    x1 = SPACE * 4
    y1 = -SHELF_GAP
  }
  // A block about four times as wide as it is deep, never wider than the
  // graph over it: a list of three hundred notes is rows, not one long line.
  const cols = Math.max(1, Math.min(Math.max(8, Math.floor((x1 - x0) / SHELF_STEP) + 1), Math.ceil(Math.sqrt(m.shelf.length * 4))))
  const across = Math.min(cols, m.shelf.length)
  const left = (x0 + x1) / 2 - ((across - 1) * SHELF_STEP) / 2
  const top = y1 + SHELF_GAP
  m.shelf.forEach((i, k) => {
    const n = m.nodes[i]
    n.x = left + (k % cols) * SHELF_STEP
    n.y = top + Math.floor(k / cols) * SHELF_STEP
    n.vx = 0
    n.vy = 0
  })
}

/* ---------- the layout ---------- */

export const ALPHA_MIN = 0.002
const ALPHA_DECAY = 1 - Math.pow(0.001, 1 / 300)
const VELOCITY_KEEP = 0.58
/** Barnes–Hut's opening angle: a cell this small, seen from this far, pushes as one body. */
const THETA2 = 0.81
const CHARGE = -SPACE * 6
/**
 * How far a note's push reaches: d3's `distanceMax`. Without a reach a vault's
 * whole mass pushes a note with few links so far out that fitting the view to
 * it leaves everything else a smudge in the middle. The push is whole out to
 * half the reach and fades smoothly to nothing at it, and the reach grows with
 * the square root of the notes laid out, as the picture's width does. Red
 * before both: a push that stops dead at a fixed distance piles a big vault's
 * notes up on circles of that radius round every crowd, bead against bead.
 */
const REACH = SPACE * 14
export const reachOf = (notes: number): number => Math.max(REACH, SPACE * 0.8 * Math.sqrt(notes))
/** How much of its push a note gives at `d2`, the distance squared, with `reach2` the reach squared: no step anywhere. */
export function fade(d2: number, reach2: number): number {
  const u = Math.min(1, Math.max(0, (d2 / reach2 - 0.25) / 0.75))
  return 1 - u * u * (3 - 2 * u)
}
const LINK_LENGTH = SPACE * 0.8
/** How hard a node is pulled to its group's anchor, and a loose one to the middle. */
const GROUP_PULL = 0.12
const LOOSE_PULL = 0.05
/**
 * A link across two groups pulls this much of what one inside a group does —
 * still drawn, at its full length, but a lane's notes stay on their lane's
 * ground rather than being dragged into the middle by every note that cites
 * them.
 */
const ACROSS = 0.15
/** The least room between two notes' edges, and how hard a pair closer than that is parted each step. */
const GAP = 4
const COLLIDE = 0.7

interface Cell {
  x0: number
  y0: number
  size: number
  /** Total charge and its centre, once summed. */
  q: number
  cx: number
  cy: number
  /** A leaf's node, or -1. */
  body: number
  /** Another node at exactly the same point as `body`. */
  more: number[] | null
  kids: (Cell | null)[] | null
}

const cell = (x0: number, y0: number, size: number): Cell => ({ x0, y0, size, q: 0, cx: 0, cy: 0, body: -1, more: null, kids: null })

function insert(c: Cell, i: number, nodes: GNode[], depth: number): void {
  if (!c.kids && c.body < 0) {
    c.body = i
    return
  }
  if (!c.kids) {
    const was = c.body
    const a = nodes[was]
    const b = nodes[i]
    // Two nodes on one point, or a tree deep enough to be one: kept together
    // rather than split for ever.
    if ((a.x === b.x && a.y === b.y) || depth > 24) {
      ;(c.more ??= []).push(i)
      return
    }
    c.body = -1
    c.kids = [null, null, null, null]
    place(c, was, nodes, depth)
    if (c.more) {
      for (const m of c.more) place(c, m, nodes, depth)
      c.more = null
    }
  }
  place(c, i, nodes, depth)
}

function place(c: Cell, i: number, nodes: GNode[], depth: number): void {
  const half = c.size / 2
  const n = nodes[i]
  const east = n.x >= c.x0 + half ? 1 : 0
  const south = n.y >= c.y0 + half ? 1 : 0
  const k = east + south * 2
  const kids = c.kids!
  kids[k] ??= cell(c.x0 + east * half, c.y0 + south * half, half)
  insert(kids[k]!, i, nodes, depth + 1)
}

/** Charge and its centre for every cell, leaves up. A node's charge grows with its size, so a hub keeps room round it. */
function sum(c: Cell, nodes: GNode[]): void {
  if (!c.kids) {
    const all = c.body < 0 ? [] : [c.body, ...(c.more ?? [])]
    let q = 0
    let x = 0
    let y = 0
    for (const i of all) {
      const w = 1 + nodes[i].r / 6
      q += w
      x += nodes[i].x * w
      y += nodes[i].y * w
    }
    c.q = q
    c.cx = q ? x / q : 0
    c.cy = q ? y / q : 0
    return
  }
  let q = 0
  let x = 0
  let y = 0
  for (const k of c.kids) {
    if (!k) continue
    sum(k, nodes)
    q += k.q
    x += k.cx * k.q
    y += k.cy * k.q
  }
  c.q = q
  c.cx = q ? x / q : 0
  c.cy = q ? y / q : 0
}

function push(c: Cell, i: number, nodes: GNode[], alpha: number, reach2: number): void {
  if (!c.q) return
  const n = nodes[i]
  const dx = c.cx - n.x
  const dy = c.cy - n.y
  let d2 = dx * dx + dy * dy
  const far = (c.size * c.size) / Math.max(d2, 1e-9) < THETA2
  // A cell wholly out of reach pushes nothing, and nothing in it does.
  if (far && d2 > reach2) return
  if (c.kids && !far) {
    for (const k of c.kids) if (k) push(k, i, nodes, alpha, reach2)
    return
  }
  if (!c.kids) {
    // A leaf: each body in it, except this node itself.
    const all = c.body < 0 ? [] : [c.body, ...(c.more ?? [])]
    for (const j of all) {
      if (j === i) continue
      const m = nodes[j]
      let ex = m.x - n.x
      let ey = m.y - n.y
      let e2 = ex * ex + ey * ey
      if (e2 === 0) {
        // Two on one point: parted in a direction chosen from their indices,
        // so the same pair always parts the same way.
        const a = ((i * 7919 + j * 104729) % 360) * (Math.PI / 180)
        ex = Math.cos(a) * 0.01
        ey = Math.sin(a) * 0.01
        e2 = 0.0001
      }
      if (e2 > reach2) continue
      if (e2 < 1) e2 = 1
      const w = (CHARGE * (1 + m.r / 6) * alpha * fade(e2, reach2)) / e2
      n.vx += ex * w
      n.vy += ey * w
    }
    return
  }
  if (d2 < 1) d2 = 1
  const w = (CHARGE * c.q * alpha * fade(d2, reach2)) / d2
  n.vx += dx * w
  n.vy += dy * w
}

/**
 * One step of the layout: the nodes push each other apart (Barnes–Hut, so a
 * vault of thousands is n log n a step, not n²), each link pulls its two ends
 * to a length, and each node is drawn to its group's anchor — or, in no
 * group, gently to the middle. Cooled like any force layout, so it settles
 * and stops rather than drifting for ever.
 */
export function tick(m: GraphModel, steps = 1): void {
  const { nodes, edges } = m
  // The shelf is set out, not laid out: only the rest push and pull.
  const laid: number[] = []
  for (let i = 0; i < nodes.length; i += 1) if (!nodes[i].shelf) laid.push(i)
  if (!laid.length) {
    m.alpha = 0
    shelve(m)
    return
  }
  const anchor = new Map(m.groups.map((g) => [g.key, g]))
  const deg = nodes.map((_, i) => m.adj[i].length)
  const reach2 = reachOf(laid.length) ** 2
  for (let s = 0; s < steps; s += 1) {
    m.alpha += (m.alphaTarget - m.alpha) * ALPHA_DECAY
    const alpha = m.alpha

    let x0 = Infinity
    let y0 = Infinity
    let x1 = -Infinity
    let y1 = -Infinity
    for (const i of laid) {
      const n = nodes[i]
      if (n.x < x0) x0 = n.x
      if (n.y < y0) y0 = n.y
      if (n.x > x1) x1 = n.x
      if (n.y > y1) y1 = n.y
    }
    const size = Math.max(x1 - x0, y1 - y0, 1) * 1.0001 + 1
    const root = cell(x0, y0, size)
    for (const i of laid) insert(root, i, nodes, 0)
    sum(root, nodes)
    for (const i of laid) push(root, i, nodes, alpha, reach2)

    for (const e of edges) {
      const a = nodes[e.s]
      const b = nodes[e.t]
      let dx = b.x + b.vx - a.x - a.vx
      let dy = b.y + b.vy - a.y - a.vy
      let d = Math.sqrt(dx * dx + dy * dy)
      if (d === 0) {
        dx = 0.01
        dy = 0
        d = 0.01
      }
      // A thread's lines are slacker than a note's: it stands near its notes,
      // not on top of them.
      const rest = (e.kind === 'work' ? LINK_LENGTH * 1.25 : LINK_LENGTH) + a.r + b.r
      // The less linked end gives more: a hub is held where its many links
      // agree, and a leaf swings out to it — d3's rule, and the right one.
      const strength = (1 / Math.min(deg[e.s], deg[e.t])) * (a.group === b.group ? 1 : ACROSS)
      const pull = ((d - rest) / d) * alpha * strength * (e.kind === 'work' ? 0.5 : 1)
      const bias = deg[e.s] / (deg[e.s] + deg[e.t])
      dx *= pull
      dy *= pull
      b.vx -= dx * bias
      b.vy -= dy * bias
      a.vx += dx * (1 - bias)
      a.vy += dy * (1 - bias)
    }

    for (const i of laid) {
      const n = nodes[i]
      const g = n.group ? anchor.get(n.group) : undefined
      // A note with no links at all has nothing else holding it, so it is held
      // as firmly as a grouped one: near its ground, or near the middle,
      // rather than pushed out to the edge of everything by the rest.
      const k = (g || n.degree === 0 ? GROUP_PULL : LOOSE_PULL) * alpha
      n.vx += ((g?.ax ?? 0) - n.x) * k
      n.vy += ((g?.ay ?? 0) - n.y) * k
    }

    collide(nodes, laid)

    for (const i of laid) {
      const n = nodes[i]
      if (n.fx !== null && n.fy !== null) {
        n.x = n.fx
        n.y = n.fy
        n.vx = 0
        n.vy = 0
        continue
      }
      n.vx *= VELOCITY_KEEP
      n.vy *= VELOCITY_KEEP
      n.x += n.vx
      n.y += n.vy
    }
  }
  shelve(m)
}

/**
 * No two notes on top of each other: any pair whose discs, with GAP between,
 * would overlap where they are heading is pushed apart along the line
 * between them, the smaller giving more. A grid of cells as wide as the
 * biggest pair can reach, so each note is only measured against its
 * neighbours: n a step, not n². Not cooled with the rest — a note that lands
 * on another is parted however settled the picture is.
 */
function collide(nodes: GNode[], laid: readonly number[]): void {
  let maxR = 0
  for (const i of laid) if (nodes[i].r > maxR) maxR = nodes[i].r
  const size = maxR * 2 + GAP
  const grid = new Map<number, number[]>()
  const keyOf = (cx: number, cy: number): number => (cx + 32768) * 65536 + (cy + 32768)
  const px = new Float64Array(nodes.length)
  const py = new Float64Array(nodes.length)
  for (const i of laid) {
    const n = nodes[i]
    px[i] = n.x + n.vx
    py[i] = n.y + n.vy
    const k = keyOf(Math.floor(px[i] / size), Math.floor(py[i] / size))
    const list = grid.get(k)
    if (list) list.push(i)
    else grid.set(k, [i])
  }
  for (const i of laid) {
    const a = nodes[i]
    const cx = Math.floor(px[i] / size)
    const cy = Math.floor(py[i] / size)
    for (let gx = cx - 1; gx <= cx + 1; gx += 1) {
      for (let gy = cy - 1; gy <= cy + 1; gy += 1) {
        const list = grid.get(keyOf(gx, gy))
        if (!list) continue
        for (const j of list) {
          if (j <= i) continue
          const b = nodes[j]
          let dx = px[j] - px[i]
          let dy = py[j] - py[i]
          const min = a.r + b.r + GAP
          let d2 = dx * dx + dy * dy
          if (d2 >= min * min) continue
          if (d2 === 0) {
            const t = ((i * 7919 + j * 104729) % 360) * (Math.PI / 180)
            dx = Math.cos(t) * 0.01
            dy = Math.sin(t) * 0.01
            d2 = 0.0001
          }
          const d = Math.sqrt(d2)
          const over = ((min - d) / d) * COLLIDE
          const wa = (b.r * b.r) / (a.r * a.r + b.r * b.r)
          a.vx -= dx * over * wa
          a.vy -= dy * over * wa
          b.vx += dx * over * (1 - wa)
          b.vy += dy * over * (1 - wa)
        }
      }
    }
  }
}

/** Whether the layout has anything left to do. */
export const moving = (m: GraphModel): boolean => m.alpha >= ALPHA_MIN || m.alphaTarget > 0

/** Every node's place, by id — what the next model keeps. */
export function positions(m: GraphModel): Map<string, { x: number; y: number }> {
  return new Map(m.nodes.map((n) => [n.id, { x: n.x, y: n.y }]))
}

/* ---------- looking at it ---------- */

/** Graph units to the canvas's own: `screen = world * k + (x, y)`. */
export interface View {
  k: number
  x: number
  y: number
}

export const ZOOM_MIN = 0.08
export const ZOOM_MAX = 6

/**
 * The view that shows these nodes whole in a `w`×`h` box with `pad` round
 * them — every node when `only` is not given, else just those. Never zoomed
 * in past the point where one note would fill the pane.
 */
export function fit(m: GraphModel, w: number, h: number, pad = 40, only?: readonly number[]): View {
  const list = only ?? m.nodes.map((_, i) => i)
  if (!list.length || w <= 0 || h <= 0) return { k: 1, x: w / 2, y: h / 2 }
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const i of list) {
    const n = m.nodes[i]
    x0 = Math.min(x0, n.x - n.r)
    y0 = Math.min(y0, n.y - n.r)
    x1 = Math.max(x1, n.x + n.r)
    y1 = Math.max(y1, n.y + n.r)
  }
  const bw = Math.max(x1 - x0, 1)
  const bh = Math.max(y1 - y0, 1)
  const k = Math.max(ZOOM_MIN, Math.min(2.2, (w - pad * 2) / bw, (h - pad * 2) / bh))
  return { k, x: w / 2 - ((x0 + x1) / 2) * k, y: h / 2 - ((y0 + y1) / 2) * k }
}

/** The view zoomed by `factor` about a point on screen, which stays where it is. */
export function zoomAt(v: View, factor: number, sx: number, sy: number): View {
  const k = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, v.k * factor))
  const f = k / v.k
  return { k, x: sx - (sx - v.x) * f, y: sy - (sy - v.y) * f }
}

/**
 * The node under a point on screen, or -1: the nearest whose disc, grown by
 * a few pixels so a small note is not a pixel hunt, holds the point — less
 * any `skip` says to pass over, as a filter's stepped-back notes are. Linear,
 * and fast enough to ask on every pointer move of a vault of thousands.
 */
export function nodeAt(m: GraphModel, v: View, sx: number, sy: number, slack = 4, skip?: (i: number) => boolean): number {
  const wx = (sx - v.x) / v.k
  const wy = (sy - v.y) / v.k
  let best = -1
  let bestD = Infinity
  for (let i = 0; i < m.nodes.length; i += 1) {
    if (skip?.(i)) continue
    const n = m.nodes[i]
    const reach = n.r + slack / v.k
    const dx = n.x - wx
    const dy = n.y - wy
    const d = dx * dx + dy * dy
    if (d <= reach * reach && d < bestD) {
      best = i
      bestD = d
    }
  }
  return best
}

/**
 * The notes a find matches, best first, on the rule ⌘K uses: the phrase
 * anywhere in the title or path, else every word somewhere, diacritics
 * folded — "krakow" finds Kraków. A phrase match beats a words match, and
 * among equals a more linked note comes first: it is the one more likely
 * meant, and the one the pane can show with its neighbourhood.
 */
export function findIn(m: GraphModel, raw: string): number[] {
  const q = parseQuery(raw)
  if (q.empty) return []
  const hits: { i: number; score: number }[] = []
  m.nodes.forEach((n, i) => {
    if (n.kind !== 'note') return
    const score = rank(q, fold(`${n.title}\n${n.id}`))
    if (score) hits.push({ i, score })
  })
  return hits
    .sort((a, b) => b.score - a.score || m.nodes[b.i].degree - m.nodes[a.i].degree || m.nodes[a.i].title.localeCompare(m.nodes[b.i].title))
    .map((h) => h.i)
}

/** The convex hull of some points, counter-clockwise, by Andrew's monotone chain. Fewer than three points come back as they are. */
export function hull(points: readonly { x: number; y: number }[]): { x: number; y: number }[] {
  const ps = [...points].sort((a, b) => a.x - b.x || a.y - b.y)
  if (ps.length < 3) return ps
  const cross = (o: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }): number =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
  const lower: { x: number; y: number }[] = []
  for (const p of ps) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop()
    lower.push(p)
  }
  const upper: { x: number; y: number }[] = []
  for (let i = ps.length - 1; i >= 0; i -= 1) {
    const p = ps[i]
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop()
    upper.push(p)
  }
  upper.pop()
  lower.pop()
  return lower.concat(upper)
}

/**
 * Which labels get drawn, by priority, so that no two overlap: each candidate
 * takes its box if nothing already drawn is in it, else it is left out. The
 * pane asks this every frame with the boxes measured, the note under the
 * pointer first, so the one label you are looking at is never the one dropped.
 */
/**
 * The same, with somewhere else to go: each label offers its places in the
 * order it would rather have them — under its note, then beside it, then
 * over it — and takes the first that nothing already placed is in, or none.
 * `taken` is what is already down and must not be covered. The index of the
 * place each label took, or -1.
 */
export function placeFirst(
  options: readonly (readonly { x: number; y: number; w: number; h: number }[])[],
  taken: { x: number; y: number; w: number; h: number }[] = []
): number[] {
  const down = [...taken]
  const free = (b: { x: number; y: number; w: number; h: number }): boolean =>
    down.every((t) => !(b.x < t.x + t.w && b.x + b.w > t.x && b.y < t.y + t.h && b.y + b.h > t.y))
  return options.map((places) => {
    const k = places.findIndex(free)
    if (k >= 0) down.push(places[k])
    return k
  })
}

export function placeLabels(boxes: readonly { x: number; y: number; w: number; h: number }[]): boolean[] {
  const taken: { x: number; y: number; w: number; h: number }[] = []
  return boxes.map((b) => {
    for (const t of taken) {
      if (b.x < t.x + t.w && b.x + b.w > t.x && b.y < t.y + t.h && b.y + b.h > t.y) return false
    }
    taken.push(b)
    return true
  })
}
