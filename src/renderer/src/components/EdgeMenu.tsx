import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  clashOf,
  comboOf,
  keyAllowed,
  kindOf,
  MAX_PINS,
  modsOf,
  movedPin,
  partsOf,
  spokenOf,
  steppedPin,
  typesCharacter,
  withKey,
  type Clash,
  type EdgeKind,
  type EdgeMenuPrefs,
  type EdgePin,
  type KeyLike,
  type KnownKey
} from '@shared/edge'
import { t, tn } from '@shared/i18n'
import '../styles/edge.css'

/**
 * THE QUICK MENU AT THE RIGHT EDGE.
 *
 * Touch the window's right edge and a column of tiles slides in where you
 * touched it: the shortcuts you keep, then Plugins, Pages and Notes — each a
 * list beside the column, with a search, a pin and a key per row — then Add
 * and *Shortcuts and keys*, the panel where shortcuts are put in order, given
 * keys and taken off. ⌥8 (the menu's own key, yours to change) brings it out
 * by keyboard: ↑ ↓ and ↵, ← into a list, 1–9 the first nine shortcuts, esc
 * puts it back. It closes a moment after the pointer leaves.
 *
 * The edge is a strip six pixels wide over the desk's own margin, so it is
 * there over a page as over anything else and never covers a page's own
 * edge. A shortcut's key opens it from anywhere in the window (the menu bar's
 * Shortcuts menu carries it, main/edgeKeys.ts), and with its globe on from
 * anywhere on the Mac. What a shortcut is and opens is the app's business
 * (App.tsx `edgeItems`, `openEdge`); this is the menu.
 *
 * The rules a shortcut and its key follow are shared/edge.ts.
 */

/** Something a shortcut can be: one row of a list, one tile on the edge. */
export interface EdgeItem {
  /** Its address (shared/edge.ts `EdgePin.id`). */
  id: string
  kind: EdgeKind
  /** Which list it is in. */
  group: 'plugin' | 'page' | 'note' | 'action'
  title: string
  /** Where it lives, or what it does. */
  sub: string
  /** A page's or note's letters on its tile. */
  mono?: string
  /** A page's tile colour, 0–7. */
  ink?: number
  /** Lanes' own key for it — ⌥7, ⌥⌘1 — shown where it has none of its own. */
  lanesKey?: string
}

interface Props {
  prefs: EdgeMenuPrefs
  onPrefs: (next: EdgeMenuPrefs) => void
  /** Everything that can be a shortcut, each list in its order. */
  items: EdgeItem[]
  /** The column before it is first changed (shared/edge.ts `defaultPins`). */
  defaults: EdgePin[]
  /** The address of what the right pane shows in front, for its dot. */
  showing: string | null
  /** The plugins' section keys, as keys Lanes already has. */
  extraKeys: KnownKey[]
  /** Something drawn over the window — Settings, the palette, the Pages bar — while which the menu stays in. */
  blocked: boolean
  /** The bars folded away (⌥0): the panel starts higher. */
  slim: boolean
  /** Bumped to open *Shortcuts and keys* from elsewhere (Settings). */
  editAsk: number
  /** Open it. A word back is said for a moment at the window's foot. */
  onOpen: (item: EdgeItem) => string | void
}

type Where = 'fly' | 'edit'
type Group = 'plugin' | 'page' | 'note'
type ClashNow = Clash & { id: string; where: Where; combo: string }
/** What the keyboard is on in the column: a shortcut, a list, or a tool. */
type Nav = { t: 'pin'; id: string } | { t: 'group'; id: Group } | { t: 'tool'; id: 'add' | 'edit' }

const GROUPS: Group[] = ['plugin', 'page', 'note']
const LIST_CAP = 60

const IC = {
  plugin: 'M4 4h7v7H4z M13 13h7v7h-7z M4 13h7v7H4z M16.5 3.6l3.9 3.9l-3.9 3.9l-3.9-3.9z',
  page: 'M5 7.5a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1V20H6a1 1 0 0 1-1-1z M8 3.5h10a1 1 0 0 1 1 1V17',
  note: 'M6 3h8.5L19 7.5V21H6z M14 3v5h5 M9 12.5h7 M9 16.5h5',
  add: 'M12 5v14 M5 12h14',
  edit: 'M4 7h9 M17 7h3 M4 17h3 M11 17h9 M15 5v4 M9 15v4',
  thread: 'M4 5h16v11H9l-5 4z M12 8v5 M9.5 10.5h5',
  newnote: 'M6 3h8.5L19 7.5V21H6z M12.5 10v6 M9.5 13h6',
  search: 'M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14Z M20 20l-4-4',
  open: 'M5 7.5a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1V20H6a1 1 0 0 1-1-1z M9 13.5h4 M11 11.5v4',
  pages: 'M4 5h10v14H4z M17 5h3 M17 9h3 M17 13h3 M17 17h3',
  graph: 'M6 7a2 2 0 1 0 0-.01 M18 6a2 2 0 1 0 0-.01 M12 18a2 2 0 1 0 0-.01 M7.6 8.2l3.2 7.8 M16.6 7.6l-3.4 8.6 M8 7h8',
  home: 'M4 11l8-7l8 7 M6.5 9v11h11V9',
  read: 'M4 9h4l5-4v14l-5-4H4z M16.5 9a4 4 0 0 1 0 6 M19 6.5a7.5 7.5 0 0 1 0 11',
  ritual: 'M3 12h4l2-5l4 10l2-5h6',
  pin: 'M9 4h6l-1 6l3 3H7l3-3z M12 13v7',
  globe: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18Z M3 12h18 M12 3c3 3.2 3 14.8 0 18 M12 3c-3 3.2-3 14.8 0 18',
  x: 'M7 7l10 10 M17 7L7 17',
  grip: 'M9 6h.01 M15 6h.01 M9 12h.01 M15 12h.01 M9 18h.01 M15 18h.01',
  menu: 'M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3 M15 4v16 M5 12h6 M8 9l3 3l-3 3',
  prompt: 'M4 6.5a2.5 2.5 0 0 1 2.5-2.5h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H11l-4.5 4v-4A2.5 2.5 0 0 1 4 13.5z M8 10h1.5 M11.5 10h4.5'
} as const

const ACTION_ICON: Record<string, keyof typeof IC> = {
  thread: 'thread',
  note: 'newnote',
  search: 'search',
  'open-page': 'open',
  pages: 'pages',
  graph: 'graph',
  home: 'home',
  read: 'read'
}

function Glyph({ d, w = 1.6 }: { d: string; w?: number }): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  )
}

function Keys({ combo, faint }: { combo: string | null | undefined; faint?: boolean }): React.JSX.Element | null {
  const parts = partsOf(combo)
  if (!parts.length) return null
  return (
    <span className={`em-kc${faint ? ' faint' : ''}`}>
      {parts.map((p, i) => (
        <kbd key={i}>{p === 'Space' ? t('Space') : p}</kbd>
      ))}
    </span>
  )
}

/** A shortcut's tile: a page's letters on its colour, a note's on paper, an icon for the rest. */
function Tile({ item, mini }: { item: EdgeItem; mini?: boolean }): React.JSX.Element {
  const cls = `em-tile${mini ? ' em-mini' : ''} em-t-${item.kind}${item.kind === 'page' ? ` em-ink${item.ink ?? 0}` : ''}`
  const icon =
    item.kind === 'plugin' ? IC.plugin : item.kind === 'ritual' ? IC.ritual : item.kind === 'action' ? IC[ACTION_ICON[item.id.slice(7)] ?? 'thread'] : null
  return <span className={cls}>{icon ? <Glyph d={icon} /> : (item.mono ?? '·')}</span>
}

const isTyping = (el: Element | null): boolean =>
  el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || Boolean((el as HTMLElement | null)?.isContentEditable)

const kindWord = (k: EdgeKind): string =>
  k === 'plugin' ? t('Plugin') : k === 'ritual' ? t('Ritual') : k === 'page' ? t('Page') : k === 'note' ? t('Note') : t('Action')
const groupWord = (g: Group): string => (g === 'plugin' ? t('Plugins') : g === 'page' ? t('Pages') : t('Notes'))
const findWord = (g: Group): string => (g === 'plugin' ? t('Find a plugin') : g === 'page' ? t('Find a page') : t('Find a note'))

export default function EdgeMenu(p: Props): React.JSX.Element {
  const { prefs } = p
  const byId = useMemo(() => new Map(p.items.map((it) => [it.id, it])), [p.items])
  /** Every shortcut kept, also those whose page or plugin is not there now: they come back with it. */
  const pins = prefs.pins ?? p.defaults
  /** The ones drawn: what they open is there. */
  const shown = useMemo(() => pins.filter((x) => byId.has(x.id)), [pins, byId])

  const [phase, setPhase] = useState<'closed' | 'open'>('closed')
  const [entry, setEntry] = useState(0)
  const [go, setGo] = useState(false)
  const [kbd, setKbd] = useState(false)
  const [fi, setFi] = useState(-1)
  const [sticky, setSticky] = useState(false)
  const [hover, setHover] = useState<string | null>(null)
  const [fly, setFly] = useState<Group | null>(null)
  const [lastFly, setLastFly] = useState<Group>('page')
  const [flyTop, setFlyTop] = useState(120)
  const [flyQ, setFlyQ] = useState('')
  const [ffi, setFfi] = useState(0)
  const [flyFocus, setFlyFocus] = useState(false)
  const [edit, setEdit] = useState(false)
  const [adding, setAdding] = useState(false)
  const [addQ, setAddQ] = useState('')
  const [afi, setAfi] = useState(0)
  const [rec, setRec] = useState<{ id: string; where: Where } | null>(null)
  const [recMods, setRecMods] = useState('')
  const [recHint, setRecHint] = useState('')
  const [nope, setNope] = useState(false)
  const [clash, setClash] = useState<ClashNow | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const [fresh, setFresh] = useState<string | null>(null)
  const [near, setNear] = useState(false)
  const [lipY, setLipY] = useState(300)
  const [keyHint, setKeyHint] = useState(false)
  const [toast, setToast] = useState<{ text: string; key: string | null } | null>(null)
  const [toastOn, setToastOn] = useState(false)
  const [refused, setRefused] = useState<string[]>([])
  const [drag, setDrag] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const [label, setLabel] = useState<{ x: number; y: number } | null>(null)

  const colRef = useRef<HTMLElement | null>(null)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const timers = useRef<Record<string, number>>({})
  const later = (name: string, ms: number, fn: () => void): void => {
    window.clearTimeout(timers.current[name])
    timers.current[name] = window.setTimeout(fn, ms)
  }
  const cancel = (name: string): void => window.clearTimeout(timers.current[name])
  useEffect(() => {
    const all = timers.current
    return () => Object.values(all).forEach((n) => window.clearTimeout(n))
  }, [])

  /* ---------- changing the shortcuts ---------- */

  /*
   * What the prefs are now, also between a change and the render it brings:
   * two changes made before the window draws again (a check's clicks, a key
   * and a click) each build on the one before, never on the same old prefs.
   */
  const latest = useRef({ prefs, pins })
  latest.current = { prefs, pins }
  const commit = useCallback(
    (next: EdgeMenuPrefs) => {
      latest.current = { prefs: next, pins: next.pins ?? p.defaults }
      p.onPrefs(next)
    },
    [p]
  )
  const setPins = useCallback(
    (next: EdgePin[] | ((was: EdgePin[]) => EdgePin[])) => {
      const list = typeof next === 'function' ? next(latest.current.pins) : next
      commit({ ...latest.current.prefs, pins: list.slice(0, MAX_PINS) })
    },
    [commit]
  )
  const setPrefs = useCallback((patch: Partial<EdgeMenuPrefs>) => commit({ ...latest.current.prefs, ...patch }), [commit])

  /** `id`'s key set, or taken off: from whichever shortcut (or the menu) had it before. */
  const applyKey = useCallback(
    (id: string, combo: string | null) => {
      const { prefs: pr, pins: ps } = latest.current
      // A key given is taken from whichever of the menu, the quick prompt and the shortcuts had it.
      const promptKey = combo && pr.promptKey === combo ? '' : pr.promptKey
      const menuKey = combo && pr.menuKey === combo ? '' : pr.menuKey
      if (id === '_menu' || id === '_prompt') {
        const next = combo ? withKey(ps, id, combo) : ps
        const pinsNow = combo && next.some((x, i) => x !== ps[i]) ? next : pr.pins
        if (id === '_menu') commit({ ...pr, promptKey, menuKey: combo ?? '', menuAnywhere: combo && !typesCharacter(combo) ? pr.menuAnywhere : false, pins: pinsNow })
        else commit({ ...pr, menuKey, promptKey: combo ?? '', pins: pinsNow })
        return
      }
      let next = ps.some((x) => x.id === id) ? withKey(ps, id, combo) : [...ps, ...(combo ? [{ id, key: combo }] : [])]
      // A key that types a character cannot work anywhere on the Mac.
      if (combo && typesCharacter(combo)) next = next.map((x) => (x.id === id ? { id: x.id, key: combo } : x))
      commit({ ...pr, pins: next.slice(0, MAX_PINS), menuKey, promptKey })
    },
    [commit]
  )

  const keyOf = (id: string): string | undefined =>
    id === '_menu' ? prefs.menuKey || undefined : id === '_prompt' ? prefs.promptKey || undefined : pins.find((x) => x.id === id)?.key
  const anywhereOf = (id: string): boolean => (id === '_menu' ? prefs.menuAnywhere : id === '_prompt' ? true : Boolean(pins.find((x) => x.id === id)?.anywhere))
  const titleOf = (id: string): string => (id === '_menu' ? t('this menu') : id === '_prompt' ? t('the quick prompt') : (byId.get(id)?.title ?? id))

  /* ---------- main: the Shortcuts menu, and the keys anywhere ---------- */

  const forMain = useMemo(
    () =>
      JSON.stringify([
        { id: '_menu', title: t('Quick Menu'), key: prefs.menuKey, anywhere: prefs.menuAnywhere },
        { id: '_prompt', title: t('Quick Prompt'), key: prefs.promptKey ?? '', anywhere: true },
        ...shown.map((x) => ({ id: x.id, title: byId.get(x.id)?.title ?? x.id, key: x.key ?? '', anywhere: Boolean(x.anywhere) }))
      ]),
    [shown, byId, prefs.menuKey, prefs.menuAnywhere, prefs.promptKey]
  )
  useEffect(() => {
    const n = window.setTimeout(() => {
      void window.lanes.edgeKeys(JSON.parse(forMain)).then((r) => setRefused(r?.refused ?? []))
    }, 150)
    return () => window.clearTimeout(n)
  }, [forMain])

  /* ---------- open and close ---------- */

  /** The caret out of the menu as it goes in, so the window's keys are the window's again. */
  const letGo = (): void => {
    const el = document.activeElement as HTMLElement | null
    if (el && rootRef.current?.contains(el)) el.blur()
  }
  const closeMenu = useCallback(() => {
    letGo()
    cancel('close')
    cancel('fg')
    setPhase('closed')
    setFly(null)
    setHover(null)
    setLabel(null)
    setKbd(false)
    setFi(-1)
    setFlyQ('')
    setFfi(0)
    setSticky(false)
    setRec((r) => (r?.where === 'fly' ? null : r))
    setClash((c) => (c?.where === 'fly' ? null : c))
  }, [])

  const openMenu = useCallback(
    (y: number | null, byKey: boolean) => {
      let idx = 0
      if (colRef.current && y !== null) {
        let best = Infinity
        colRef.current.querySelectorAll('[data-ti]').forEach((el, i) => {
          const r = el.getBoundingClientRect()
          const d = Math.abs(r.top + r.height / 2 - y)
          if (d < best) {
            best = d
            idx = i
          }
        })
      }
      cancel('close')
      setPhase('open')
      setGo(y !== null)
      setEntry(idx)
      setKbd(byKey)
      setFi(byKey ? 0 : -1)
      setSticky(byKey)
      setHover(null)
      later('settle', 560, () => setGo(false))
      if (byKey) window.setTimeout(() => colRef.current?.focus({ preventScroll: true }), 30)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  )

  const S = { phase, sticky, edit, rec, clash, flyFocus }
  const sRef = useRef(S)
  sRef.current = S
  const scheduleClose = useCallback(() => {
    const s = sRef.current
    if (s.phase !== 'open' || s.sticky || s.edit || (s.rec && s.rec.where === 'fly') || (s.clash && s.clash.where === 'fly') || s.flyFocus) return
    later('close', 360, closeMenu)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closeMenu])
  const cancelClose = useCallback(() => {
    cancel('close')
    if (sRef.current.sticky && !kbd) setSticky(false)
  }, [kbd])

  // Something drawn over the window: the menu goes in.
  useEffect(() => {
    if (p.blocked && phase === 'open') closeMenu()
  }, [p.blocked, phase, closeMenu])

  /* ---------- the edge ---------- */

  const hotEnter = (e: React.MouseEvent): void => {
    const y = e.clientY
    setNear(true)
    setLipY(y)
    if (p.blocked || edit) return
    if (phase === 'open') {
      cancelClose()
      return
    }
    if (prefs.open === 'key') {
      setKeyHint(true)
      later('keyhint', 1800, () => setKeyHint(false))
      return
    }
    later('dwell', prefs.open === 'pause' ? 280 : 60, () => openMenu(y, false))
  }
  // Left the edge without going into the column: it goes back in a moment.
  const hotLeave = (): void => {
    cancel('dwell')
    scheduleClose()
  }
  // The handle follows the pointer near the edge — over the window's own
  // surfaces; over a page the window cannot see the pointer, and the edge is
  // still there to touch.
  useEffect(() => {
    const move = (e: MouseEvent): void => {
      const close = window.innerWidth - e.clientX < 42 && !p.blocked
      if (close) {
        setNear(true)
        setLipY((was) => (Math.abs(was - e.clientY) >= 2 ? e.clientY : was))
      } else setNear((was) => (was ? false : was))
    }
    const out = (e: MouseEvent): void => {
      if (!e.relatedTarget) setNear(false)
    }
    window.addEventListener('mousemove', move, { passive: true })
    document.addEventListener('mouseout', out)
    return () => {
      window.removeEventListener('mousemove', move)
      document.removeEventListener('mouseout', out)
    }
  }, [p.blocked])

  // A press anywhere but on the menu puts it back.
  useEffect(() => {
    if (phase !== 'open') return
    const down = (e: MouseEvent): void => {
      if (!(e.target as Element | null)?.closest?.('[data-edge]')) closeMenu()
    }
    document.addEventListener('mousedown', down, true)
    return () => document.removeEventListener('mousedown', down, true)
  }, [phase, closeMenu])

  /* ---------- tiles and lists ---------- */

  const nav: Nav[] = useMemo(
    () => [
      ...shown.map((x) => ({ t: 'pin' as const, id: x.id })),
      ...GROUPS.map((g) => ({ t: 'group' as const, id: g })),
      { t: 'tool' as const, id: 'add' as const },
      { t: 'tool' as const, id: 'edit' as const }
    ],
    [shown]
  )
  const tileEl = (i: number): Element | null => colRef.current?.querySelectorAll('[data-ti]')[i] ?? null

  const groupCount = useMemo(() => {
    const n: Record<Group, number> = { plugin: 0, page: 0, note: 0 }
    for (const it of p.items) if (it.group !== 'action') n[it.group]++
    return n
  }, [p.items])

  const flyTopFor = (g: Group, el: Element | null): number => {
    const h = window.innerHeight
    const est = Math.min(560, h - 80, 136 + 46 * Math.min(groupCount[g], 9))
    const want = el ? el.getBoundingClientRect().top - 54 : 120
    return Math.round(Math.max(12, Math.min(want, h - est - 14)))
  }
  const openFly = (g: Group, el: Element | null): void => {
    setFly(g)
    setLastFly(g)
    setFlyTop(flyTopFor(g, el))
    setFlyQ('')
    setFfi(0)
    setLabel(null)
  }

  const showLabel = (el: Element): void => {
    if (prefs.names === 'always') return
    const r = el.getBoundingClientRect()
    setLabel({ x: window.innerWidth - r.left + 12, y: r.top + r.height / 2 })
  }
  const tileEnter = (key: string, e: React.MouseEvent): void => {
    cancel('fg')
    setHover(key)
    setKbd(false)
    showLabel(e.currentTarget)
    if (fly && !key.startsWith('g:')) later('fg', 160, () => setFly(null))
  }
  const tileLeave = (key: string): void => {
    cancel('fg')
    setHover((h) => (h === key ? null : h))
    setLabel(null)
  }
  const groupEnter = (g: Group, e: React.MouseEvent): void => {
    tileEnter(`g:${g}`, e)
    const el = e.currentTarget
    if (fly !== g) later('fg', 150, () => openFly(g, el))
  }
  const groupClick = (g: Group, e: React.MouseEvent): void => {
    cancel('fg')
    if (fly === g) setFly(null)
    else openFly(g, e.currentTarget)
  }

  const flash = (text: string, key: string | null = null): void => {
    setToast({ text, key })
    setToastOn(true)
    later('toast', 2200, () => setToastOn(false))
  }

  const lastOpen = useRef({ id: '', at: 0 })
  const open = useCallback(
    (id: string, byKey: string | null = null) => {
      const it = byId.get(id)
      if (!it) return
      // A key answered by both the menu bar and the window opens it once.
      const now = Date.now()
      if (byKey && lastOpen.current.id === id && now - lastOpen.current.at < 300) return
      lastOpen.current = { id, at: now }
      const said = p.onOpen(it)
      if (said) flash(said, byKey)
      if (!sRef.current.edit) closeMenu()
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [byId, p.onOpen, closeMenu]
  )

  const togglePin = (id: string): void => {
    if (latest.current.pins.some((x) => x.id === id)) {
      setPins((ps) => ps.filter((x) => x.id !== id))
      return
    }
    setPins((ps) => [...ps, { id }])
    setFresh(id)
    later('fresh', 700, () => setFresh(null))
  }

  const flyItems = useMemo(() => {
    const g = fly ?? lastFly
    const q = flyQ.trim().toLowerCase()
    const all = p.items.filter((it) => it.group === g)
    if (!q) return all.slice(0, LIST_CAP)
    return all.filter((it) => it.title.toLowerCase().includes(q) || it.sub.toLowerCase().includes(q)).slice(0, LIST_CAP)
  }, [p.items, fly, lastFly, flyQ])

  const addItems = useMemo(() => {
    const q = addQ.trim().toLowerCase()
    const have = new Set(pins.map((x) => x.id))
    const left = p.items.filter((it) => !have.has(it.id) && (!q || it.title.toLowerCase().includes(q) || it.sub.toLowerCase().includes(q)))
    // A few of each kind, in the lists' own order: the search narrows it.
    const out: EdgeItem[] = []
    for (const g of ['plugin', 'page', 'note', 'action'] as const) out.push(...left.filter((it) => it.group === g).slice(0, q ? 12 : 5))
    return out
  }, [p.items, pins, addQ])

  /* ---------- the panel ---------- */

  const openEdit = useCallback(
    (add: boolean) => {
      cancel('close')
      setEdit(true)
      setPhase('closed')
      setFly(null)
      setHover(null)
      setLabel(null)
      setKbd(false)
      setAdding(add)
      setAddQ('')
      setAfi(0)
      if (add) window.setTimeout(() => rootRef.current?.querySelector<HTMLInputElement>('[data-edge-add]')?.focus({ preventScroll: true }), 80)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  )
  const closeEdit = useCallback(() => {
    letGo()
    setEdit(false)
    setAdding(false)
    setRec(null)
    setClash(null)
    setFresh(null)
  }, [])
  useEffect(() => {
    if (p.editAsk) openEdit(false)
  }, [p.editAsk, openEdit])

  const addPin = (id: string): void => {
    setPins((ps) => [...ps, { id }])
    setAdding(false)
    setAddQ('')
    setFresh(id)
    startRec(id, 'edit', t('Added. Now press its keys, or esc to leave it without one.'))
  }

  /* ---------- recording a key ---------- */

  const HOLD = (): string => t('Hold ⌘, ⌥ or ⌃ and press a key. esc stops, ⌫ clears.')
  const focusRec = (id: string, where: Where): void => {
    window.setTimeout(() => {
      const box = rootRef.current?.querySelector(where === 'fly' ? '.em-fly' : '.em-ed')
      const el = [...(box?.querySelectorAll<HTMLElement>('[data-rec]') ?? [])].find((x) => x.getAttribute('data-rec') === id)
      el?.focus({ preventScroll: true })
    }, 40)
  }
  const startRec = (id: string, where: Where, hint?: string): void => {
    setRec({ id, where })
    setRecMods('')
    setClash(null)
    setRecHint(hint ?? HOLD())
    focusRec(id, where)
  }
  // While a key is recorded, main hands every key here instead of to the menu.
  useEffect(() => {
    void window.lanes.edgeRecording(Boolean(rec))
  }, [rec])
  useEffect(() => () => void window.lanes.edgeRecording(false), [])

  const stopRec = (): void => {
    setRec(null)
    setRecMods('')
    setFresh(null)
  }
  const flashSaved = (id: string): void => {
    setSaved(id)
    later('saved', 1300, () => setSaved(null))
  }
  const sayNope = (msg: string): void => {
    setNope(true)
    setRecHint(msg)
    setRecMods('')
    later('nope', 360, () => setNope(false))
  }
  const recRef = useRef(rec)
  recRef.current = rec
  const recordKey = (e: KeyLike & { key: string }): void => {
    const r = recRef.current
    if (!r) return
    const plain = !e.metaKey && !e.altKey && !e.ctrlKey
    if (e.key === 'Escape') {
      stopRec()
      setClash(null)
      return
    }
    if ((e.key === 'Backspace' || e.key === 'Delete') && plain) {
      applyKey(r.id, null)
      stopRec()
      setClash(null)
      return
    }
    const combo = comboOf(e)
    if (!combo) {
      setRecMods(modsOf(e))
      return
    }
    // A clash said, the recorder still listens: another key typed is another try.
    setClash(null)
    if (!keyAllowed(combo)) {
      sayNope(t('A key needs ⌘, ⌥ or ⌃ with it, or use F1 to F19.'))
      return
    }
    // The quick prompt's key works in every app, where ⌥ and a key is a character being typed.
    if (r.id === '_prompt' && typesCharacter(combo)) {
      sayNope(t('⌥ with a key types a character in other apps: hold ⌘ or ⌃ with it.'))
      return
    }
    if (combo === keyOf(r.id)) {
      stopRec()
      flashSaved(r.id)
      return
    }
    const c = clashOf(latest.current.prefs, latest.current.pins, r.id, combo, anywhereOf(r.id), p.extraKeys)
    if (c) {
      setRecMods('')
      setClash({ ...c, id: r.id, where: r.where, combo })
      return
    }
    applyKey(r.id, combo)
    stopRec()
    flashSaved(r.id)
  }
  const recordRef = useRef(recordKey)
  recordRef.current = recordKey
  useEffect(() => window.lanes.onEdgeRecKey((k) => recordRef.current(k)), [])

  const clashTake = (): void => {
    if (!clash) return
    applyKey(clash.id, clash.combo)
    stopRec()
    setClash(null)
    flashSaved(clash.id)
  }
  const clashLocal = (): void => {
    if (!clash) return
    if (clash.id === '_menu') setPrefs({ menuKey: clash.combo, menuAnywhere: false })
    else setPins((ps) => withKey(ps, clash.id, clash.combo).map((x) => (x.id === clash.id ? { id: x.id, key: clash.combo } : x)))
    stopRec()
    setClash(null)
    flashSaved(clash.id)
  }
  const clashRetry = (): void => {
    if (!clash) return
    const { id, where } = clash
    setClash(null)
    startRec(id, where, t('Try another. esc stops.'))
  }

  const toggleAnywhere = (id: string): void => {
    const key = keyOf(id)
    const on = anywhereOf(id)
    if (on) {
      if (id === '_menu') setPrefs({ menuAnywhere: false })
      else setPins((ps) => ps.map((x) => (x.id === id ? { id: x.id, key: x.key } : x)))
      return
    }
    if (!key || typesCharacter(key)) return
    const c = clashOf(prefs, pins, id, key, true, p.extraKeys)
    if (c?.kind === 'mac') {
      setClash({ ...c, id, where: 'edit', combo: key })
      return
    }
    if (id === '_menu') setPrefs({ menuAnywhere: true })
    else setPins((ps) => ps.map((x) => (x.id === id ? { ...x, anywhere: true } : x)))
  }

  /* ---------- keys ---------- */

  const live = useRef({ open, openMenu, closeMenu, openEdit, closeEdit, openFly, nav, shown, fi, phase, edit, fly, adding, clash, blocked: p.blocked, prefs })
  live.current = { open, openMenu, closeMenu, openEdit, closeEdit, openFly, nav, shown, fi, phase, edit, fly, adding, clash, blocked: p.blocked, prefs }

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const L = live.current
      const stop = (): void => {
        e.preventDefault()
        e.stopImmediatePropagation()
      }
      // A key being recorded is the recorder's, whatever it is.
      if (recRef.current) {
        stop()
        recordRef.current(e)
        return
      }
      if (e.key === 'Escape') {
        if (L.clash) setClash(null)
        else if (L.adding) {
          setAdding(false)
          setAddQ('')
        } else if (L.edit) L.closeEdit()
        else if (L.fly) {
          setFly(null)
          setFlyFocus(false)
          colRef.current?.focus({ preventScroll: true })
        } else if (L.phase === 'open') L.closeMenu()
        else return
        stop()
        return
      }
      if (L.blocked) return
      const el = document.activeElement
      const typing = isTyping(el)
      const inMenu = Boolean(el?.closest?.('[data-edge]'))
      const combo = comboOf(e)
      // ⌥ and a key types a character: with the caret in a field, it is the
      // field's — and nobody else's, Lanes' own key it may have been included.
      const mine = (c: string): boolean => !(typing && typesCharacter(c))
      if (combo && typing && typesCharacter(combo) && (combo === L.prefs.menuKey || L.shown.some((x) => x.key === combo))) {
        e.stopImmediatePropagation()
        return
      }
      if (combo && combo === L.prefs.menuKey && mine(combo)) {
        stop()
        if (L.phase === 'open') L.closeMenu()
        else if (!L.edit) L.openMenu(null, true)
        return
      }
      if (L.phase === 'open' && !L.edit && !(typing && inMenu)) {
        const plain = !e.metaKey && !e.altKey && !e.ctrlKey
        const n = L.nav.length
        if (plain && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
          stop()
          const d = e.key === 'ArrowDown' ? 1 : -1
          const i = L.fi < 0 ? (d > 0 ? 0 : n - 1) : (L.fi + d + n) % n
          setFi(i)
          setKbd(true)
          setHover(null)
          setLabel(null)
          setFly(null)
          setSticky(true)
          const tile = tileEl(i)
          tile?.scrollIntoView({ block: 'nearest' })
          return
        }
        const at = L.fi >= 0 ? L.nav[L.fi] : null
        if (plain && (e.key === 'Enter' || e.key === ' ') && at) {
          stop()
          if (at.t === 'pin') L.open(at.id)
          else if (at.t === 'group') {
            L.openFly(at.id, tileEl(L.fi))
            setSticky(true)
            window.setTimeout(() => rootRef.current?.querySelector<HTMLInputElement>('.em-fly input')?.focus({ preventScroll: true }), 60)
          } else L.openEdit(at.id === 'add')
          return
        }
        if (plain && e.key === 'ArrowLeft' && at?.t === 'group') {
          stop()
          L.openFly(at.id, tileEl(L.fi))
          setSticky(true)
          window.setTimeout(() => rootRef.current?.querySelector<HTMLInputElement>('.em-fly input')?.focus({ preventScroll: true }), 60)
          return
        }
        if (plain && /^[1-9]$/.test(e.key) && !typing) {
          const pin = L.shown[Number(e.key) - 1]
          if (pin) {
            stop()
            L.open(pin.id)
          }
          return
        }
      }
      // A shortcut's own key. The menu bar has it first where it can (a key
      // with ⌘ or ⌃, or an F-key); this is the window's: a key with ⌥ alone,
      // and every key in a driven check, whose keys never reach the menu.
      if (combo && keyAllowed(combo) && mine(combo)) {
        const pin = L.shown.find((x) => x.key === combo)
        if (pin) {
          stop()
          L.open(pin.id, combo)
        }
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  // The Shortcuts menu, and a key anywhere on the Mac.
  useEffect(
    () =>
      window.lanes.onEdgeGo((id) => {
        const L = live.current
        if (id === '_menu') {
          if (L.phase === 'open') L.closeMenu()
          else if (!L.edit && !L.blocked) L.openMenu(null, true)
        } else if (id === '_edit') L.openEdit(false)
        else L.open(id, L.shown.find((x) => x.id === id)?.key ?? null)
      }),
    []
  )

  /* ---------- drawing ---------- */

  const wide = prefs.names === 'always'
  const open_ = phase === 'open'
  const hoverIdx = hover ? nav.findIndex((n) => (n.t === 'pin' ? n.id : n.t === 'group' ? `g:${n.id}` : `t:${n.id}`) === hover) : -1
  const magOf = (i: number): string => {
    if (!prefs.magnify || hoverIdx < 0 || wide) return ''
    const d = Math.abs(i - hoverIdx)
    return d === 0 ? ' m2' : d === 1 ? ' m1' : ''
  }
  const delayOf = (i: number): number => (open_ && go ? Math.min(Math.abs(i - entry) * 18, 200) : 0)
  const twCls = (i: number, key: string, extra = ''): string =>
    `em-tw${magOf(i)}${hover === key ? ' hv' : ''}${kbd && fi === i ? ' kf' : ''}${extra}`

  const hovered = hover && !wide ? hover : kbd && fi >= 0 && !wide ? navKey(nav[fi]) : null
  const labelFor = ((): { title: string; sub: string; key?: string; faint?: boolean } | null => {
    if (!hovered) return null
    if (hovered.startsWith('g:')) {
      const g = hovered.slice(2) as Group
      if (fly === g) return null
      return { title: groupWord(g), sub: tn(groupCount[g], '{n} in all', '{n} in all') }
    }
    if (hovered === 't:add') return { title: t('Add a shortcut'), sub: '' }
    if (hovered === 't:edit') return { title: t('Shortcuts and keys'), sub: '' }
    const it = byId.get(hovered)
    if (!it) return null
    const own = pins.find((x) => x.id === hovered)?.key
    return { title: it.title, sub: kindWord(it.kind), key: own ?? it.lanesKey, faint: !own }
  })()
  // Where the name goes when it was the keyboard that moved.
  useEffect(() => {
    if (!kbd || fi < 0 || wide) return
    const el = tileEl(fi)
    if (el) {
      const r = el.getBoundingClientRect()
      setLabel({ x: window.innerWidth - r.left + 12, y: r.top + r.height / 2 })
    }
  }, [kbd, fi, wide])

  const recorder = (id: string, where: Where): React.JSX.Element => {
    const now = rec?.id === id && rec.where === where
    const key = keyOf(id)
    const cls = `em-kr${now ? ' rec' : key ? ' has' : ' empty'}${saved === id ? ' saved' : ''}${now && nope ? ' nope' : ''}`
    return (
      <button
        type="button"
        className={cls}
        data-rec={id}
        aria-label={key ? t('Key for {name}: {key}. Change it', { name: titleOf(id), key: spokenOf(key) }) : t('Set a key for {name}', { name: titleOf(id) })}
        onClick={(e) => {
          e.stopPropagation()
          if (!now) startRec(id, where)
        }}
        onBlur={() => {
          if (recRef.current?.id === id && recRef.current.where === where) stopRec()
        }}
      >
        {now ? (
          recMods ? (
            <>
              <span className="em-kc">
                {[...recMods].map((m, i) => (
                  <kbd key={i}>{m}</kbd>
                ))}
              </span>
              <span className="em-caret" />
            </>
          ) : (
            <>
              <span className="em-ph">{t('Type keys')}</span>
              <span className="em-caret" />
            </>
          )
        ) : key ? (
          <Keys combo={key} />
        ) : (
          t('Set key')
        )}
      </button>
    )
  }

  const clashCard = (id: string, where: Where): React.JSX.Element | null => {
    if (!clash || clash.id !== id || clash.where !== where) return null
    const text =
      clash.kind === 'other'
        ? t('is already the key for {name}.', { name: titleOf(clash.other) })
        : clash.kind === 'lanes'
          ? t('In Lanes this key already {what}.', { what: t(clash.text) })
          : t('On your Mac this key {what}, so it cannot work everywhere.', { what: t(clash.text) })
    return (
      <div className="em-clash" role="alert">
        <Keys combo={clash.combo} />
        {text}
        <div className="em-btns">
          {clash.kind === 'other' ? (
            <button type="button" className="em-sbtn pri" onClick={clashTake}>
              {t('Move it here')}
            </button>
          ) : clash.kind === 'lanes' ? (
            <button type="button" className="em-sbtn pri" onClick={clashTake}>
              {t('Use it anyway')}
            </button>
          ) : id === '_prompt' ? null : (
            <button type="button" className="em-sbtn pri" onClick={clashLocal}>
              {t('Only in Lanes')}
            </button>
          )}
          <button type="button" className="em-sbtn" onClick={clashRetry}>
            {t('Pick another')}
          </button>
        </div>
      </div>
    )
  }

  const globe = (id: string): React.JSX.Element => {
    const key = keyOf(id)
    const on = anywhereOf(id)
    const noKey = !key
    const chars = Boolean(key && typesCharacter(key))
    const taken = on && refused.includes(id)
    return (
      <button
        type="button"
        className={`em-ib em-glob${on ? ' on' : ''}${taken ? ' refused' : ''}`}
        aria-pressed={on}
        disabled={noKey || chars}
        title={
          noKey
            ? t('Give it a key first')
            : chars
              ? t('⌥ with a key types a character in other apps: add ⌘ or ⌃ to use it everywhere')
              : taken
                ? t('Another app has this key: it works only in Lanes')
                : on
                  ? t('Works with any app in front')
                  : t('Only in Lanes. Click to make it work with any app in front')
        }
        aria-label={t('Works with any app in front')}
        onClick={() => toggleAnywhere(id)}
      >
        <Glyph d={IC.globe} />
      </button>
    )
  }

  const flyRows = flyItems
  const flyOpen = fly !== null && open_
  const g = fly ?? lastFly

  return (
    <div className="em" ref={rootRef} data-edge-menu="1">
      <div className="em-hot" data-edge="1" data-edge-hot="1" onMouseEnter={hotEnter} onMouseMove={(e) => setLipY(e.clientY)} onMouseLeave={hotLeave} />
      <div className={`em-lip${near && !open_ && !edit ? ' near' : ''}${go ? ' go' : ''}`} style={{ top: lipY }} />
      <div className={`em-hint${keyHint ? '' : ' off'}`} style={{ top: lipY }}>
        {prefs.menuKey ? t('Press {key} for the quick menu', { key: partsOf(prefs.menuKey).join('') }) : t('The quick menu opens only by its key')}
      </div>

      <nav
        ref={colRef}
        tabIndex={-1}
        data-edge="1"
        data-edge-col="1"
        data-open={open_ ? '1' : '0'}
        className={`em-col${open_ ? ' on' : ''}${wide ? ' wide' : ''}`}
        aria-label={t('Quick menu')}
        aria-hidden={!open_}
        onMouseEnter={cancelClose}
        onMouseLeave={scheduleClose}
        style={{ outline: 'none' }}
      >
        {shown.map((x, i) => {
          const it = byId.get(x.id)!
          const key = x.key ?? it.lanesKey
          return (
            <div key={x.id} className={twCls(i, x.id, fresh === x.id ? ' new' : '')} style={{ transitionDelay: `${delayOf(i)}ms` }}>
              <button
                type="button"
                className="em-tb"
                data-ti={i}
                data-edge-pin={x.id}
                tabIndex={open_ ? 0 : -1}
                aria-label={`${it.title}, ${kindWord(it.kind)}${key ? `, ${spokenOf(key)}` : ''}`}
                onClick={() => open(x.id)}
                onMouseEnter={(e) => tileEnter(x.id, e)}
                onMouseLeave={() => tileLeave(x.id)}
              >
                <Tile item={it} />
                <span className="em-wt">
                  <b>{it.title}</b>
                  <Keys combo={key} faint={!x.key} />
                </span>
              </button>
              {p.showing === x.id ? <span className="em-act" /> : null}
            </div>
          )
        })}
        {shown.length ? <div className="em-sep" /> : null}
        {GROUPS.map((gr, j) => {
          const i = shown.length + j
          return (
            <div key={gr} className={twCls(i, `g:${gr}`, fly === gr ? ' fo' : '')} style={{ transitionDelay: `${delayOf(i)}ms` }}>
              <button
                type="button"
                className="em-tb"
                data-ti={i}
                data-edge-group={gr}
                tabIndex={open_ ? 0 : -1}
                aria-label={groupWord(gr)}
                aria-expanded={fly === gr}
                onClick={(e) => groupClick(gr, e)}
                onMouseEnter={(e) => groupEnter(gr, e)}
                onMouseLeave={() => tileLeave(`g:${gr}`)}
              >
                <span className="em-tile em-t-group">
                  <Glyph d={IC[gr]} />
                </span>
                <span className="em-wt">
                  <b>{groupWord(gr)}</b>
                  <small>{groupCount[gr]}</small>
                </span>
              </button>
            </div>
          )
        })}
        <div className="em-sep" />
        {(['add', 'edit'] as const).map((tool, j) => {
          const i = shown.length + GROUPS.length + j
          const title = tool === 'add' ? t('Add a shortcut') : t('Shortcuts and keys')
          return (
            <div key={tool} className={twCls(i, `t:${tool}`)} style={{ transitionDelay: `${delayOf(i)}ms` }}>
              <button
                type="button"
                className="em-tb"
                data-ti={i}
                data-edge-tool={tool}
                tabIndex={open_ ? 0 : -1}
                aria-label={title}
                onClick={() => openEdit(tool === 'add')}
                onMouseEnter={(e) => tileEnter(`t:${tool}`, e)}
                onMouseLeave={() => tileLeave(`t:${tool}`)}
              >
                <span className="em-tile em-t-tool">
                  <Glyph d={IC[tool]} />
                </span>
                <span className="em-wt">
                  <b>{title}</b>
                </span>
              </button>
            </div>
          )
        })}
      </nav>

      <div
        className={`em-lbl${open_ && labelFor && label ? ' on' : ''}`}
        style={label ? { right: label.x, top: label.y } : undefined}
        aria-hidden="true"
      >
        {labelFor?.title}
        {labelFor?.sub ? <small>{labelFor.sub}</small> : null}
        {labelFor?.key ? <Keys combo={labelFor.key} faint={labelFor.faint} /> : null}
      </div>

      <div
        className={`em-fly${flyOpen ? ' on' : ''}${wide ? ' shift' : ''}`}
        data-edge="1"
        data-edge-fly={g}
        role="dialog"
        aria-label={groupWord(g)}
        aria-hidden={!flyOpen}
        style={{ top: flyTop, maxHeight: `calc(100vh - ${flyTop}px - 14px)` }}
        onMouseEnter={cancelClose}
        onMouseLeave={scheduleClose}
      >
        <div className="em-fh">
          <h3>{groupWord(g)}</h3>
          <span className="em-eb">{groupCount[g]}</span>
        </div>
        <label className="em-fs">
          <Glyph d={IC.search} w={1.8} />
          <input
            type="text"
            value={flyQ}
            tabIndex={flyOpen ? 0 : -1}
            placeholder={findWord(g)}
            aria-label={findWord(g)}
            onChange={(e) => {
              setFlyQ(e.target.value)
              setFfi(0)
            }}
            onFocus={() => setFlyFocus(true)}
            onBlur={() => setFlyFocus(false)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault()
                e.stopPropagation()
                if (!flyRows.length) return
                const d = e.key === 'ArrowDown' ? 1 : -1
                setFfi((n) => (n + d + flyRows.length) % flyRows.length)
              } else if (e.key === 'Enter') {
                e.preventDefault()
                e.stopPropagation()
                const r = flyRows[ffi] ?? flyRows[0]
                if (r) open(r.id)
              }
            }}
          />
        </label>
        <div className="em-flist">
          {flyRows.map((it, i) => {
            const pinned = pins.some((x) => x.id === it.id)
            return (
              <div key={it.id}>
                <div className={`em-frow${(flyFocus || kbd) && ffi === i ? ' kf' : ''}`} data-edge-row={it.id}>
                  <button type="button" className="em-fopen" tabIndex={flyOpen ? 0 : -1} aria-label={t('Open {name}', { name: it.title })} onClick={() => open(it.id)} />
                  <Tile item={it} mini />
                  <span className="em-ftx">
                    <b>{it.title}</b>
                    <small>
                      {it.lanesKey && !pinned ? `${partsOf(it.lanesKey).join('')} · ` : ''}
                      {it.sub}
                    </small>
                  </span>
                  <span className="em-fac">
                    {recorder(it.id, 'fly')}
                    <button
                      type="button"
                      className={`em-ib${pinned ? ' on' : ''}`}
                      data-edge-pin-toggle={it.id}
                      aria-pressed={pinned}
                      aria-label={pinned ? t('Take {name} off the edge', { name: it.title }) : t('Keep {name} on the edge', { name: it.title })}
                      title={pinned ? t('On the edge: click to take it off') : t('Keep it on the edge')}
                      onClick={() => togglePin(it.id)}
                    >
                      <svg viewBox="0 0 24 24" fill={pinned ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true">
                        <path d={IC.pin} />
                      </svg>
                    </button>
                  </span>
                </div>
                {rec?.id === it.id && rec.where === 'fly' && !clash ? <div className="em-rhint">{recHint}</div> : null}
                {clashCard(it.id, 'fly')}
              </div>
            )
          })}
          {!flyRows.length ? (
            <div className="em-fnone">{flyQ.trim() ? t('Nothing called “{q}”.', { q: flyQ.trim() }) : t('None yet.')}</div>
          ) : null}
        </div>
        <div className="em-ffoot">
          <span>
            {t('↑ ↓ and ↵ to open')}
          </span>
          <span>{t('Pin to keep it on the edge')}</span>
        </div>
      </div>

      <button type="button" className={`em-scrim${edit ? ' on' : ''}`} aria-label={t('Close')} tabIndex={-1} onClick={closeEdit} />
      <div className={`em-ed${edit ? ' on' : ''}${p.slim ? ' slim' : ''}`} role="dialog" aria-label={t('Shortcuts and keys')} aria-hidden={!edit} data-edge="1" data-edge-panel="1">
        <div className="em-edh">
          <div>
            <div className="em-eb">{t('Quick menu')}</div>
            <h3>{t('Shortcuts and keys')}</h3>
            <p>
              {prefs.menuKey
                ? t('Touch the right edge of the window, or press {key}. Drag to put them in order. A key opens its shortcut from anywhere in Lanes.', {
                    key: partsOf(prefs.menuKey).join('')
                  })
                : t('Touch the right edge of the window. Drag to put them in order. A key opens its shortcut from anywhere in Lanes.')}
            </p>
          </div>
          <button type="button" className="em-done" onClick={closeEdit}>
            {t('Done')}
          </button>
        </div>
        <div className="em-edb">
          <div className="em-esec">
            <span className="em-eb">{t('On the edge')}</span>
            <span className="em-eb">{pins.length}</span>
          </div>
          {pins.map((x) => {
            const it = byId.get(x.id)
            const gone = !it
            const item: EdgeItem = it ?? { id: x.id, kind: kindOf(x.id) ?? 'action', group: 'action', title: x.id.slice(x.id.indexOf(':') + 1).split('/').pop() ?? x.id, sub: '', mono: '·' }
            return (
              <div key={x.id}>
                <div
                  className={`em-erow${drag === x.id ? ' drag' : ''}${over === x.id && drag && drag !== x.id ? ' over' : ''}${gone ? ' gone' : ''}`}
                  data-edge-erow={x.id}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = 'move'
                    e.dataTransfer.setData('text/x-lanes-edge', x.id)
                    setDrag(x.id)
                  }}
                  onDragOver={(e) => {
                    if (!drag) return
                    e.preventDefault()
                    setOver(x.id)
                  }}
                  onDrop={(e) => {
                    e.preventDefault()
                    if (drag) setPins((ps) => movedPin(ps, drag, x.id))
                    setDrag(null)
                    setOver(null)
                  }}
                  onDragEnd={() => {
                    setDrag(null)
                    setOver(null)
                  }}
                >
                  <button
                    type="button"
                    className="em-grip"
                    aria-label={t('Move {name}: ↑ or ↓', { name: item.title })}
                    onKeyDown={(e) => {
                      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
                      e.preventDefault()
                      e.stopPropagation()
                      setPins((ps) => steppedPin(ps, x.id, e.key === 'ArrowUp' ? -1 : 1))
                      const me = e.currentTarget
                      window.setTimeout(() => me.focus(), 20)
                    }}
                  >
                    <Glyph d={IC.grip} w={2.6} />
                  </button>
                  <Tile item={item} mini />
                  <span className="em-etx">
                    <b>{item.title}</b>
                    <small>{gone ? t('Not there now: it comes back when it is') : `${kindWord(item.kind)}${item.sub ? ` · ${item.sub}` : ''}`}</small>
                  </span>
                  {recorder(x.id, 'edit')}
                  {globe(x.id)}
                  <button type="button" className="em-ib" aria-label={t('Take {name} off the edge', { name: item.title })} onClick={() => setPins((ps) => ps.filter((y) => y.id !== x.id))}>
                    <Glyph d={IC.x} />
                  </button>
                </div>
                {rec?.id === x.id && rec.where === 'edit' && !clash ? <div className="em-rhint">{recHint}</div> : null}
                {clashCard(x.id, 'edit')}
              </div>
            )
          })}
          {!adding ? (
            <button
              type="button"
              className="em-addb"
              data-edge-add-button="1"
              disabled={pins.length >= MAX_PINS}
              onClick={() => {
                setAdding(true)
                setAddQ('')
                setAfi(0)
                window.setTimeout(() => rootRef.current?.querySelector<HTMLInputElement>('[data-edge-add]')?.focus({ preventScroll: true }), 40)
              }}
            >
              <Glyph d={IC.add} />
              {t('Add a shortcut: a plugin, page, note or something to do')}
            </button>
          ) : (
            <div className="em-addp">
              <label className="em-fs">
                <Glyph d={IC.search} w={1.8} />
                <input
                  type="text"
                  data-edge-add="1"
                  value={addQ}
                  placeholder={t('Find a plugin, page, note or something to do')}
                  aria-label={t('Find a plugin, page, note or something to do')}
                  onChange={(e) => {
                    setAddQ(e.target.value)
                    setAfi(0)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                      e.preventDefault()
                      e.stopPropagation()
                      if (!addItems.length) return
                      const d = e.key === 'ArrowDown' ? 1 : -1
                      setAfi((n) => (n + d + addItems.length) % addItems.length)
                    } else if (e.key === 'Enter') {
                      e.preventDefault()
                      e.stopPropagation()
                      const first = addItems[afi] ?? addItems[0]
                      if (first) addPin(first.id)
                    }
                  }}
                />
              </label>
              <div className="em-addl">
                {addItems.map((it, i) => (
                  <div key={it.id}>
                    {i === 0 || addItems[i - 1].group !== it.group ? (
                      <div className="em-eb em-addh">{it.group === 'action' ? t('Things to do') : groupWord(it.group)}</div>
                    ) : null}
                    <button type="button" className={`em-addr${afi === i ? ' kf' : ''}`} data-edge-add-row={it.id} onClick={() => addPin(it.id)}>
                      <Tile item={it} mini />
                      <span className="em-ftx">
                        <b>{it.title}</b>
                        <small>{it.sub}</small>
                      </span>
                    </button>
                  </div>
                ))}
                {!addItems.length ? <div className="em-fnone">{t('Nothing left by that name.')}</div> : null}
              </div>
            </div>
          )}

          <div className="em-esec">
            <span className="em-eb">{t('Keys')}</span>
          </div>
          <div className="em-erow">
            <span className="em-tile em-mini em-t-action">
              <Glyph d={IC.menu} />
            </span>
            <span className="em-etx">
              <b>{t('Open the quick menu')}</b>
              <small>{t('Then ↑ ↓ and ↵, or 1 to 9')}</small>
            </span>
            {recorder('_menu', 'edit')}
            {globe('_menu')}
            <span style={{ width: 28, flex: 'none' }} />
          </div>
          {rec?.id === '_menu' && rec.where === 'edit' && !clash ? <div className="em-rhint">{recHint}</div> : null}
          {clashCard('_menu', 'edit')}
          <div className="em-erow" data-edge-erow="_prompt">
            <span className="em-tile em-mini em-t-action">
              <Glyph d={IC.prompt} />
            </span>
            <span className="em-etx">
              <b>{t('Write a quick prompt')}</b>
              <small>{t('From any app. ↵ starts a thread, ⌘↵ adds to the open one')}</small>
            </span>
            {recorder('_prompt', 'edit')}
            <span
              className={`em-ib em-glob fixed on${prefs.promptKey && refused.includes('_prompt') ? ' refused' : ''}`}
              data-edge-prompt-globe="1"
              role="img"
              aria-label={t('Works with any app in front')}
              title={
                prefs.promptKey && refused.includes('_prompt')
                  ? t('Another app has this key. Pick another one.')
                  : t('Always works with any app in front')
              }
            >
              <Glyph d={IC.globe} />
            </span>
            <span style={{ width: 28, flex: 'none' }} />
          </div>
          {rec?.id === '_prompt' && rec.where === 'edit' && !clash ? <div className="em-rhint">{recHint}</div> : null}
          {prefs.promptKey && refused.includes('_prompt') && !(rec?.id === '_prompt') && !clash ? (
            <div className="em-rhint" data-edge-prompt-refused="1">
              {t('Another app has this key. Pick another one.')}
            </div>
          ) : null}
          {clashCard('_prompt', 'edit')}

          <div className="em-esec">
            <span className="em-eb">{t('Behaviour')}</span>
          </div>
          <div className="em-opts">
            <div className="em-opt">
              <span>{t('Opens')}</span>
              <span className="em-segc" data-edge-open-mode={prefs.open}>
                {(['touch', 'pause', 'key'] as const).map((o) => (
                  <button key={o} type="button" className={prefs.open === o ? 'on' : ''} aria-pressed={prefs.open === o} onClick={() => setPrefs({ open: o })}>
                    {o === 'touch' ? t('At the edge') : o === 'pause' ? t('After a pause') : t('Only by key')}
                  </button>
                ))}
              </span>
            </div>
            <div className="em-opt">
              <span>{t('Names beside the tiles')}</span>
              <span className="em-segc">
                {(['hover', 'always'] as const).map((o) => (
                  <button key={o} type="button" className={prefs.names === o ? 'on' : ''} aria-pressed={prefs.names === o} onClick={() => setPrefs({ names: o })}>
                    {o === 'hover' ? t('Under the pointer') : t('Always')}
                  </button>
                ))}
              </span>
            </div>
            <div className="em-opt">
              <span>{t('Tiles grow under the pointer')}</span>
              <button
                type="button"
                className={`em-tog${prefs.magnify ? ' on' : ''}`}
                aria-pressed={prefs.magnify}
                aria-label={t('Tiles grow under the pointer')}
                onClick={() => setPrefs({ magnify: !latest.current.prefs.magnify })}
              />
            </div>
          </div>
        </div>
        <div className="em-efoot">
          <Glyph d={IC.globe} />
          <span>{t('Keys work while Lanes is in front. Switch on the globe and the key also works with another app in front: it brings Lanes forward and opens the shortcut.')}</span>
        </div>
      </div>

      <div className={`em-toast${toastOn ? ' on' : ''}`} role="status">
        <span>{toast?.text}</span>
        {toast?.key ? (
          <>
            <small>{t('by key')}</small>
            <Keys combo={toast.key} />
          </>
        ) : null}
      </div>
    </div>
  )
}

function navKey(n: Nav | undefined): string | null {
  if (!n) return null
  return n.t === 'pin' ? n.id : n.t === 'group' ? `g:${n.id}` : `t:${n.id}`
}
