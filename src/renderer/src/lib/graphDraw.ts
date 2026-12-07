import { hull, placeFirst, type GraphModel, type View } from '@shared/graph'
import { t } from '@shared/i18n'

/**
 * Drawing the graph onto a canvas, and nothing else: no events. The pane
 * (components/GraphPane.tsx) owns the model, the view and the pointer, and
 * calls `draw` once a frame while anything moves.
 *
 * THE SAME RAMP AS THE REST OF THE APP. Every colour here is a token read off
 * the root (`inkOf`), so the graph changes theme with the window: the notes
 * are ink on the sheet, a lane is a patch of ground with its name in the caps
 * the chrome gives a lane, and a link is a hairline. Identity is size and
 * contrast — a hub is bigger, what you are looking at is ink and the rest
 * steps back. Two hues, each with one meaning: find's amber for what a ⌘F
 * matched, as everywhere, and the keystone's teal (`--graphKey`) for the
 * notes the vault hangs on. docs/settings.md lists both.
 *
 * NOTHING SNAPS. What is lit and what steps back is eased, a few frames at a
 * time (`easeLook`), and which notes are named never depends on where the
 * pointer is — a name the pointer brings is laid over the picture, not traded
 * for one already there. A pointer crossing a dense graph used to flash the
 * whole picture and reshuffle every name at each note it passed.
 */

export interface Ink {
  sheet: string
  ground: string
  ink: string
  ink2: string
  ink3: string
  mute: string
  faint: string
  dot: string
  rule: string
  div: string
  find: string
  findNow: string
  /** A keystone's colour. */
  key: string
  /** `--ink` at 13%: the halo the strip draws round a tab whose answer waits unseen. */
  halo: string
  /** `--ink` at 4%: a lane's ground. */
  wash: string
  sans: string
  mono: string
}

/** A colour token as a canvas can take it, with an alpha — `#rrggbb` or `rgb(…)` in, `rgba(…)` out. */
export function withAlpha(color: string, a: number): string {
  const c = color.trim()
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c)
  if (hex) {
    const h = hex[1].length === 3 ? hex[1].replace(/./g, (d) => d + d) : hex[1]
    const n = parseInt(h, 16)
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`
  }
  const rgb = /^rgba?\(([^)]+)\)$/i.exec(c)
  if (rgb) {
    const [r, g, b] = rgb[1].split(/[\s,/]+/).filter(Boolean)
    return `rgba(${r}, ${g}, ${b}, ${a})`
  }
  return c
}

/** The tokens, read off the document as it is now — asked again when the theme changes. */
export function inkOf(el: Element = document.documentElement): Ink {
  const css = getComputedStyle(el)
  const v = (name: string, or: string): string => css.getPropertyValue(name).trim() || or
  const ink = v('--ink', '#191816')
  return {
    sheet: v('--sheet', '#ffffff'),
    ground: v('--quiet', '#f4f2ec'),
    ink,
    ink2: v('--ink2', '#3b3833'),
    ink3: v('--ink3', '#6e6961'),
    mute: v('--mute', '#8b867c'),
    faint: v('--faint', '#b4afa3'),
    dot: v('--dot', '#c4c0b5'),
    rule: v('--rule', '#c9c5bb'),
    div: v('--div', '#eae8e1'),
    find: v('--find', '#ffe4a1'),
    findNow: v('--findNow', '#efac2c'),
    key: v('--graphKey', '#1b7c74'),
    halo: withAlpha(ink, 0.13),
    wash: withAlpha(ink, 0.04),
    sans: v('--sans', 'system-ui, sans-serif'),
    mono: v('--mono', 'ui-monospace, monospace')
  }
}

/** What is lit, and why — everything the frame depends on beyond the model and the view. */
export interface Look {
  /** The node under the pointer, or -1. */
  hover: number
  /** The note picked: ringed, named, its neighbours named, its links drawn. */
  selected: number
  /** The shortest way between two notes, in order, when one is asked for. */
  path: readonly number[]
  /** What a find matched, and the one it is on. */
  found: ReadonlySet<number>
  current: number
  /** Notes a tab holds: drawn in ink, as ⌘K draws an open row's glyph. */
  open: ReadonlySet<string>
  /** Being dragged: nothing else is lit. */
  dragging: number
  /** The keystones, when they are marked. */
  keystones: ReadonlySet<number>
  /** The islands' notes, one list an island, when they are marked. */
  islands: readonly (readonly number[])[]
  /** Notes a filter steps back: 1 for each, or null when none does. */
  ghost: Uint8Array | null
  /** Eased, a node each: 1 lit, 0 stepped back — read only as far as `dim` says. */
  emph: Float32Array
  /** Eased: how far everything not lit steps back. 0 with nothing lit. */
  dim: number
  /** The notes whose lines are drawn lit, each with its eased weight: a new one comes in as the last goes. */
  centres: { i: number; w: number }[]
  /** The path's eased weight. */
  pathW: number
  /** The lines between two grounds, lit from the panel — keys, '' for no ground — with an eased weight. */
  crossing: { a: string; b: string; w: number } | null
  /** Eased, a node each: how far its name has faded in. Written by `draw`. */
  label: Float32Array
  /** A node each: where its name went last — under, right, left, over — so it keeps going there. Written by `draw`. */
  spot: Int8Array
}

/** What the pane asks the look to ease towards. */
export interface LookAim {
  /** The notes lit, 1 each, or null when nothing is. */
  lit: Uint8Array | null
  dim: number
  /** The note whose lines are lit, or -1. */
  centre: number
  path: boolean
  crossing: { a: string; b: string } | null
}

export function blankLook(n: number, open: ReadonlySet<string>): Look {
  return {
    hover: -1,
    selected: -1,
    path: [],
    found: new Set(),
    current: -1,
    open,
    dragging: -1,
    keystones: new Set(),
    islands: [],
    ghost: null,
    emph: new Float32Array(n).fill(1),
    dim: 0,
    centres: [],
    pathW: 0,
    crossing: null,
    label: new Float32Array(n),
    spot: new Int8Array(n)
  }
}

/** How much of the way to its aim each eased value goes in a frame: about a sixth of a second to arrive. */
const RATE = 0.24
const step = (from: number, to: number): number => (Math.abs(to - from) < 0.004 ? to : from + (to - from) * RATE)

/** One frame of easing towards the aim. True while anything is still on its way. */
export function easeLook(l: Look, aim: LookAim): boolean {
  let more = false
  const e = l.emph
  for (let i = 0; i < e.length; i += 1) {
    const want = aim.lit ? aim.lit[i] : 1
    if (e[i] !== want) {
      e[i] = step(e[i], want)
      more = true
    }
  }
  const dim = step(l.dim, aim.dim)
  if (dim !== l.dim) more = true
  l.dim = dim
  if (aim.centre >= 0 && !l.centres.some((c) => c.i === aim.centre)) l.centres.push({ i: aim.centre, w: 0 })
  for (const c of l.centres) {
    const w = step(c.w, c.i === aim.centre ? 1 : 0)
    if (w !== c.w) more = true
    c.w = w
  }
  l.centres = l.centres.filter((c) => c.w > 0 || c.i === aim.centre)
  const pw = step(l.pathW, aim.path ? 1 : 0)
  if (pw !== l.pathW) more = true
  l.pathW = pw
  if (aim.crossing) {
    if (!l.crossing || l.crossing.a !== aim.crossing.a || l.crossing.b !== aim.crossing.b) l.crossing = { ...aim.crossing, w: 0 }
    const w = step(l.crossing.w, 1)
    if (w !== l.crossing.w) more = true
    l.crossing.w = w
  } else if (l.crossing) {
    l.crossing.w = step(l.crossing.w, 0)
    more = true
    if (l.crossing.w === 0) l.crossing = null
  }
  return more
}

/** How far a lane's ground reaches past its outermost notes, in graph units. */
const GROUND_PAD = 26
/** How far an island's dashed line stands off its notes. */
const ISLAND_PAD = 13

/**
 * A convex hull grown outward by `pad`: each edge pushed out along its
 * normal, each corner an arc between the two — the path a disc of radius
 * `pad` traces rolled round the outside. One path, so its fill is one even
 * wash with no seams where a stroke would have overlapped itself.
 */
export function groundPath(ctx: CanvasRenderingContext2D, shape: readonly { x: number; y: number }[], pad: number): void {
  ctx.beginPath()
  if (shape.length === 1) {
    ctx.arc(shape[0].x, shape[0].y, pad, 0, Math.PI * 2)
    return
  }
  let area = 0
  for (let i = 0; i < shape.length; i += 1) {
    const a = shape[i]
    const b = shape[(i + 1) % shape.length]
    area += a.x * b.y - b.x * a.y
  }
  // Which way round the hull goes decides which side is out. Two points have
  // no area; either way round is out for a capsule.
  const turn = area >= 0 ? -1 : 1
  const normal = (a: { x: number; y: number }, b: { x: number; y: number }): number =>
    Math.atan2(b.y - a.y, b.x - a.x) + (turn * Math.PI) / 2
  const n = shape.length
  for (let i = 0; i < n; i += 1) {
    const prev = shape[(i - 1 + n) % n]
    const at = shape[i]
    const next = shape[(i + 1) % n]
    ctx.arc(at.x, at.y, pad, normal(prev, at), normal(at, next), turn > 0)
  }
  ctx.closePath()
}

type Spaced = CanvasRenderingContext2D & { letterSpacing?: string }

/** Small capitals in the chrome's mono, as a lane's name is set. */
function caps(ctx: CanvasRenderingContext2D, ink: Ink, size: number, spacing: number): void {
  ctx.font = `600 ${size}px ${ink.mono}`
  ;(ctx as Spaced).letterSpacing = `${spacing}px`
}

/** What `draw` says back: whether names are still fading, so the pane asks for another frame. */
export interface Drawn {
  easing: boolean
  /** The notes named this frame, regardless of the pointer — what the check reads. */
  named: number[]
}

/**
 * One frame. `w` and `h` are the canvas in CSS pixels; the context is already
 * scaled for the screen's pixel ratio.
 */
export function draw(ctx: CanvasRenderingContext2D, m: GraphModel, v: View, w: number, h: number, ink: Ink, look: Look): Drawn {
  ctx.save()
  ctx.clearRect(0, 0, w, h)
  const { nodes, edges } = m
  const ghost = look.ghost
  const sx = (x: number): number => x * v.k + v.x
  const sy = (y: number): number => y * v.k + v.y
  // A margin, so a node half off the edge, or its label, is still drawn.
  const onScreen = (x: number, y: number, pad: number): boolean => x > -pad && x < w + pad && y > -pad && y < h + pad
  const dim = look.dragging >= 0 ? 0 : look.dim
  // How present each note is: stepped back as far as `dim` says when it is
  // not lit, and faint whatever is lit when a filter has stepped it back.
  const alpha = new Float32Array(nodes.length)
  for (let i = 0; i < nodes.length; i += 1) {
    alpha[i] = ghost && ghost[i] ? 0.1 : 1 - dim * (1 - (look.emph[i] ?? 1)) * 0.8
  }

  /* ---- the ground: each lane's, under everything ---- */
  const base = ctx.getTransform()
  ctx.translate(v.x, v.y)
  ctx.scale(v.k, v.k)
  const tops: { label: string; x: number; y: number; a: number; size: number }[] = []
  for (const g of m.groups) {
    const all: { x: number; y: number; r: number }[] = []
    let gx = 0
    let gy = 0
    let seen = 0
    for (let i = 0; i < nodes.length; i += 1) {
      const n = nodes[i]
      if (n.group !== g.key || n.shelf) continue
      all.push({ x: n.x, y: n.y, r: n.r })
      gx += n.x
      gy += n.y
      if (!ghost || !ghost[i]) seen += 1
    }
    if (!all.length) continue
    gx /= all.length
    gy /= all.length
    // The ground is where MOST of a lane's notes stand. One pulled far off by
    // its links stands off it, rather than stretching the lane over the
    // middle of the graph to reach it.
    const far = all.map((p) => Math.hypot(p.x - gx, p.y - gy)).sort((a, b) => a - b)
    const reach = Math.max(far[Math.floor(far.length / 2)] * 2.2, 60)
    const pts = all.filter((p) => Math.hypot(p.x - gx, p.y - gy) <= reach)
    let maxR = 0
    for (const p of pts) if (p.r > maxR) maxR = p.r
    const shape = hull(pts)
    const pad = GROUND_PAD + maxR
    // A wash of ink rather than a grey of its own, so where two grounds meet
    // the overlap is darker and both edges can still be read. A ground whose
    // every note a filter stepped back steps back with them.
    const a = seen ? 1 : 0.35
    groundPath(ctx, shape, pad)
    ctx.fillStyle = withAlpha(ink.ink, 0.04 * a)
    ctx.fill()
    let top = Infinity
    let cx = 0
    for (const p of pts) {
      if (p.y < top) top = p.y
      cx += p.x
    }
    tops.push({ label: g.label, x: cx / pts.length, y: top - pad, a, size: all.length })
  }

  // Islands: a dashed line round each, cut off from the rest as the line is.
  const isles: { label: string; x: number; y: number }[] = []
  ctx.setLineDash([4 / v.k, 3.5 / v.k])
  ctx.lineWidth = 1 / v.k
  for (const isle of look.islands) {
    const pts = isle.map((i) => nodes[i]).filter((n) => n)
    if (!pts.length) continue
    const shown = isle.some((i) => !ghost || !ghost[i])
    let maxR = 0
    for (const n of pts) if (n.r > maxR) maxR = n.r
    groundPath(ctx, hull(pts), ISLAND_PAD + maxR)
    ctx.strokeStyle = withAlpha(ink.ink3, shown ? 0.55 : 0.15)
    ctx.stroke()
    if (!shown) continue
    let top = Infinity
    let cx = 0
    for (const n of pts) {
      if (n.y < top) top = n.y
      cx += n.x
    }
    isles.push({ label: t('ISLAND · {n}', { n: pts.length }), x: cx / pts.length, y: top - ISLAND_PAD - maxR })
  }
  ctx.setLineDash([])

  /* ---- the lines ---- */
  const hair = 0.9 / v.k
  // Fainter the more there are: thirty lines can be read one by one, three
  // thousand are a texture, and drawn as dark as thirty they are a smudge.
  const links = m.links || 1
  const density = Math.max(0.38, Math.min(1, 1.45 - Math.log10(links) * 0.32))
  // Batched by how present they are, a twentieth at a time: a vault of
  // thousands is a handful of strokes, not thousands.
  const buckets = new Map<number, number[]>()
  for (let k = 0; k < edges.length; k += 1) {
    const e = edges[k]
    const a = nodes[e.s]
    const b = nodes[e.t]
    // A line between two grounds is drawn lighter than one inside a ground:
    // the grounds stay legible, and the lines between them are still there.
    const across = a.group !== b.group ? 0.5 : 1
    const f = Math.min(alpha[e.s], alpha[e.t]) * across * density * (e.kind === 'work' ? 0.8 : 0.6)
    const q = Math.round(f * 20) / 20
    if (q <= 0) continue
    const key = q + (e.kind === 'work' ? 10 : 0)
    const list = buckets.get(key)
    if (list) list.push(k)
    else buckets.set(key, [k])
  }
  for (const [key, list] of buckets) {
    const work = key >= 10
    ctx.beginPath()
    for (const k of list) {
      const e = edges[k]
      ctx.moveTo(nodes[e.s].x, nodes[e.s].y)
      ctx.lineTo(nodes[e.t].x, nodes[e.t].y)
    }
    // A thread's lines are dashed: worked on, not linked to.
    ctx.setLineDash(work ? [3 / v.k, 3 / v.k] : [])
    ctx.strokeStyle = withAlpha(work ? ink.faint : ink.ink3, work ? key - 10 : key)
    ctx.lineWidth = hair
    ctx.stroke()
  }
  ctx.setLineDash([])
  // The lines between two grounds the panel is pointing at.
  if (look.crossing && look.crossing.w > 0.01) {
    const { a, b } = look.crossing
    ctx.beginPath()
    for (const e of edges) {
      if (e.kind !== 'link') continue
      const ga = nodes[e.s].group ?? ''
      const gb = nodes[e.t].group ?? ''
      if (!((ga === a && gb === b) || (ga === b && gb === a))) continue
      ctx.moveTo(nodes[e.s].x, nodes[e.s].y)
      ctx.lineTo(nodes[e.t].x, nodes[e.t].y)
    }
    ctx.strokeStyle = withAlpha(ink.ink2, 0.75 * look.crossing.w)
    ctx.lineWidth = hair * 1.5
    ctx.stroke()
  }
  // The lit note's own lines, darker, each one fading in as the last fades out.
  for (const c of look.centres) {
    if (c.w <= 0.01 || !nodes[c.i]) continue
    ctx.beginPath()
    for (const j of m.adj[c.i]) {
      if (ghost && ghost[j]) continue
      ctx.moveTo(nodes[c.i].x, nodes[c.i].y)
      ctx.lineTo(nodes[j].x, nodes[j].y)
    }
    ctx.strokeStyle = withAlpha(ink.ink3, 0.9 * c.w)
    ctx.lineWidth = hair * 1.5
    ctx.stroke()
  }
  // The way between two notes: in ink, heavier than any other line.
  if (look.path.length > 1 && look.pathW > 0.01) {
    ctx.beginPath()
    ctx.moveTo(nodes[look.path[0]].x, nodes[look.path[0]].y)
    for (const i of look.path.slice(1)) ctx.lineTo(nodes[i].x, nodes[i].y)
    ctx.strokeStyle = withAlpha(ink.ink, look.pathW)
    ctx.lineWidth = 2.2 / v.k
    ctx.lineJoin = 'round'
    ctx.stroke()
  }

  /* ---- the points ---- */
  // Never smaller than a dot you can see: zoomed out over a big vault a
  // note's own radius is a fraction of a pixel.
  const rad = (r: number): number => Math.max(r, 1.7 / v.k)
  const toneOf = (i: number): string => {
    const n = nodes[i]
    if (i === look.selected || i === look.dragging || i === look.current) return ink.ink
    if (look.keystones.has(i)) return ink.key
    if (n.kind === 'note' && look.open.has(n.id)) return ink.ink
    if (n.shelf) return ink.mute
    return ink.ink3
  }
  // Find's marks go under their notes: a wash round every match, the
  // current one a solid ring.
  for (const i of look.found) {
    const n = nodes[i]
    if (!n) continue
    ctx.beginPath()
    ctx.arc(n.x, n.y, rad(n.r) + 5 / v.k, 0, Math.PI * 2)
    ctx.fillStyle = i === look.current ? ink.findNow : ink.find
    ctx.fill()
  }
  // A keystone wears a thin ring of its colour, so it reads at any size.
  if (look.keystones.size) {
    ctx.beginPath()
    for (const i of look.keystones) {
      const n = nodes[i]
      if (!n || (ghost && ghost[i])) continue
      ctx.moveTo(n.x + rad(n.r) + 3.2 / v.k, n.y)
      ctx.arc(n.x, n.y, rad(n.r) + 3.2 / v.k, 0, Math.PI * 2)
    }
    ctx.strokeStyle = withAlpha(ink.key, 0.45)
    ctx.lineWidth = 1.1 / v.k
    ctx.stroke()
  }
  // The note under the pointer and the one picked wear the strip's halo; the
  // picked one a ring of ink besides.
  for (const i of [look.hover, look.selected]) {
    const n = nodes[i]
    if (!n) continue
    ctx.beginPath()
    ctx.arc(n.x, n.y, rad(n.r) + 4.5 / v.k, 0, Math.PI * 2)
    ctx.fillStyle = ink.halo
    ctx.fill()
  }
  if (nodes[look.selected]) {
    const n = nodes[look.selected]
    ctx.beginPath()
    ctx.arc(n.x, n.y, rad(n.r) + 4.5 / v.k, 0, Math.PI * 2)
    ctx.strokeStyle = ink.ink
    ctx.lineWidth = 1.5 / v.k
    ctx.stroke()
  }
  // Batched by tone and presence: one fill per pair, not one per node.
  const byFill = new Map<string, number[]>()
  for (let i = 0; i < nodes.length; i += 1) {
    const n = nodes[i]
    if (!onScreen(sx(n.x), sy(n.y), n.r * v.k + 6)) continue
    const key = `${toneOf(i)}|${Math.round(alpha[i] * 20) / 20}`
    const list = byFill.get(key)
    if (list) list.push(i)
    else byFill.set(key, [i])
  }
  for (const [key, list] of byFill) {
    const [tone, a] = key.split('|')
    const fill = withAlpha(tone, Number(a))
    ctx.beginPath()
    for (const i of list) {
      const n = nodes[i]
      if (n.kind === 'thread' || n.shelf) continue
      ctx.moveTo(n.x + rad(n.r), n.y)
      ctx.arc(n.x, n.y, rad(n.r), 0, Math.PI * 2)
    }
    ctx.fillStyle = fill
    ctx.fill()
    // A thread is drawn as its edge — a ring on the sheet — and so is a note
    // on the shelf, which has nothing to stand beside: both read as the other
    // kind of thing they are.
    ctx.beginPath()
    for (const i of list) {
      const n = nodes[i]
      if (n.kind !== 'thread' && !n.shelf) continue
      ctx.moveTo(n.x + rad(n.r), n.y)
      ctx.arc(n.x, n.y, rad(n.r), 0, Math.PI * 2)
    }
    ctx.fillStyle = ink.sheet
    ctx.fill()
    ctx.strokeStyle = fill
    ctx.lineWidth = (list.some((i) => nodes[i].shelf) ? 1.1 : 1.6) / v.k
    ctx.stroke()
  }

  /* ---- words, in screen space so they keep their size at any zoom ---- */
  ctx.setTransform(base)
  // The grounds' names, in the caps and the mono the chrome gives a lane —
  // the biggest grounds first, and a name that would land on another's left
  // out. What they cover, the notes' names below go round.
  caps(ctx, ink, 9.5, 1.4)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'bottom'
  const signs: { x: number; y: number; w: number; h: number }[] = []
  const heads = [...tops].sort((a, b) => b.size - a.size)
  const headAt = placeFirst(
    heads.map((t) => {
      const x = sx(t.x)
      const y = sy(t.y) + 16
      const tw = ctx.measureText(t.label).width
      return onScreen(x, y, 80) ? [{ x: x - tw / 2 - 2, y: y - 12, w: tw + 4, h: 13 }] : []
    })
  )
  heads.forEach((t, k) => {
    if (headAt[k] < 0) return
    const x = sx(t.x)
    const y = sy(t.y) + 16
    const tw = ctx.measureText(t.label).width
    signs.push({ x: x - tw / 2 - 2, y: y - 12, w: tw + 4, h: 13 })
    ctx.fillStyle = withAlpha(ink.mute, t.a)
    ctx.fillText(t.label, x, y)
  })
  // An island's name, where no other name already is.
  caps(ctx, ink, 8.5, 1.2)
  ctx.fillStyle = ink.mute
  for (const t of isles) {
    const x = sx(t.x)
    const y = sy(t.y) - 3
    const tw = ctx.measureText(t.label).width
    const b = { x: x - tw / 2 - 2, y: y - 11, w: tw + 4, h: 12 }
    if (!onScreen(x, y, 60) || placeFirst([[b]], signs)[0] < 0) continue
    signs.push(b)
    ctx.fillText(t.label, x, y)
  }
  // The shelf's name, over its first row, where a list's heading goes.
  if (m.shelf.length) {
    let left = Infinity
    let top = Infinity
    for (const i of m.shelf) {
      left = Math.min(left, nodes[i].x)
      top = Math.min(top, nodes[i].y)
    }
    ctx.textAlign = 'left'
    const x = sx(left) - 4
    const y = sy(top) - 12
    if (onScreen(x, y, 200)) ctx.fillText(t('LOOSE NOTES · {n}', { n: m.shelf.length }), x, y)
  }
  ;(ctx as Spaced).letterSpacing = '0px'

  // WHICH NOTES ARE NAMED, by priority, so no two names overlap: the note
  // picked and its neighbours, find's current match, the path's notes, the
  // keystones, the notes open in a tab — and, as you zoom in, every note big
  // enough on screen to carry one; in a vault small enough to take them,
  // every note. None of it asks where the pointer is: the names under the
  // pointer are laid over these afterwards, so moving the pointer never
  // changes which of these are drawn. A name drawn last frame keeps its place
  // over an equal newcomer, so a zoom does not make the names shimmer.
  const few = nodes.length <= 80 && v.k >= 0.6
  const picked = look.selected >= 0 ? new Set(m.adj[look.selected]) : null
  const onPath = new Set(look.pathW > 0.5 ? look.path : [])
  const want: { i: number; rank: number }[] = []
  for (let i = 0; i < nodes.length; i += 1) {
    const n = nodes[i]
    if (ghost && ghost[i]) continue
    if (!onScreen(sx(n.x), sy(n.y), 4)) continue
    let rank = -1
    if (i === look.selected) rank = 6
    else if (i === look.current) rank = 5.5
    else if (onPath.has(i)) rank = 4.6
    else if (look.keystones.has(i)) rank = 4.2 + n.degree / 1e4
    else if (picked?.has(i)) rank = 4 + n.degree / 1e4
    else if (n.kind === 'note' && look.open.has(n.id)) rank = 2.5
    else if (!n.shelf ? few || n.r * v.k >= 5.5 || v.k >= 1.7 : v.k >= 2.4) rank = 1 + n.degree / 1e4
    else if (look.found.has(i)) rank = 0.5
    if (rank < 0) continue
    if (rank < 3 && look.label[i] > 0.5) rank += 0.4
    want.push({ i, rank })
  }
  want.sort((a, b) => b.rank - a.rank)
  const fontOf = (rank: number): string => (rank >= 4.5 ? `600 11.5px ${ink.sans}` : `400 11px ${ink.sans}`)
  type Box = { x: number; y: number; w: number; h: number }
  /**
   * Where a note's name can go, in the order it would rather: under the
   * note, then to its right, its left, over it — the first is kept inside the
   * canvas, the others offered only where they fit. The place it had last
   * frame is offered first, so a name does not hop from side to side.
   */
  const placesOf = (i: number, font: string): { text: string; places: Box[]; at: number[] } => {
    const n = nodes[i]
    ctx.font = font
    const text = n.title.length > 48 ? `${n.title.slice(0, 46)}…` : n.title
    const tw = ctx.measureText(text).width
    const r = rad(n.r) * v.k
    const cx = sx(n.x)
    const cy = sy(n.y)
    const box = (x: number, y: number): Box => ({ x: x - 4, y: y - 2, w: tw + 8, h: 17 })
    const all = [
      box(Math.max(4, Math.min(w - tw - 4, cx - tw / 2)), cy + r + 4),
      box(cx + r + 7, cy - 7),
      box(cx - r - 7 - tw, cy - 7),
      box(Math.max(4, Math.min(w - tw - 4, cx - tw / 2)), cy - r - 19)
    ]
    const at = [0, 1, 2, 3].filter(
      (k) => k === 0 || (all[k].x >= 0 && all[k].x + all[k].w <= w && all[k].y >= 0 && all[k].y + all[k].h <= h)
    )
    const last = look.spot[i] ?? 0
    if (at.includes(last)) at.sort((a, b) => (a === last ? -1 : b === last ? 1 : a - b))
    return { text, places: at.map((k) => all[k]), at }
  }
  const offers = want.map(({ i, rank }) => ({ i, rank, ...placesOf(i, fontOf(rank)) }))
  const chosen = placeFirst(
    offers.map((o) => o.places),
    signs
  )
  const named = new Set<number>()
  const placed: (Box & { text: string; rank: number })[] = []
  const byNode = new Map<number, Box & { text: string; rank: number }>()
  offers.forEach((o, k) => {
    if (chosen[k] < 0) return
    const b = { ...o.places[chosen[k]], text: o.text, rank: o.rank }
    named.add(o.i)
    placed.push(b)
    byNode.set(o.i, b)
    look.spot[o.i] = o.at[chosen[k]]
  })
  // Each name fades in when it is placed and out when it is not: nothing pops.
  let easing = false
  for (let i = 0; i < nodes.length; i += 1) {
    const to = named.has(i) ? 1 : 0
    if (look.label[i] === to) continue
    look.label[i] = step(look.label[i], to)
    if (look.label[i] !== to) easing = true
  }
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.lineJoin = 'round'
  const lit = new Map(look.centres.filter((c) => c.w > 0.01).map((c) => [c.i, c.w]))
  const write = (b: Box & { text: string }, font: string, color: string, a: number): void => {
    ctx.font = font
    ctx.lineWidth = 3
    ctx.strokeStyle = withAlpha(ink.sheet, 0.85 * a)
    ctx.strokeText(b.text, b.x + 4, b.y + 2)
    ctx.fillStyle = withAlpha(color, a)
    ctx.fillText(b.text, b.x + 4, b.y + 2)
  }
  for (let i = 0; i < nodes.length; i += 1) {
    const la = look.label[i]
    if (la <= 0.01) continue
    // A name fading out is drawn where it last stood.
    let b = byNode.get(i)
    if (!b) {
      const o = placesOf(i, fontOf(1))
      b = { ...o.places[0], text: o.text, rank: 1 }
    }
    // The note under the pointer gets its own name, laid over the rest; its
    // name here gives way to that one rather than doubling it.
    const a = la * alpha[i] * (1 - (lit.get(i) ?? 0))
    if (a <= 0.01) continue
    write(b, fontOf(b.rank), b.rank >= 4.5 ? ink.ink : b.rank >= 2.5 ? ink.ink2 : ink.ink3, a)
  }

  // THE POINTER'S NAMES: the lit note's neighbours, in whatever room the
  // names above have left, and the lit note itself on a label of its own,
  // over everything. Faded with the note's weight, so they come and go.
  for (const c of look.centres) {
    if (c.w <= 0.01 || !nodes[c.i]) continue
    const extra = m.adj[c.i]
      .filter((j) => !named.has(j) && !(ghost && ghost[j]) && onScreen(sx(nodes[j].x), sy(nodes[j].y), 4))
      .sort((a, b) => nodes[b].degree - nodes[a].degree)
      .map((j) => placesOf(j, fontOf(2)))
    const own = placesOf(c.i, `600 11.5px ${ink.sans}`)
    const pill = own.places[0]
    const room = placeFirst(
      extra.map((o) => o.places),
      [...signs, ...placed, pill]
    )
    extra.forEach((o, k) => {
      if (room[k] >= 0) write({ ...o.places[room[k]], text: o.text }, fontOf(2), ink.ink2, c.w)
    })
    ctx.beginPath()
    ctx.roundRect(pill.x, pill.y, pill.w, pill.h, 5)
    ctx.fillStyle = withAlpha(ink.sheet, 0.94 * c.w)
    ctx.fill()
    ctx.strokeStyle = withAlpha(ink.rule, 0.9 * c.w)
    ctx.lineWidth = 1
    ctx.stroke()
    ctx.font = `600 11.5px ${ink.sans}`
    ctx.fillStyle = withAlpha(ink.ink, c.w)
    ctx.fillText(own.text, pill.x + 4, pill.y + 2)
  }
  ctx.restore()
  return { easing, named: [...named] }
}
