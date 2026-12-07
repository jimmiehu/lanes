import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  buildModel,
  findIn,
  fit,
  moving,
  nodeAt,
  positions,
  tick,
  zoomAt,
  type GraphModel,
  type GraphView,
  type ThreadLike,
  type VaultGraph,
  type View
} from '@shared/graph'
import { crossings, pathBetween, shapeOf, sharedNeighbours, stepsFrom, type Shape } from '@shared/graphShape'
import type { LaneDef } from '@shared/types'
import { blankLook, draw, easeLook, inkOf, type Ink, type Look, type LookAim } from '../lib/graphDraw'
import GraphPanel, { type PanelFact, type PanelSelected } from './GraphPanel'
import type { FindEngine } from './NoteEditor'
import { k, lang, t, tn } from '@shared/i18n'

/** A grouping's words, by the ground it groups on — keys, said with `t`. */
const GROUND_WORDS: Record<string, { name: string; none: string; reaches: string }> = {
  lane: { name: k('Lane'), none: k('NO LANE'), reaches: k('The other lanes its links go to') },
  folder: { name: k('Folder'), none: k('NO FOLDER'), reaches: k('The other folders its links go to') },
  cluster: { name: k('Cluster'), none: k('NO CLUSTER'), reaches: k('The other clusters its links go to') }
}
const notesSaid = (n: number): string => tn(n, '{n} note', '{n} notes')
const linksSaid = (n: number): string => tn(n, '{n} link', '{n} links')

/**
 * THE GRAPH TAB: the vault drawn as its notes and the links between them, on
 * the right, where notes go, with a panel beside it that says what the
 * picture adds up to. See docs/graph.md.
 *
 * The model and the layout are shared/graph.ts, the vault's shape (islands,
 * keystones, paths) shared/graphShape.ts, the drawing lib/graphDraw.ts and
 * the panel GraphPanel.tsx; this is the pane round them — the canvas, the
 * pointer, what is picked and what a filter steps back, the line of actions
 * under the head, and what is remembered between visits.
 */

/** What the pane hands the find bar: the graph finds its own notes, as the editor finds its own lines. */
export interface GraphBridge {
  find: FindEngine
}

interface Props {
  /** The vault as main read it, or null until it has. */
  graph: VaultGraph | null
  /** Its shape, worked out once for the window — or here, when not handed over. Must be `graph`'s. */
  shape?: Shape | null
  view: GraphView
  lanes: LaneDef[]
  /** The threads by the names the rail gives them, for the threads layer. */
  threads: ThreadLike[]
  /** Notes a tab holds, drawn in ink. */
  open: ReadonlySet<string>
  /** Asked to look at a note — the one in front when the graph was opened. `n` changes for every ask. */
  aim: { path: string; n: number } | null
  padX: string
  header: React.ReactNode
  bridge: React.MutableRefObject<GraphBridge | null>
  onView: (next: GraphView) => void
  /** A note opened — `newTab` the ⌘ on the click — or a thread, which opens on the left. */
  onOpen: (kind: 'note' | 'chat', id: string, newTab: boolean) => void
  /** Right-click on a note or a thread: the menu its row in the rail has. */
  onMenu: (e: React.MouseEvent, kind: 'note' | 'chat', id: string, title: string) => void
}

/**
 * WHAT IS REMEMBERED BETWEEN VISITS. Opening a note from the graph replaces
 * the graph's tab with the note, as a link does, and ⌘[ comes back to it: the
 * pane is mounted afresh, and without this it would lay the vault out from
 * nothing and open somewhere else. So where every note stood, where you were
 * looking and which note was picked are kept for the session, and coming back
 * is coming back to the same picture, the note you opened picked.
 */
const memo: {
  pos: Map<string, { x: number; y: number }>
  view: View | null
  /** The note picked — or the one you opened, which is picked when you come back. */
  sel: string | null
  /** You have panned or zoomed: the view is yours, and stops following the layout as it settles. */
  touched: boolean
  group: string
  /**
   * The last ask to look at a note that was carried out. An ask is carried
   * out once: coming back to the graph by ⌘[, or the vault changing under
   * it, must keep the note you left by and the view where you put it — not
   * go back to the note the graph was first opened from.
   */
  aimed: number
} = { pos: new Map(), view: null, sel: null, touched: false, group: '', aimed: 0 }

/** A press this far from where it started is a drag, not a click. */
const SLOP = 4

/**
 * HOVER, WITH INTENT. The pointer has to rest on a note for a moment before
 * it is lit — a breath from nothing, a little longer from another note —
 * and leaving takes longer still, with some room past a note's edge before
 * it counts as left. A pointer crossing the graph to somewhere else lights
 * nothing on its way; one wobbling on the edge of a dot does not make it blink.
 */
const HOVER_IN = 24
const HOVER_SWAP = 70
const HOVER_OUT = 140
const HOVER_KEEP = 10

/** What the view is following, framed: the whole graph, or a note and its neighbours, never too far in or out. */
function wanted(m: GraphModel, follow: 'all' | number | null, w: number, h: number): View | null {
  if (follow === null) return null
  if (follow === 'all') return fit(m, w, h, 56)
  if (!m.nodes[follow]) return null
  const v = fit(m, w, h, 90, [follow, ...m.adj[follow]])
  const k = Math.min(Math.max(v.k, 0.9), 1.8)
  return zoomAt(v, k / v.k, w / 2, h / 2)
}

/**
 * How long a cold layout may run before its first frame: enough for the
 * sample vault to arrive settled, and for a big one to arrive as a shape
 * rather than a scatter, without holding the window for long.
 */
const WARM_MS = 120

const lerp = (a: View, b: View, t: number): View => ({ k: a.k + (b.k - a.k) * t, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
const near = (a: View, b: View): boolean => Math.abs(a.k - b.k) < 0.002 && Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5
const pct = (x: number): string => `${Math.round(x * 100)}%`
const DAY = 86_400_000

export default function GraphPaneBody(p: Props): React.JSX.Element {
  const wrap = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const model = useRef<GraphModel | null>(null)
  /** The graph the model was built from: the shape is only read against the model built from the same graph. */
  const modelGraph = useRef<VaultGraph | null>(null)
  /** Each note in the graph, the node that draws it, or -1. */
  const nodeOfNote = useRef<Int32Array>(new Int32Array(0))
  const view = useRef<View>(memo.view ?? { k: 1, x: 0, y: 0 })
  const size = useRef({ w: 0, h: 0 })
  const ink = useRef<Ink | null>(null)
  const look = useRef<Look>(blankLook(0, p.open))
  const aim = useRef<LookAim>({ lit: null, dim: 0, centre: -1, path: false, crossing: null })
  const named = useRef<number[]>([])
  const found = useRef<number[]>([])
  /** The view being glided to — a find's match, a fit, a note picked from the panel — or null. */
  const glide = useRef<View | null>(null)
  /**
   * What the view follows while the layout settles, until you move it
   * yourself: the whole graph, or one note and its neighbours — the note the
   * graph was opened from. Followed rather than looked at once, because a
   * layout still settling moves the very thing you were shown. Coming back —
   * by ⌘[, or the tab opened again — the view is where it was left, and
   * follows nothing until it is asked to.
   */
  const follow = useRef<'all' | number | null>(memo.touched || memo.view ? null : 'all')
  const raf = useRef(0)
  const press = useRef<{ x: number; y: number; node: number; view: View; moved: boolean; meta: boolean; shift: boolean } | null>(null)
  const hoverWant = useRef(-1)
  const hoverTimer = useRef(0)
  const crossingAt = useRef<{ a: string; b: string } | null>(null)
  const [hover, setHover] = useState<{ kind: 'note' | 'thread'; id: string; note: number; degree: number } | null>(null)
  const [counts, setCounts] = useState({ notes: 0, links: 0, unlinked: 0, threads: 0 })
  const [grabbing, setGrabbing] = useState(false)
  /** Bumped each time the model is built: what the panel's numbers are read against. */
  const [built, setBuilt] = useState(0)
  // How many graphs, as `lanes:graph` answered, this pane has been built from — for the check.
  const reads = useRef<{ last: VaultGraph | null; n: number }>({ last: null, n: 0 })
  const [sel, setSel] = useState<string | null>(memo.sel)
  const [pathTo, setPathTo] = useState<string | null>(null)
  const [depth, setDepth] = useState(0)
  const propsRef = useRef(p)
  propsRef.current = p
  look.current.open = p.open

  const shape = useMemo(() => (p.shape !== undefined ? p.shape : p.graph ? shapeOf(p.graph) : null), [p.shape, p.graph])
  const noteAt = useMemo(() => new Map((p.graph?.notes ?? []).map((n, i) => [n.path, i])), [p.graph])
  const now = useRef({ sel, pathTo, depth, shape, noteAt })
  now.current = { sel, pathTo, depth, shape, noteAt }

  const remember = useCallback(() => {
    const m = model.current
    if (m) memo.pos = positions(m)
    memo.view = view.current
  }, [])

  /** One picture, as things stand. True while names are still fading in or out. */
  const paint = useCallback((): boolean => {
    const c = canvas.current
    const m = model.current
    const { w, h } = size.current
    if (!c || !m || !w || !h) return false
    const ctx = c.getContext('2d')
    if (!ctx) return false
    ink.current ??= inkOf()
    const dpr = window.devicePixelRatio || 1
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const d = draw(ctx, m, view.current, w, h, ink.current, look.current)
    named.current = d.named
    return d.easing
  }, [])

  /**
   * One frame: the layout stepped for as long as a frame can spare (a vault
   * of thousands takes a few steps a frame, the sample hundreds), the view
   * moved on, what is lit eased a step, and the picture drawn. It asks for
   * the next frame only while something is still moving — at rest the graph
   * costs nothing.
   */
  const frame = useCallback(() => {
    raf.current = 0
    const m = model.current
    if (!m) return
    if (moving(m)) {
      const t0 = performance.now()
      do tick(m)
      while (moving(m) && performance.now() - t0 < 8)
    }
    const { w, h } = size.current
    let more = moving(m)
    const want = w && h ? wanted(m, follow.current, w, h) : null
    if (want) {
      view.current = lerp(view.current, want, 0.2)
      if (!near(view.current, want)) more = true
    } else if (glide.current) {
      view.current = lerp(view.current, glide.current, 0.22)
      if (near(view.current, glide.current)) {
        view.current = glide.current
        glide.current = null
      } else more = true
    }
    if (easeLook(look.current, aim.current)) more = true
    if (paint()) more = true
    if (more) raf.current = requestAnimationFrame(frame)
    else remember()
  }, [paint, remember])

  const kick = useCallback(() => {
    if (!raf.current) raf.current = requestAnimationFrame(frame)
  }, [frame])

  // The frame asked for is let go with the pane — and forgotten, or `kick`
  // would take the id of a frame that will never come for one still on its
  // way and never ask again. React's development build unmounts every effect
  // once and mounts it again, so there a stale id stopped the graph moving at
  // all: the view never followed, a fit never arrived.
  useEffect(
    () => () => {
      if (raf.current) cancelAnimationFrame(raf.current)
      raf.current = 0
      window.clearTimeout(hoverTimer.current)
      remember()
    },
    [remember]
  )

  /**
   * What the picture eases towards: the note under the pointer and its
   * neighbours; else the lines between two grounds the panel points at; else
   * the way between two notes; else the note picked and its neighbours; else
   * nothing lit and nothing stepped back.
   */
  const retarget = useCallback(() => {
    const m = model.current
    const l = look.current
    if (!m) return
    const n = m.nodes.length
    const lit = (list: Iterable<number>): Uint8Array => {
      const a = new Uint8Array(n)
      for (const i of list) if (i >= 0 && i < n) a[i] = 1
      return a
    }
    const path = l.path.length > 1
    const cross = crossingAt.current
    if (l.dragging >= 0) aim.current = { lit: null, dim: 0, centre: -1, path, crossing: null }
    else if (l.hover >= 0) aim.current = { lit: lit([l.hover, ...m.adj[l.hover]]), dim: 1, centre: l.hover, path, crossing: null }
    else if (cross) {
      const ends: number[] = []
      for (const e of m.edges) {
        if (e.kind !== 'link') continue
        const ga = m.nodes[e.s].group ?? ''
        const gb = m.nodes[e.t].group ?? ''
        if ((ga === cross.a && gb === cross.b) || (ga === cross.b && gb === cross.a)) ends.push(e.s, e.t)
      }
      aim.current = { lit: lit(ends), dim: 0.85, centre: -1, path, crossing: cross }
    } else if (path) aim.current = { lit: lit(l.path), dim: 0.85, centre: -1, path: true, crossing: null }
    else if (l.selected >= 0)
      aim.current = { lit: lit([l.selected, ...m.adj[l.selected]]), dim: 0.6, centre: l.selected, path: false, crossing: null }
    else aim.current = { lit: null, dim: 0, centre: -1, path: false, crossing: null }
    kick()
  }, [kick])

  /**
   * Everything the look takes from the vault's shape and the filters, by
   * index into the model as it is now: the note picked, the way, the
   * keystones and islands when marked, and the notes a filter steps back.
   * Asked when the model is built and whenever any of those change.
   */
  const derive = useCallback(() => {
    const m = model.current
    if (!m) return
    const { sel: picked, pathTo: other, depth: steps, shape: s, noteAt: at } = now.current
    const v = propsRef.current.view
    const g = propsRef.current.graph
    const l = look.current
    const nodeOf = nodeOfNote.current
    const ok = Boolean(s && g && modelGraph.current === g)
    const byId = (id: string | null): number => {
      if (!id) return -1
      const k = at.get(id)
      return k !== undefined && k < nodeOf.length ? nodeOf[k] : -1
    }
    l.selected = byId(picked)
    l.path = []
    if (ok && picked && other) {
      const a = at.get(picked)
      const b = at.get(other)
      const way = a !== undefined && b !== undefined ? pathBetween(s!.adj, a, b) : null
      if (way) l.path = way.map((k) => nodeOf[k]).filter((i) => i >= 0)
    }
    l.keystones = new Set(ok && v.keystones ? s!.keystones.map((k) => nodeOf[k]).filter((i) => i >= 0) : [])
    l.islands =
      ok && v.islands ? s!.islands.map((k) => s!.parts[k].map((j) => nodeOf[j]).filter((i) => i >= 0)).filter((a) => a.length) : []
    // The filters step notes back rather than taking them away: the picture
    // keeps its shape, and what is filtered out is still there, faintly, to
    // say where it was.
    const ghost = new Uint8Array(m.nodes.length)
    let any = false
    const hidden = v.group !== 'none' ? new Set(v.hidden) : new Set<string>()
    const cutoff = v.edited ? Date.now() - v.edited * DAY : 0
    const within = l.selected >= 0 && steps > 0 ? stepsFrom(m.adj, l.selected, steps) : null
    m.nodes.forEach((n, i) => {
      if (i === l.selected) return
      let out = hidden.size > 0 && hidden.has(n.group ?? '')
      if (!out && cutoff && n.kind === 'note' && g) {
        const edited = g.notes[n.note]?.edited ?? 0
        out = edited > 0 && edited < cutoff
      }
      if (!out && within) out = !within.has(i)
      if (out) {
        ghost[i] = 1
        any = true
      }
    })
    l.ghost = any ? ghost : null
    // A note stepped back cannot stay lit under the pointer.
    if (l.hover >= 0 && l.ghost?.[l.hover]) {
      l.hover = -1
      hoverWant.current = -1
      setHover(null)
    }
    retarget()
  }, [retarget])

  /* ---------- the model, built again when the vault or the way of looking changes ---------- */

  const threadsKey = useMemo(() => p.threads.map((t) => `${t.id}:${t.lane ?? ''}:${t.title}`).join('|'), [p.threads])
  const lanesKey = useMemo(() => p.lanes.map((l) => `${l.id}:${l.folder}:${l.name}`).join('|'), [p.lanes])
  useEffect(() => {
    const g = p.graph
    if (!g) return
    if (reads.current.last !== g) reads.current = { last: g, n: reads.current.n + 1 }
    const was = model.current
    const keep = was ? positions(was) : memo.pos
    const m = buildModel(g, { view: p.view, lanes: p.lanes, threads: p.threads, keep, seed: was?.seed })
    // Cut another way, the notes have somewhere else to be: they are let go
    // to walk there, rather than left where the last grouping put them.
    const cut = `${p.view.group}|${lanesKey}`
    const recut = Boolean(memo.group && memo.group !== cut)
    if (recut) m.alpha = Math.max(m.alpha, 0.7)
    memo.group = cut
    // Every note where it was, but a link made or lost: the layout is woken
    // enough to take it in, and no more.
    const shapeKey = (x: GraphModel): string => x.edges.map((e) => `${x.nodes[e.s].id}>${x.nodes[e.t].id}`).join('\n')
    if (was && m.alpha < 0.25 && shapeKey(was) !== shapeKey(m)) m.alpha = 0.25
    // A cold start runs for a moment before it is drawn at all.
    if (m.alpha >= 0.9) {
      const t0 = performance.now()
      while (moving(m) && performance.now() - t0 < WARM_MS) tick(m)
    }
    // What is lit, and how far each name has faded in, carried over by id:
    // the vault changing under the picture is not a reason to flash it.
    const l = look.current
    const emph = new Float32Array(m.nodes.length).fill(1)
    const label = new Float32Array(m.nodes.length)
    const spot = new Int8Array(m.nodes.length)
    const at = (id: string | null): number => (id ? m.nodes.findIndex((n) => n.id === id) : -1)
    if (was) {
      const before = new Map(was.nodes.map((n, i) => [n.id, i]))
      m.nodes.forEach((n, i) => {
        const j = before.get(n.id)
        if (j === undefined) return
        emph[i] = l.emph[j] ?? 1
        label[i] = l.label[j] ?? 0
        spot[i] = l.spot[j] ?? 0
      })
    }
    l.emph = emph
    l.label = label
    l.spot = spot
    // The note under the pointer stays lit, by id, as long as it is still
    // there: a note written elsewhere is no reason for the light to go out
    // under a pointer that has not moved.
    const carried = (i: number): number => (was && i >= 0 ? at(was.nodes[i]?.id ?? null) : -1)
    l.centres = l.centres.map((c) => ({ i: carried(c.i), w: c.w })).filter((c) => c.i >= 0)
    l.hover = carried(l.hover)
    hoverWant.current = carried(hoverWant.current)
    l.dragging = -1
    // A find stays on what it found: the same notes, by id, in the new model.
    if (found.current.length && was) {
      const ids = found.current.map((i) => was.nodes[i]?.id)
      found.current = ids.map((id) => at(id ?? null)).filter((i) => i >= 0)
      l.found = new Set(found.current)
      l.current = l.current >= 0 ? at(was.nodes[l.current]?.id ?? null) : -1
    }
    const nodeOf = new Int32Array(g.notes.length).fill(-1)
    m.nodes.forEach((n, i) => {
      if (n.note >= 0) nodeOf[n.note] = i
    })
    nodeOfNote.current = nodeOf
    model.current = m
    modelGraph.current = g
    const { w, h } = size.current
    // The first picture this session is the graph fitted, straight away —
    // not a glide in from the corner.
    if (!was && w && h && follow.current === 'all' && !memo.view) view.current = fit(m, w, h, 56)
    // Followed by id, as the pick is. Cut another way, the whole picture
    // moves, and the view follows the whole of it unless you have taken it.
    if (typeof follow.current === 'number') {
      const id = was?.nodes[follow.current]?.id ?? null
      follow.current = recut ? 'all' : at(id) >= 0 ? at(id) : 'all'
    } else if (recut && follow.current === null && !memo.touched) follow.current = 'all'
    derive()
    setCounts({
      notes: m.nodes.filter((n) => n.kind === 'note').length,
      links: m.links,
      unlinked: m.unlinked,
      threads: m.nodes.filter((n) => n.kind === 'thread').length
    })
    const lit = m.nodes[l.hover]
    setHover(lit ? { kind: lit.kind, id: lit.id, note: lit.note, degree: lit.degree } : null)
    setBuilt((b) => b + 1)
    kick()
    // The keys stand for the arrays: a new array with the same lanes is no
    // reason to lay the vault out again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.graph, p.view.group, p.view.threads, p.view.unlinked, lanesKey, threadsKey, kick, derive])

  // The pick, the way, the marks and the filters, read again when they change.
  const hiddenKey = p.view.hidden.join('\n')
  const lastFocus = useRef('')
  useEffect(() => {
    derive()
    // Focused on a note's neighbourhood, the view goes to it: the notes left
    // standing, framed, every time the focus moves or widens.
    const m = model.current
    const { w, h } = size.current
    const key = depth > 0 && sel ? `${sel}|${depth}` : ''
    if (key && key !== lastFocus.current && m && w && h && look.current.ghost) {
      const keep = m.nodes.map((_, i) => i).filter((i) => !look.current.ghost?.[i])
      const v = fit(m, w, h, 70, keep)
      const k = Math.min(v.k, 1.8)
      glide.current = zoomAt(v, k / v.k, w / 2, h / 2)
      follow.current = null
      kick()
    }
    lastFocus.current = key
  }, [built, sel, pathTo, depth, shape, p.view.keystones, p.view.islands, hiddenKey, p.view.edited, p.view.group, derive, kick])

  /** Pick a note — or let go, with null. From the panel, the view goes to it if it is out of sight. */
  const pick = useCallback(
    (path: string | null, centre = false) => {
      setSel(path)
      memo.sel = path
      setPathTo(null)
      if (!path) setDepth(0)
      if (!path || !centre) return
      const m = model.current
      const k = now.current.noteAt.get(path)
      const i = k !== undefined ? (nodeOfNote.current[k] ?? -1) : -1
      const { w, h } = size.current
      if (!m || i < 0 || !w || !h) return
      const n = m.nodes[i]
      const v = view.current
      const x = n.x * v.k + v.x
      const y = n.y * v.k + v.y
      if (x > 60 && x < w - 60 && y > 60 && y < h - 60) return
      const kk = Math.max(v.k, 1)
      glide.current = { k: kk, x: w / 2 - n.x * kk, y: h / 2 - n.y * kk }
      follow.current = null
      kick()
    },
    [kick]
  )

  /** Open a note: here, in the graph's tab — picked when you come back — or in a tab of its own. */
  const openNote = useCallback(
    (path: string, newTab: boolean) => {
      if (!newTab) memo.sel = path
      remember()
      propsRef.current.onOpen('note', path, newTab)
    },
    [remember]
  )

  /* ---------- asked to look at a note ---------- */

  const aimN = p.aim?.n ?? 0
  useEffect(() => {
    const m = model.current
    const path = propsRef.current.aim?.path
    if (!m || !path || aimN === memo.aimed) return
    const i = m.nodes.findIndex((n) => n.id === path)
    if (i < 0) return
    memo.aimed = aimN
    // Opened from a note, the graph starts there: the note picked, and it and
    // its neighbours followed while the layout settles.
    pick(path)
    follow.current = i
    glide.current = null
    kick()
    // `p.graph` too: an aim that arrives before the graph has is kept until it lands.
  }, [aimN, p.graph, kick, pick])

  /* ---------- the canvas's size, and the theme's colours ---------- */

  useEffect(() => {
    const el = wrap.current
    const c = canvas.current
    if (!el || !c) return
    const fitTo = (): void => {
      const r = el.getBoundingClientRect()
      const dpr = window.devicePixelRatio || 1
      const w = Math.max(1, Math.round(r.width))
      const h = Math.max(1, Math.round(r.height))
      const was = size.current
      const first = !was.w
      size.current = { w, h }
      c.width = Math.round(w * dpr)
      c.height = Math.round(h * dpr)
      c.style.width = `${w}px`
      c.style.height = `${h}px`
      // Opened for the first time this session: straight to the fitted view,
      // not a glide in from the corner. Resized — the panel opened or shut,
      // the window dragged — what was in the middle stays in the middle.
      if (first && follow.current === 'all' && !memo.view && model.current) view.current = fit(model.current, w, h, 56)
      else if (!first) {
        const dx = (w - was.w) / 2
        const dy = (h - was.h) / 2
        view.current = { ...view.current, x: view.current.x + dx, y: view.current.y + dy }
        if (glide.current) glide.current = { ...glide.current, x: glide.current.x + dx, y: glide.current.y + dy }
      }
      paint()
      kick()
    }
    fitTo()
    const ro = new ResizeObserver(fitTo)
    ro.observe(el)
    const mo = new MutationObserver(() => {
      ink.current = inkOf()
      kick()
    })
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'style'] })
    return () => {
      ro.disconnect()
      mo.disconnect()
    }
  }, [paint, kick])

  // A tab opened or closed on the right changes which notes are drawn in ink.
  useEffect(() => kick(), [p.open, kick])

  /* ---------- find: the graph finds its own notes ---------- */

  useEffect(() => {
    const centre = (i: number): void => {
      const m = model.current
      const { w, h } = size.current
      if (!m || !w || !h || i < 0) return
      const n = m.nodes[i]
      const k = Math.max(view.current.k, 1.1)
      glide.current = { k, x: w / 2 - n.x * k, y: h / 2 - n.y * k }
      follow.current = null
      kick()
    }
    p.bridge.current = {
      find: {
        run: (q) => {
          const m = model.current
          found.current = m ? findIn(m, q) : []
          look.current.found = new Set(found.current)
          look.current.current = -1
          kick()
          return found.current.length
        },
        first: () => 0,
        show: (i) => {
          const at = found.current[i] ?? -1
          look.current.current = at
          centre(at)
          kick()
        },
        // Closing the bar leaves you on the match, as a find does anywhere:
        // here that is the note picked, its relations in the panel.
        select: (i) => {
          const at = found.current[i] ?? -1
          const n = at >= 0 ? model.current?.nodes[at] : undefined
          if (n?.kind === 'note') pick(n.id)
        },
        clear: () => {
          found.current = []
          look.current.found = new Set()
          look.current.current = -1
          kick()
        }
      }
    }
    const bridge = p.bridge
    return () => {
      bridge.current = null
    }
  }, [p.bridge, kick, pick])

  /* ---------- the pointer ---------- */

  const local = (e: { clientX: number; clientY: number }): { x: number; y: number } => {
    const r = canvas.current?.getBoundingClientRect()
    return { x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0) }
  }

  /** The note under a point, passing over what a filter has stepped back. */
  const pickAt = (x: number, y: number): number => {
    const m = model.current
    if (!m) return -1
    const ghost = look.current.ghost
    return nodeAt(m, view.current, x, y, 4, ghost ? (i) => ghost[i] === 1 : undefined)
  }

  const hoverTo = useCallback(
    (i: number) => {
      window.clearTimeout(hoverTimer.current)
      hoverWant.current = i
      if (look.current.hover === i) return
      look.current.hover = i
      const n = i >= 0 ? model.current?.nodes[i] : undefined
      setHover(n ? { kind: n.kind, id: n.id, note: n.note, degree: n.degree } : null)
      retarget()
    },
    [retarget]
  )

  /** The pointer moved over the canvas with nothing pressed: light what it rests on, with intent. */
  const hoverNear = (x: number, y: number): void => {
    const m = model.current
    if (!m) return
    let i = pickAt(x, y)
    const cur = look.current.hover
    if (i < 0 && cur >= 0 && m.nodes[cur]) {
      const n = m.nodes[cur]
      const v = view.current
      if (Math.hypot(n.x * v.k + v.x - x, n.y * v.k + v.y - y) <= Math.max(n.r * v.k, 1.7) + HOVER_KEEP) i = cur
    }
    if (i === hoverWant.current) return
    hoverWant.current = i
    window.clearTimeout(hoverTimer.current)
    if (i === cur) return
    hoverTimer.current = window.setTimeout(() => hoverTo(hoverWant.current), i < 0 ? HOVER_OUT : cur < 0 ? HOVER_IN : HOVER_SWAP)
  }

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    if (e.button !== 0 || !model.current) return
    const at = local(e)
    e.currentTarget.focus({ preventScroll: true })
    // Captured, so a drag that leaves the canvas still ends here. A pointer the
    // browser no longer counts as down (a synthetic one, or one lifted between
    // events) refuses capture; the press still stands without it.
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      /* no capture, same press */
    }
    press.current = { ...at, node: pickAt(at.x, at.y), view: view.current, moved: false, meta: e.metaKey || e.ctrlKey, shift: e.shiftKey }
  }

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    const m = model.current
    if (!m) return
    const at = local(e)
    const pr = press.current
    if (!pr) return hoverNear(at.x, at.y)
    if (!pr.moved && Math.hypot(at.x - pr.x, at.y - pr.y) < SLOP) return
    pr.moved = true
    if (pr.node >= 0 && !m.nodes[pr.node].shelf) {
      // A note dragged: held under the pointer, and the layout woken so its
      // neighbours follow it on their links.
      const n = m.nodes[pr.node]
      n.fx = (at.x - view.current.x) / view.current.k
      n.fy = (at.y - view.current.y) / view.current.k
      if (look.current.dragging !== pr.node) {
        look.current.dragging = pr.node
        retarget()
      }
      m.alphaTarget = 0.25
      if (m.alpha < 0.25) m.alpha = 0.25
    } else {
      view.current = { ...pr.view, x: pr.view.x + at.x - pr.x, y: pr.view.y + at.y - pr.y }
      follow.current = null
      glide.current = null
      memo.touched = true
      setGrabbing(true)
    }
    kick()
  }

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    const pr = press.current
    press.current = null
    setGrabbing(false)
    const m = model.current
    if (!pr || !m) return
    if (pr.moved) {
      if (look.current.dragging >= 0) {
        const n = m.nodes[look.current.dragging]
        n.fx = null
        n.fy = null
        m.alphaTarget = 0
        look.current.dragging = -1
        retarget()
      }
      remember()
      kick()
      return
    }
    // A click on the ground lets go of the note picked.
    if (pr.node < 0) {
      if (now.current.sel) pick(null)
      return
    }
    const n = m.nodes[pr.node]
    // A thread opens on the left, where threads go, and the graph stays.
    if (n.kind === 'thread') return propsRef.current.onOpen('chat', n.id, false)
    // ⌘-click gives a note a tab of its own; ⇧-click, with a note picked,
    // asks for the shortest way to it; a click picks it.
    if (pr.meta || e.metaKey || e.ctrlKey) return openNote(n.id, true)
    const picked = now.current.sel
    if ((pr.shift || e.shiftKey) && picked && picked !== n.id) {
      setPathTo(n.id)
      return
    }
    pick(n.id)
  }

  // The wheel is the trackpad: two fingers move the graph, a pinch (which
  // arrives as a wheel with ctrl held) or ⌘ with the wheel zooms where the
  // pointer is. Not passive, or the window would scroll instead.
  useEffect(() => {
    const c = canvas.current
    if (!c) return
    const onWheel = (e: WheelEvent): void => {
      e.preventDefault()
      const r = c.getBoundingClientRect()
      const x = e.clientX - r.left
      const y = e.clientY - r.top
      const v = glide.current ?? view.current
      glide.current = null
      if (e.ctrlKey || e.metaKey) view.current = zoomAt(v, Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0085)), x, y)
      else view.current = { ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }
      follow.current = null
      memo.touched = true
      memo.view = view.current
      kick()
    }
    c.addEventListener('wheel', onWheel, { passive: false })
    return () => c.removeEventListener('wheel', onWheel)
  }, [kick])

  /** The whole graph in view — what a filter left standing, when one has stepped notes back. */
  const fitAll = useCallback(() => {
    const m = model.current
    const { w, h } = size.current
    if (!m || !w || !h) return
    const ghost = look.current.ghost
    const keep = ghost ? m.nodes.map((_, i) => i).filter((i) => !ghost[i]) : undefined
    glide.current = fit(m, w, h, 56, keep && keep.length ? keep : undefined)
    follow.current = null
    kick()
  }, [kick])

  /* ---------- for the driven check: where a node is on screen, and what is drawn ---------- */

  useEffect(() => {
    const c = canvas.current as (HTMLCanvasElement & { lanesGraph?: unknown }) | null
    if (!c) return
    const ids = (list: Iterable<number>): string[] => [...list].map((i) => model.current?.nodes[i]?.id ?? '').filter(Boolean)
    c.lanesGraph = {
      pointOf: (id: string): { x: number; y: number } | null => {
        const m = model.current
        const n = m?.nodes.find((x) => x.id === id)
        if (!n) return null
        const r = c.getBoundingClientRect()
        return { x: r.left + n.x * view.current.k + view.current.x, y: r.top + n.y * view.current.k + view.current.y }
      },
      // At rest: the layout still, and the view no longer gliding or following
      // it, nothing still easing — no frame asked for, which is the loop's own
      // word for nothing left to move. A view still on its way moves a note
      // from under a click.
      settled: (): boolean => Boolean(model.current && !moving(model.current) && !glide.current && !raf.current),
      /** The note picked — where the graph was opened from, or came back to. */
      focused: (): string | null => model.current?.nodes[look.current.selected]?.id ?? null,
      hovered: (): string | null => model.current?.nodes[look.current.hover]?.id ?? null,
      ids: (): string[] => model.current?.nodes.map((n) => n.id) ?? [],
      /** Where the view stands: zoom, and the graph's origin on the canvas. */
      view: (): View => ({ ...view.current }),
      keystones: (): string[] => ids(look.current.keystones),
      islands: (): string[][] => look.current.islands.map((isle) => ids(isle)),
      shelf: (): string[] => ids(model.current?.shelf ?? []),
      /** The notes a filter has stepped back. */
      ghosted: (): string[] => ids((model.current?.nodes ?? []).map((_, i) => i).filter((i) => look.current.ghost?.[i])),
      /** The notes named in the last frame, leaving out the names the pointer brings. */
      named: (): string[] => ids(named.current),
      path: (): string[] => ids(look.current.path),
      /** How many graphs this pane has been built from since it opened: a read that changed nothing is not one. */
      reads: (): number => reads.current.n
    }
  }, [])

  /* ---------- what the panel says ---------- */

  const v = p.view
  const groundWord = v.group === 'lanes' ? 'lane' : v.group === 'folders' ? 'folder' : v.group === 'clusters' ? 'cluster' : ''
  const panel = useMemo(() => {
    const m = model.current
    const g = p.graph
    if (!m || !g || !shape || modelGraph.current !== g) return null
    const nodeOf = nodeOfNote.current
    const title = (i: number): string => g.notes[i]?.title ?? ''
    const groupOf = (i: number): string | null => {
      const ni = nodeOf[i] ?? -1
      return ni >= 0 ? m.nodes[ni].group : null
    }
    const linked = g.notes.length - shape.loose.length
    const pairs = shape.adj.reduce((s, a) => s + a.length, 0) / 2
    const facts: PanelFact[] = [
      { label: t('Notes'), value: String(g.notes.length) },
      { label: t('Links'), value: String(pairs), hint: t('Pairs of notes a [[link]] joins, either way') },
      {
        label: t('Mainland'),
        value: shape.main >= 0 ? notesSaid(shape.parts[shape.main].length) : '—',
        hint: t('The biggest set of notes that links join')
      },
      { label: t('Islands'), value: String(shape.islands.length), hint: t('Sets of notes that link only to each other') },
      { label: t('Loose'), value: String(shape.loose.length), hint: t('Notes with no link in or out') },
      {
        label: t('Per note'),
        value: linked ? t('{n} links', { n: ((pairs * 2) / linked).toFixed(1) }) : '—',
        hint: t('How many links a linked note has, on average')
      }
    ]
    const keystones = shape.keystones.map((i) => ({
      i,
      title: title(i),
      path: g.notes[i].path,
      share: shape.between[i],
      holds: shape.holds[i]
    }))
    const islands = shape.islands.map((k) => {
      const part = shape.parts[k]
      const hub = part.reduce((a, b) => (shape.adj[b].length > shape.adj[a].length ? b : a))
      return { part: k, i: hub, title: title(hub), path: g.notes[hub].path, size: part.length }
    })
    const labelOf = new Map(m.groups.map((gr) => [gr.key, gr.label]))
    const sizes = new Map<string, number>()
    for (const n of m.nodes) if (n.kind === 'note') sizes.set(n.group ?? '', (sizes.get(n.group ?? '') ?? 0) + 1)
    const none = t(GROUND_WORDS[groundWord]?.none ?? '')
    const grounds =
      v.group === 'none'
        ? []
        : [
            ...m.groups.map((gr) => ({ key: gr.key, label: gr.label, size: sizes.get(gr.key) ?? 0 })),
            ...(sizes.get('') ? [{ key: '', label: none, size: sizes.get('')! }] : [])
          ]
    const cross =
      v.group === 'none'
        ? []
        : crossings(shape.adj, groupOf).map((c) => ({
            a: c.a ?? '',
            b: c.b ?? '',
            la: c.a === null ? none : (labelOf.get(c.a) ?? c.a.toUpperCase()),
            lb: c.b === null ? none : (labelOf.get(c.b) ?? c.b.toUpperCase()),
            links: c.links
          }))
    let selected: PanelSelected | null = null
    const si = sel ? noteAt.get(sel) : undefined
    if (si !== undefined) {
      const out = new Set(shape.out[si])
      const inn = new Set(shape.in[si])
      let two = 0
      for (const d of stepsFrom(shape.adj, si, 2).values()) if (d === 2) two += 1
      const own = groupOf(si)
      const reach = [...new Set(shape.adj[si].map(groupOf).filter((k) => k !== own))].map((k) =>
        k === null ? none : (labelOf.get(k) ?? k)
      )
      const isKey = shape.keystones.includes(si)
      const part = shape.partOf[si]
      const role =
        part < 0
          ? t('Loose — no links')
          : isKey
            ? shape.holds[si]
              ? t('Keystone — on {share} of the ways, holds {n}', { share: pct(shape.between[si]), n: shape.holds[si] })
              : t('Keystone — on {share} of the ways', { share: pct(shape.between[si]) })
            : part !== shape.main
              ? t('On an island of {n}', { n: shape.parts[part].length })
              : shape.holds[si]
                ? tn(shape.holds[si], 'Holds {n} note on', 'Holds {n} notes on')
                : t('On the mainland')
      const dir = (j: number): 'both' | 'out' | 'in' => (out.has(j) && inn.has(j) ? 'both' : out.has(j) ? 'out' : 'in')
      const order = { both: 0, out: 1, in: 2 }
      const facts: PanelFact[] = [
        { label: t('Links to'), value: String(out.size) },
        { label: t('Linked from'), value: String(inn.size) },
        { label: t('Both ways'), value: String([...out].filter((j) => inn.has(j)).length) },
        { label: t('Two steps'), value: notesSaid(two), hint: t('Notes two links away, and no nearer') },
        ...(groundWord
          ? [
              { label: t(GROUND_WORDS[groundWord]?.name ?? ''), value: own === null ? '—' : (labelOf.get(own) ?? own) },
              {
                label: t('Reaches'),
                value: reach.length ? reach.join(', ') : '—',
                hint: t(GROUND_WORDS[groundWord]?.reaches ?? '')
              }
            ]
          : []),
        { label: t('Role'), value: role, hint: role }
      ]
      selected = {
        i: si,
        title: title(si),
        path: g.notes[si].path,
        facts,
        links: shape.adj[si]
          .map((j) => ({ i: j, title: title(j), path: g.notes[j].path, dir: dir(j) }))
          .sort((a, b) => order[a.dir] - order[b.dir] || shape.adj[b.i].length - shape.adj[a.i].length || a.title.localeCompare(b.title)),
        shared: sharedNeighbours(shape.adj, si, 5).map((x) => ({ ...x, title: title(x.i), path: g.notes[x.i].path }))
      }
    }
    let path: { i: number; title: string; path: string }[] | null = null
    if (si !== undefined && pathTo && noteAt.has(pathTo)) {
      const way = pathBetween(shape.adj, si, noteAt.get(pathTo)!)
      path = way ? way.map((i) => ({ i, title: title(i), path: g.notes[i].path })) : []
    }
    return { facts, keystones, islands, grounds, crossings: cross, selected, path }
    // `built` stands for the model, which is a ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [built, shape, sel, pathTo, p.graph, noteAt, v.group, groundWord, lang()])

  /* ---------- the pane ---------- */

  const set = (patch: Partial<GraphView>): void => p.onView({ ...v, ...patch })
  const action = (label: string, title: string, run: () => void, mark: string, on = false): React.JSX.Element => (
    <div
      onClick={run}
      title={title}
      className="note-copy"
      data-graph-action={mark}
      data-on={on ? '1' : '0'}
      style={{
        cursor: 'pointer',
        flex: 'none',
        font: '400 11px var(--sans)',
        color: on ? 'var(--ink)' : undefined,
        textDecorationLine: on ? 'underline' : 'none',
        textDecorationColor: 'var(--rule)',
        textUnderlineOffset: 3
      }}
    >
      {label}
    </div>
  )
  // Cut another way, a ground stepped back means nothing: the filter is let go.
  const cutBy = (group: GraphView['group']): void => set({ group: v.group === group ? 'none' : group, hidden: [] })
  const describe = (): string => {
    if (!hover) return ''
    if (hover.kind === 'thread')
      return tn(
        hover.degree,
        'thread · {n} note it worked on · click to open on the left',
        'thread · {n} notes it worked on · click to open on the left'
      )
    const s = shape && modelGraph.current === p.graph ? shape : null
    const at = hover.note
    const role = !s
      ? ''
      : s.partOf[at] < 0
        ? ` · ${t('loose')}`
        : s.keystones.includes(at)
          ? ` · ${t('keystone, on {share} of the ways', { share: pct(s.between[at]) })}`
          : s.partOf[at] !== s.main
            ? ` · ${t('on an island of {n}', { n: s.parts[s.partOf[at]].length })}`
            : ''
    return `${hover.id} · ${linksSaid(hover.degree)}${role}`
  }
  const line = hover
    ? describe()
    : !p.graph
      ? t('reading the vault…')
      : !counts.notes
        ? t('no notes to draw yet')
        : sel
          ? t('⇧-click another note for the way to it · ↵ opens · esc lets go')
          : t('click a note for its links · double-click to open · ⌘-click for a tab of its own')

  return (
    <div
      data-graph="vault"
      data-graph-notes={counts.notes}
      data-graph-links={counts.links}
      data-graph-threads={counts.threads}
      data-graph-hover={hover?.id ?? ''}
      data-graph-group={v.group}
      data-graph-selected={sel ?? ''}
      style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', position: 'relative' }}
    >
      <div style={{ flex: 'none', padding: `0 ${p.padX}` }}>
        {p.header}
        <div
          style={{ display: 'flex', alignItems: 'center', gap: 10, paddingBottom: 12, font: '400 11px var(--sans)', color: 'var(--mute)' }}
        >
          <div
            data-graph-line="1"
            style={{
              minWidth: 0,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              color: hover ? 'var(--ink2)' : undefined
            }}
          >
            {line}
          </div>
          <div style={{ flex: 1 }} />
          {p.lanes.length
            ? action(
                t('lanes'),
                v.group === 'lanes' ? t('Grouped by lane — click to ungroup') : t('Stand each lane’s notes on its own ground'),
                () => cutBy('lanes'),
                'lanes',
                v.group === 'lanes'
              )
            : null}
          {action(
            t('folders'),
            v.group === 'folders' ? t('Grouped by folder — click to ungroup') : t('Group the notes by the top-level folder they are in'),
            () => cutBy('folders'),
            'folders',
            v.group === 'folders'
          )}
          {action(
            t('clusters'),
            v.group === 'clusters'
              ? t('Grouped by cluster — click to ungroup')
              : t('Group the notes that link more among themselves than to the rest'),
            () => cutBy('clusters'),
            'clusters',
            v.group === 'clusters'
          )}
          <div style={{ width: 1, height: 11, background: 'var(--div)', flex: 'none' }} />
          {action(t('fit'), t('Show the whole graph — or double-click the ground'), fitAll, 'fit')}
          {action(
            t('panel'),
            v.panel ? t('Put the panel away') : t('The panel: the vault’s shape, the note picked, the filters'),
            () => set({ panel: !v.panel }),
            'panel',
            v.panel
          )}
        </div>
      </div>
      <div style={{ flex: 1, minHeight: 0, display: 'flex', borderTop: '1px solid var(--div)' }}>
        <div ref={wrap} style={{ flex: 1, minWidth: 0, position: 'relative', overflow: 'hidden' }}>
          <canvas
            ref={canvas}
            data-graph-canvas="1"
            role="img"
            tabIndex={0}
            aria-label={t('Graph of the vault: {notes}, {links}', { notes: notesSaid(counts.notes), links: linksSaid(counts.links) })}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onPointerLeave={() => {
              if (!press.current) hoverNear(-1e6, -1e6)
            }}
            onKeyDown={(e) => {
              // esc lets go of the way, then of the note; ↵ opens the note
              // picked, here or — with ⌘ — in a tab of its own.
              if (e.key === 'Escape' && (pathTo || sel)) {
                e.preventDefault()
                e.stopPropagation()
                if (pathTo) setPathTo(null)
                else pick(null)
              } else if (e.key === 'Enter' && sel) {
                e.preventDefault()
                e.stopPropagation()
                openNote(sel, e.metaKey || e.ctrlKey)
              }
            }}
            onContextMenu={(e) => {
              const m = model.current
              if (!m) return
              const at = local(e)
              const i = pickAt(at.x, at.y)
              if (i < 0) return
              const n = m.nodes[i]
              propsRef.current.onMenu(e, n.kind === 'thread' ? 'chat' : 'note', n.id, n.title)
            }}
            onDoubleClick={(e) => {
              const m = model.current
              if (!m) return
              const at = local(e)
              const i = pickAt(at.x, at.y)
              // A double-click on a note opens it, as a link does: the graph's
              // tab becomes the note, and ⌘[ comes back. On the ground, it fits.
              if (i < 0) fitAll()
              else if (m.nodes[i].kind === 'note') openNote(m.nodes[i].id, e.metaKey || e.ctrlKey)
            }}
            style={{
              position: 'absolute',
              inset: 0,
              display: 'block',
              outline: 'none',
              cursor: grabbing ? 'grabbing' : hover ? 'pointer' : 'default',
              touchAction: 'none'
            }}
          />
        </div>
        {/* The panel's room is kept from the first frame, before the vault has
            been read: a canvas that changed width under a view kept from the
            last visit would move the picture off where it was left. */}
        {v.panel && !panel ? <div style={{ width: 252, flex: 'none', borderLeft: '1px solid var(--div)' }} /> : null}
        {v.panel && panel ? (
          // A click in the panel hands the keys back to the graph, so esc and ↵
          // still answer after a row or a filter was clicked.
          <div style={{ display: 'flex', flex: 'none' }} onMouseUp={() => canvas.current?.focus({ preventScroll: true })}>
            <GraphPanel
              facts={panel.facts}
              keystones={panel.keystones}
              islands={panel.islands}
              crossings={panel.crossings}
              grounds={panel.grounds}
              groundWord={groundWord}
              view={v}
              selected={panel.selected}
              path={panel.path}
              depth={depth}
              onPick={(i) => pick(p.graph?.notes[i]?.path ?? null, true)}
              onHover={(i) => hoverTo(i >= 0 ? (nodeOfNote.current[i] ?? -1) : -1)}
              onOpen={(i, newTab) => {
                const n = p.graph?.notes[i]
                if (n) openNote(n.path, newTab)
              }}
              onView={set}
              onDepth={setDepth}
              onCrossing={(c) => {
                crossingAt.current = c
                retarget()
              }}
              onClear={() => pick(null)}
              onClearPath={() => setPathTo(null)}
              onIsland={(part) => {
                const m = model.current
                const { w, h } = size.current
                const list = shape?.parts[part] ?? []
                const keep = list.map((k) => nodeOfNote.current[k] ?? -1).filter((i) => i >= 0)
                if (!m || !keep.length || !w || !h) return
                const hub = list.reduce((a, b) => ((shape?.adj[b].length ?? 0) > (shape?.adj[a].length ?? 0) ? b : a))
                pick(p.graph?.notes[hub]?.path ?? null)
                const fv = fit(m, w, h, 90, keep)
                const k = Math.min(fv.k, 1.8)
                glide.current = zoomAt(fv, k / fv.k, w / 2, h / 2)
                follow.current = null
                kick()
              }}
            />
          </div>
        ) : null}
      </div>
    </div>
  )
}
