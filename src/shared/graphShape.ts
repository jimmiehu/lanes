import type { VaultGraph } from './graph.ts'

/**
 * THE SHAPE OF THE VAULT: what the links add up to, beyond each note's own.
 * Which notes hang together and which stand apart (the mainland, its islands,
 * the loose notes), which notes hold it together (the keystones), the
 * shortest way from one note to another, the notes two steps away, and the
 * notes that share neighbours without linking to each other.
 *
 * Read off the graph `lanes:graph` answers — the note index's own links, the
 * map LINKED FROM is read from — taken both ways round: for how notes hang
 * together it does not matter who linked to whom. Pure and seeded, so
 * checks/graph.mjs holds every rule here in node; the graph pane
 * (renderer/components/GraphPane.tsx) and its panel only show it.
 */

export interface Shape {
  /** Each note's neighbours, either way round, ascending. */
  adj: number[][]
  /** The notes each note links to, and the notes that link to it. */
  out: number[][]
  in: number[][]
  /** The parts of the vault: notes joined by links, two or more, biggest first. */
  parts: number[][]
  /** Each note's part, by index into `parts`, or -1 for a loose note. */
  partOf: number[]
  /** Notes with no link either way. */
  loose: number[]
  /** The biggest part — the mainland — by index into `parts`, or -1 in a vault with no links. */
  main: number
  /** Every other part: notes that link among themselves and to nothing else. Indices into `parts`, biggest first. */
  islands: number[]
  /**
   * How many notes would lose their way to the rest if this one went: the
   * notes cut off from the biggest piece its part would break into. 0 for
   * almost every note — a note is only a cut when everything else hangs on it.
   */
  holds: number[]
  /**
   * The share of the shortest ways between pairs of other notes that run
   * through this one, as a share of the pairs the mainland has — so a note
   * in the middle of a three-note island is not mistaken for the mainland's
   * keystone. 0 to 1.
   */
  between: number[]
  /** The keystones, the most travelled first. */
  keystones: number[]
  /** Whether `between` was estimated from a sample of the notes rather than counted from all of them. */
  sampled: boolean
}

/** At least this share of the mainland's shortest ways must run through a note for it to be a keystone. */
export const KEYSTONE_SHARE = 0.05

/** How many keystones a vault gets: more in a bigger one, never more than twelve — a list, not a census. */
export const keystoneCap = (linked: number): number => Math.max(3, Math.min(12, Math.round(Math.sqrt(linked) / 3)))

/** Past this many linked notes the paths are counted from a sample of starting points, seeded, not from all of them. */
export const EXACT_UP_TO = 1500
const SAMPLE = 400

/** mulberry32, as graph.ts has it: the same vault, the same answer. */
function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Each note's neighbours either way, out and in, from a graph's links: a pair is one neighbour, a note is never its own. */
export function adjacency(g: VaultGraph): { adj: number[][]; out: number[][]; in: number[][] } {
  const n = g.notes.length
  const adj = Array.from({ length: n }, () => new Set<number>())
  const out = Array.from({ length: n }, () => new Set<number>())
  const into = Array.from({ length: n }, () => new Set<number>())
  for (const [a, b] of g.links) {
    if (a === b || a < 0 || b < 0 || a >= n || b >= n) continue
    adj[a].add(b)
    adj[b].add(a)
    out[a].add(b)
    into[b].add(a)
  }
  const sorted = (s: Set<number>): number[] => [...s].sort((x, y) => x - y)
  return { adj: adj.map(sorted), out: out.map(sorted), in: into.map(sorted) }
}

/** The parts: every set of notes joined by links, two or more notes, biggest first, then by their first note. */
export function partsOf(adj: readonly (readonly number[])[]): number[][] {
  const seen = new Uint8Array(adj.length)
  const parts: number[][] = []
  for (let s = 0; s < adj.length; s += 1) {
    if (seen[s] || !adj[s].length) continue
    const part = [s]
    seen[s] = 1
    for (let k = 0; k < part.length; k += 1) {
      for (const w of adj[part[k]]) {
        if (seen[w]) continue
        seen[w] = 1
        part.push(w)
      }
    }
    parts.push(part.sort((a, b) => a - b))
  }
  return parts.sort((a, b) => b.length - a.length || a[0] - b[0])
}

/**
 * How many notes each note holds: take it away, and the notes that are no
 * longer joined to the biggest piece left of its part. Tarjan's cut points,
 * walked without recursion so a vault of thousands cannot overflow the
 * stack, with each subtree's size kept to say how big each piece is.
 */
export function holdsOf(adj: readonly (readonly number[])[], parts: readonly (readonly number[])[]): number[] {
  const n = adj.length
  const holds = new Array<number>(n).fill(0)
  const disc = new Int32Array(n).fill(-1)
  const low = new Int32Array(n)
  const size = new Int32Array(n)
  const parent = new Int32Array(n).fill(-1)
  const next = new Int32Array(n)
  const cut = new Map<number, number[]>()
  let time = 0
  for (const part of parts) {
    const all = part.length
    const root = part[0]
    disc[root] = low[root] = time++
    size[root] = 1
    const stack = [root]
    while (stack.length) {
      const v = stack[stack.length - 1]
      if (next[v] < adj[v].length) {
        const w = adj[v][next[v]++]
        if (disc[w] < 0) {
          parent[w] = v
          disc[w] = low[w] = time++
          size[w] = 1
          stack.push(w)
        } else if (w !== parent[v] && disc[w] < low[v]) low[v] = disc[w]
        continue
      }
      stack.pop()
      const u = parent[v]
      if (u < 0) continue
      if (low[v] < low[u]) low[u] = low[v]
      size[u] += size[v]
      // Nothing under v reaches above u: without u, v's subtree is a piece of its own.
      if (low[v] >= disc[u]) {
        const list = cut.get(u)
        if (list) list.push(size[v])
        else cut.set(u, [size[v]])
      }
    }
    for (const v of part) {
      const pieces = cut.get(v)
      if (!pieces) continue
      const under = pieces.reduce((s, p) => s + p, 0)
      const rest = all - 1 - under
      const every = rest > 0 ? [...pieces, rest] : pieces
      // The root with one subtree is not a cut: everything is still one piece.
      if (every.length < 2) continue
      holds[v] = all - 1 - Math.max(...every)
    }
  }
  return holds
}

/**
 * How many of the shortest ways between other notes run through each note —
 * Brandes', counted from every note, or from a seeded sample of them past
 * EXACT_UP_TO and scaled up. Raw: pairs, each counted once.
 */
export function pathsThrough(adj: readonly (readonly number[])[], seed = 7): { through: number[]; sampled: boolean } {
  const n = adj.length
  const through = new Array<number>(n).fill(0)
  const linked: number[] = []
  for (let i = 0; i < n; i += 1) if (adj[i].length) linked.push(i)
  let sources = linked
  let scale = 1
  const sampled = linked.length > EXACT_UP_TO
  if (sampled) {
    const rand = seeded(seed)
    const pool = [...linked]
    for (let i = pool.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rand() * (i + 1))
      ;[pool[i], pool[j]] = [pool[j], pool[i]]
    }
    sources = pool.slice(0, SAMPLE)
    scale = linked.length / SAMPLE
  }
  const sigma = new Float64Array(n)
  const dist = new Int32Array(n)
  const delta = new Float64Array(n)
  const order = new Int32Array(n)
  const queue = new Int32Array(n)
  for (const s of sources) {
    sigma.fill(0)
    dist.fill(-1)
    delta.fill(0)
    sigma[s] = 1
    dist[s] = 0
    let head = 0
    let tail = 0
    let count = 0
    queue[tail++] = s
    while (head < tail) {
      const v = queue[head++]
      order[count++] = v
      for (const w of adj[v]) {
        if (dist[w] < 0) {
          dist[w] = dist[v] + 1
          queue[tail++] = w
        }
        if (dist[w] === dist[v] + 1) sigma[w] += sigma[v]
      }
    }
    for (let k = count - 1; k > 0; k -= 1) {
      const w = order[k]
      for (const v of adj[w]) {
        if (dist[v] === dist[w] - 1) delta[v] += (sigma[v] / sigma[w]) * (1 + delta[w])
      }
      through[w] += delta[w]
    }
  }
  // Every pair was walked from both of its ends.
  for (let i = 0; i < n; i += 1) through[i] = (through[i] * scale) / 2
  return { through, sampled }
}

/** The shape of a vault: its parts, its islands, its loose notes, and the notes that hold it together. */
export function shapeOf(g: VaultGraph, seed = 7): Shape {
  const { adj, out, in: into } = adjacency(g)
  const n = adj.length
  const parts = partsOf(adj)
  const partOf = new Array<number>(n).fill(-1)
  parts.forEach((p, k) => {
    for (const i of p) partOf[i] = k
  })
  const loose: number[] = []
  for (let i = 0; i < n; i += 1) if (!adj[i].length) loose.push(i)
  const main = parts.length ? 0 : -1
  const islands = parts.map((_, k) => k).filter((k) => k !== main)
  const holds = holdsOf(adj, parts)
  const { through, sampled } = pathsThrough(adj, seed)
  const mainland = main >= 0 ? parts[main].length : 0
  const pairs = ((mainland - 1) * (mainland - 2)) / 2
  const between = through.map((t) => (pairs > 0 ? Math.min(1, t / pairs) : 0))
  const linked = n - loose.length
  const keystones = between
    .map((b, i) => ({ b, i }))
    .filter((x) => x.b >= KEYSTONE_SHARE)
    .sort((x, y) => y.b - x.b || holds[y.i] - holds[x.i] || x.i - y.i)
    .slice(0, keystoneCap(linked))
    .map((x) => x.i)
  return { adj, out, in: into, parts, partOf, loose, main, islands, holds, between, keystones, sampled }
}

/** The shortest way from one note to another, both ends included, or null when no links join them. Ties go to the lower-numbered note, so the same vault gives the same way. */
export function pathBetween(adj: readonly (readonly number[])[], from: number, to: number): number[] | null {
  if (from === to) return [from]
  const prev = new Int32Array(adj.length).fill(-1)
  prev[from] = from
  const queue = [from]
  for (let k = 0; k < queue.length; k += 1) {
    const v = queue[k]
    for (const w of adj[v]) {
      if (prev[w] >= 0) continue
      prev[w] = v
      if (w === to) {
        const way = [to]
        let at = to
        while (at !== from) {
          at = prev[at]
          way.push(at)
        }
        return way.reverse()
      }
      queue.push(w)
    }
  }
  return null
}

/** How many links away each note within `depth` of `from` is: `from` itself at 0. */
export function stepsFrom(adj: readonly (readonly number[])[], from: number, depth: number): Map<number, number> {
  const steps = new Map<number, number>([[from, 0]])
  let ring = [from]
  for (let d = 1; d <= depth && ring.length; d += 1) {
    const next: number[] = []
    for (const v of ring) {
      for (const w of adj[v]) {
        if (steps.has(w)) continue
        steps.set(w, d)
        next.push(w)
      }
    }
    ring = next
  }
  return steps
}

/**
 * The notes that share neighbours with this one but do not link to it, or
 * it to them — the ones most likely to belong beside it. Two neighbours in
 * common at least; the most shared first, then the more linked.
 */
export function sharedNeighbours(adj: readonly (readonly number[])[], at: number, limit = 5): { i: number; common: number }[] {
  const mine = new Set(adj[at])
  const count = new Map<number, number>()
  for (const v of adj[at]) {
    for (const w of adj[v]) {
      if (w === at || mine.has(w)) continue
      count.set(w, (count.get(w) ?? 0) + 1)
    }
  }
  return [...count]
    .filter(([, c]) => c >= 2)
    .map(([i, common]) => ({ i, common }))
    .sort((a, b) => b.common - a.common || adj[b.i].length - adj[a.i].length || a.i - b.i)
    .slice(0, limit)
}

/**
 * How the links run between grounds — lanes, folders, clusters: one entry a
 * pair of grounds that any link joins, with how many links do, the most first.
 * `null` is the notes no ground holds, and counts like any other.
 */
export function crossings(
  adj: readonly (readonly number[])[],
  groupOf: (i: number) => string | null
): { a: string | null; b: string | null; links: number }[] {
  const count = new Map<string, { a: string | null; b: string | null; links: number }>()
  for (let i = 0; i < adj.length; i += 1) {
    const gi = groupOf(i)
    for (const j of adj[i]) {
      if (j <= i) continue
      const gj = groupOf(j)
      if (gi === gj) continue
      const [a, b] = (gi ?? '￿') < (gj ?? '￿') ? [gi, gj] : [gj, gi]
      const key = `${a ?? ''}\n${b ?? ''}`
      const was = count.get(key)
      if (was) was.links += 1
      else count.set(key, { a, b, links: 1 })
    }
  }
  return [...count.values()].sort(
    (x, y) => y.links - x.links || String(x.a).localeCompare(String(y.a)) || String(x.b).localeCompare(String(y.b))
  )
}

/**
 * CLUSTERS: the notes that link more among themselves than to the rest,
 * found by Louvain's method — every note starts alone, moves to whichever
 * neighbour's cluster gains the most, and the clusters are then folded into
 * single notes and moved again, until nothing moves. Seeded, so the same
 * vault clusters the same way. Each note's cluster, or -1 for a loose note;
 * cluster numbers are only labels.
 */
export function clustersOf(adj: readonly (readonly number[])[], seed = 7): number[] {
  const n = adj.length
  const rand = seeded(seed)
  // The graph at the current level: neighbours with weights, and each node's own loops.
  let nbr: Map<number, number>[] = adj.map((list) => new Map(list.map((j) => [j, 1])))
  let self = new Array<number>(n).fill(0)
  let member: number[] = adj.map((_, i) => i)
  const total = adj.reduce((s, list) => s + list.length, 0)
  if (!total) return adj.map(() => -1)
  for (let level = 0; level < 12; level += 1) {
    const size = nbr.length
    const k = nbr.map((m, i) => [...m.values()].reduce((s, w) => s + w, 0) + self[i] * 2)
    const comm = nbr.map((_, i) => i)
    const tot = [...k]
    const order = nbr.map((_, i) => i)
    for (let i = order.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rand() * (i + 1))
      ;[order[i], order[j]] = [order[j], order[i]]
    }
    let movedAny = false
    for (let pass = 0; pass < 20; pass += 1) {
      let moved = false
      for (const i of order) {
        if (!nbr[i].size) continue
        const own = comm[i]
        const toward = new Map<number, number>()
        for (const [j, w] of nbr[i]) toward.set(comm[j], (toward.get(comm[j]) ?? 0) + w)
        tot[own] -= k[i]
        // Gain of joining c, up to a constant: links into c, less what c's size would expect.
        const gain = (c: number): number => (toward.get(c) ?? 0) - (tot[c] * k[i]) / total
        let best = own
        let bestGain = gain(own)
        // In the order the neighbours were met, which the seeded order fixes: the same vault, the same clusters.
        for (const c of toward.keys()) {
          const g = gain(c)
          if (g > bestGain + 1e-12) {
            best = c
            bestGain = g
          }
        }
        tot[best] += k[i]
        if (best !== own) {
          comm[i] = best
          moved = true
          movedAny = true
        }
      }
      if (!moved) break
    }
    if (!movedAny) break
    // Fold each cluster into one node.
    const renum = new Map<number, number>()
    for (let i = 0; i < size; i += 1) if (!renum.has(comm[i])) renum.set(comm[i], renum.size)
    const nextNbr: Map<number, number>[] = Array.from({ length: renum.size }, () => new Map())
    const nextSelf = new Array<number>(renum.size).fill(0)
    for (let i = 0; i < size; i += 1) {
      const a = renum.get(comm[i])!
      nextSelf[a] += self[i]
      for (const [j, w] of nbr[i]) {
        const b = renum.get(comm[j])!
        if (a === b) nextSelf[a] += w / 2
        else nextNbr[a].set(b, (nextNbr[a].get(b) ?? 0) + w)
      }
    }
    member = member.map((m) => renum.get(comm[m])!)
    nbr = nextNbr
    self = nextSelf
    if (renum.size === size) break
  }
  return member.map((m, i) => (adj[i].length ? m : -1))
}
