import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import {
  ACT_GAP_MS,
  artifactUrl,
  quoteLine,
  readAgentMessage,
  type AnchorState,
  type Acted,
  type ActsSummary,
  type StateGot,
  type StateSet,
  type ArtifactAnchor,
  type ArtifactComment,
  type ArtifactComments,
  type CommentOp,
  type Rect,
  type WindowKey,
  type WindowMessage
} from '@shared/artifacts'
import type { ArtifactInfo } from '@shared/types'
import { PAGE_WHEEL, type PageWheel } from '../lib/swipe'
import { CommentField } from './Comments'
import { HeadButton } from './PaneHeader'
import { t, tn } from '@shared/i18n'

/**
 * Where each artifact's page was last scrolled to, by its path, for as long as
 * the window is up: a reload puts the page back there, and so does coming back
 * to its tab. Told by the agent (`scroll`), handed back on its `hello`.
 */
const places = new Map<string, { x: number; y: number }>()

/** How often the file is asked about while the artifact is on screen. */
const POLL_MS = 1000
/** How long a change must hold before it is drawn: a page written in two goes is drawn once. */
const SETTLE_MS = 300

/** The least time between two drafts a page hands over: a page that sends more is heard once a second. */
const DRAFT_MS = 1000

/** No acts: what an artifact's line says of them before main has said anything. */
const NO_ACTS: ActsSummary = { total: 0, waiting: 0, unreadable: false }

/** A request a policy refused that asked for the web — the head's quiet count. */
const WEB = /^(https?|wss?):/i

/**
 * A kept page out of sight: laid out where the page in front is, at its size,
 * so it keeps its scroll and has nothing to lay out again when it comes back —
 * `display: none` would throw its scroll away — but drawn nowhere and in the
 * way of nothing.
 */
export const KEPT_AWAY: CSSProperties = { position: 'absolute', inset: 0, visibility: 'hidden', pointerEvents: 'none' }

/**
 * What the pane can ask of the body: the page loaded again. The pane holds the
 * ↻ — at the end of its tab row, where it stays when the head is folded away —
 * and the body holds the page.
 */
export interface ArtifactBridge {
  reload: () => void
}

/**
 * THE ARTIFACT'S BUTTONS, at the end of the pane's tab row — which is always
 * there, whatever the page is given: ↻ loads the page again, and ⤢ gives the
 * right pane the whole window (⌥3), the rail, the thread pane and the status
 * line put away; ⤡ gives the window back. One way to make a page big, with
 * its tabs still in reach.
 */
export function ArtifactTrail({
  staged,
  onReload,
  onStage
}: {
  /** The right pane has the whole window: ⤡ gives it back. */
  staged: boolean
  onReload: () => void
  onStage: () => void
}): React.JSX.Element {
  const icon = (d: React.ReactNode): React.JSX.Element => (
    <svg
      width="12"
      height="12"
      viewBox="0 0 14 14"
      fill="none"
      stroke="var(--mute)"
      strokeWidth="1.3"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {d}
    </svg>
  )
  return (
    <>
      <HeadButton title="Load the page again — ⌘R" onClick={onReload} marks={{ 'data-artifact-action': 'reload' }}>
        {icon(
          <>
            <path d="M11.3 7.6A4.35 4.35 0 1 1 10.1 4" />
            <path d="M10.8 1.9v2.6H8.2" />
          </>
        )}
      </HeadButton>
      <HeadButton
        title={staged ? t('Give the window back — ⌥3') : t('Give the page the whole window — ⌥3')}
        onClick={onStage}
        marks={{ 'data-artifact-action': 'whole', 'data-on': staged ? '1' : '0' }}
      >
        {staged
          ? // Two corners pointing in: the page gives the room back.
            icon(<path d="M2.6 8.4h3v3M11.4 5.6h-3v-3M5.6 8.4l-3.4 3.4M8.4 5.6l3.4-3.4" />)
          : // Two corners pointing out: the page takes the room.
            icon(<path d="M8.6 2.4h3v3M5.4 11.6h-3v-3M11.6 2.4L8 6M2.4 11.6L6 8" />)}
      </HeadButton>
    </>
  )
}

/** The comment field, while it is open: a new comment about an anchor, or one already written. */
type FieldAt = { kind: 'new'; anchor: ArtifactAnchor; rect: Rect } | { kind: 'old'; id: string; rect: Rect }

/** What a comment is about, said in the field's own words. */
const aboutOf = (a: ArtifactAnchor): string => quoteLine(a, 80) || t('the {tag} element', { tag: a.tag })

/**
 * AN ARTIFACT, ON THE RIGHT: an `.html` file of the vault, drawn by its own
 * page in a frame the window sandboxes — scripts run, and may open a link in
 * the browser through main's one door, and nothing else: no origin of its own,
 * so no storage and no reach into this window; no forms, no modals, no way to
 * move the window. The page is served by main (`lanes-artifact://vault/…`)
 * under the policy Settings → Safety decides, and talks to the window only
 * through the agent main puts first in it, whose messages are read by
 * `readAgentMessage` and taken for no more than what they say.
 *
 * While it is on screen the file is asked about once a second — and at once
 * when a tool row or a turn's end says it may have moved (`poke`) — and a
 * change that has held for a moment reloads the page, scrolled where it was.
 * The ↻ at the end of the tab row reloads it there and then, through `bridge`.
 *
 * WITH ITS HEAD FOLDED (`full`: the page's header hidden, the right pane
 * given the whole window, or the bars folded away with ⌥0), the head's one
 * line is not drawn, and the page runs from just under the tab row, which
 * stays. Only what is above
 * the frame goes: the frame itself stays the same element, so the switch never
 * loads the page again. What the line would have said floats over the page's
 * bottom right corner.
 *
 * AND IT TAKES COMMENTS. Words selected on the page are offered *comment*;
 * comment mode — *comment* in the bar, or ⌥⌘M with nothing selected — lets an
 * element be picked. Either opens the window's own comment field, under what it
 * is about: the note's field, with the note's rules for esc. Nothing is
 * written until a person types in it and presses ↵ there — a pick, a selection
 * or a pin the page reports, real or not, only opens the field. Main keeps what
 * is written (`.lanes/comments/`), and the agent finds each comment again on
 * every load and pins it.
 *
 * AND WORDS FROM THE PAGE. A draft the page hands over (`window.lanes.draft`,
 * just after a person's press on it) comes by a port this window gives the
 * agent on each load, and goes to the artifact's thread as a chip, unsent —
 * while the page has the focus, once a second. Only a person sends it.
 */
export default function ArtifactPaneBody({
  path,
  info,
  hydrated,
  padX,
  header,
  active,
  full,
  onKey,
  reloadAsked,
  bridge,
  poke,
  comments,
  reveal,
  onTitle,
  onReread,
  onComment,
  onAnchored,
  onSendComment,
  onDraft,
  onActs,
  onKept,
  resetAsked,
  homeAsked,
  onHomeKey
}: {
  path: string
  info: ArtifactInfo | null
  hydrated: boolean
  padX: string
  /**
   * The pane's head for this page: one line, its kind, folder and meta, with
   * what is handed in here (`tail` — the status, comment, show in Finder,
   * open as text) at the line's end. Null for a page not in front.
   */
  header: ((tail: React.ReactNode) => React.ReactNode) | null
  /**
   * The page in front. A body not in front is kept, out of sight, with its
   * page standing — scripts, scroll, what you did on it — so coming back to
   * its tab is the page as it was, at once, not loaded again. Out of sight it
   * draws nothing of the window's: no line, no card, no field.
   */
  active: boolean
  /** The head folded: no head, no line under it — the tab row, and the page under it. */
  full: boolean
  /** One of the window's keys, typed with the caret in the page and not taken by it. */
  onKey: (key: WindowKey) => void
  /** Bumped by ⌘R: the page loaded again, as ↻ loads it. */
  reloadAsked: number
  /** Where the pane's ↻ reaches the page. */
  bridge: React.MutableRefObject<ArtifactBridge | null>
  /** Bumped when the artifact may have changed: asked about at once rather than at the next tick. */
  poke: number
  /** Its comments as main keeps them, or that they could not be read; null until read. */
  comments: ArtifactComments | null
  /** A comment to bring into view and open, from the details list. Counted, so the same one twice is twice. */
  reveal: { id: string; n: number } | null
  /** What the page says it is called — its file name when it says nothing. */
  onTitle: (title: string) => void
  /** The file changed: read what the head says of it again. */
  onReread: () => void
  /** One change to its comments, made by main. */
  onComment: (op: CommentOp) => Promise<ArtifactComments>
  /** Where the agent found each comment on this load. */
  onAnchored: (states: Record<string, AnchorState>) => void
  /** A comment to a thread: into its composer, or — `now` — sent at once. */
  onSendComment: (comment: ArtifactComment, now: boolean) => void
  /** Words the page handed over, to its thread's chip — never sent from here. */
  onDraft: (label: string, text: string) => void
  /** How many acts its log holds, how many its reader has yet to settle, and whether its status file reads. */
  onActs: (acts: ActsSummary) => void
  /** How much its page keeps, none, or that the file does not read. */
  onKept: (kept: { bytes: number } | 'unreadable' | null) => void
  /** Bumped once a person reset what the page keeps: the page loaded again, to start from nothing. */
  resetAsked: number
  /**
   * Bumped when home is asked for with this page home and in front: told on
   * the port, `home`, with whether the window's own chip or key asked.
   */
  homeAsked: { n: number; pressed: boolean }
  /** ⌥4 said by the page: the caret is in it, so the window could not hear it. */
  onHomeKey: () => void
}): React.JSX.Element {
  const frame = useRef<HTMLIFrameElement>(null)
  const body = useRef<HTMLDivElement>(null)
  /** Which load of the page this is — the reload mark on its address. */
  const [load, setLoad] = useState(0)
  /** Requests for the web the page's policy refused, this load. */
  const [blocked, setBlocked] = useState(0)
  const [revealed, setRevealed] = useState<boolean | null>(null)
  /** Words selected on the page, and where — what *comment* would be about. */
  const [selection, setSelection] = useState<{ anchor: ArtifactAnchor; rect: Rect } | null>(null)
  /** Comment mode: an element is picked by a click on the page. */
  const [picking, setPicking] = useState(false)
  const [field, setField] = useState<FieldAt | null>(null)
  const name = path.slice(path.lastIndexOf('/') + 1)
  const readable = comments?.ok !== false
  const list = comments?.ok ? comments.comments : []

  /** A word to the agent, in this frame and nowhere else. */
  const tell = useCallback((m: WindowMessage): void => {
    frame.current?.contentWindow?.postMessage(m, '*')
  }, [])
  /** The comments, handed to the agent to find on the page and pin. */
  const listRef = useRef(list)
  listRef.current = list
  const tellComments = useCallback((): void => {
    tell({
      lanes: 1,
      type: 'comments',
      list: listRef.current.map((c) => ({ id: c.id, anchor: c.anchor, sent: c.status === 'sent' }))
    })
  }, [tell])

  // Through a ref: the poll below is set up once per artifact, and a callback
  // that changed with every render of the window would set it up again each
  // time, forgetting what it had seen.
  const onRereadRef = useRef(onReread)
  onRereadRef.current = onReread
  const reload = useCallback(() => {
    setBlocked(0)
    setSelection(null)
    setPicking(false)
    setLoad((n) => n + 1)
    onRereadRef.current()
  }, [])
  // The pane's ↻ reaches the page in front, and only it.
  useEffect(() => {
    if (!active) return
    const mine = { reload }
    bridge.current = mine
    return () => {
      if (bridge.current === mine) bridge.current = null
    }
  }, [bridge, reload, active])

  const togglePicking = useCallback((): void => {
    setPicking((was) => {
      tell({ lanes: 1, type: 'picking', on: !was })
      return !was
    })
  }, [tell])
  const selectionRef = useRef(selection)
  selectionRef.current = selection
  /** ⌥⌘M: a comment on the words selected; with none, comment mode on or off. */
  const commentKey = useCallback((): void => {
    const sel = selectionRef.current
    if (sel) setField({ kind: 'new', anchor: sel.anchor, rect: sel.rect })
    else togglePicking()
  }, [togglePicking])

  /* ---------- the frame's messages ---------- */

  const latest = useRef({ onTitle, onAnchored, commentKey, tellComments, comments, onDraft, onActs, onKept, onHomeKey, onKey })
  latest.current = { onTitle, onAnchored, commentKey, tellComments, comments, onDraft, onActs, onKept, onHomeKey, onKey }
  /** When the page's last draft was taken. */
  const drafted = useRef(0)
  /** When the page's last act went to main. */
  const actedAt = useRef(0)
  /** This load's port, the one a draft comes by. */
  const port = useRef<MessagePort | null>(null)
  useEffect(() => () => port.current?.close(), [])

  /*
   * HEARING BACK. How the page's acts stand is asked of main on the tick that
   * follows the file — two stats while nothing moves — and told the page on
   * its port when it changed, and first after every new port, whole: so a
   * page that was written again, or loaded again, starts knowing every act
   * and how it stands. The page's own acts and nothing else; never a reload.
   */
  const [acts, setActs] = useState<ActsSummary>(NO_ACTS)
  /*
   * WHAT THE PAGE KEEPS, as its details say it — how much, or that its file
   * does not read — asked when the page says hello, after each set and after
   * a reset; and whether its file did not read when the page last asked.
   */
  const [keptBad, setKeptBad] = useState(false)
  const kept = useRef<() => Promise<void>>(async () => {})
  kept.current = async (): Promise<void> => {
    const info = await window.lanes.artifactStateInfo(path)
    setKeptBad(info === 'unreadable')
    latest.current.onKept(info)
  }
  // Home, pressed with this page in front: back to its overview. The agent
  // says where that leaves it, the top, and that is the place kept for it, so a
  // reload after starts there too. Only a press made while this body is up:
  // coming back to the tab later mounts it with the count as it was, and that
  // is no press.
  const homeSeen = useRef(homeAsked.n)
  useEffect(() => {
    if (homeAsked.n === homeSeen.current) return
    homeSeen.current = homeAsked.n
    port.current?.postMessage({ lanes: 1, type: 'home', pressed: homeAsked.pressed } satisfies WindowMessage)
  }, [homeAsked])
  // ⌘R, with the page in front: loaded again there and then, as ↻ loads it.
  // Only a bump made while this body is up, as with home.
  const reloadSeen = useRef(reloadAsked)
  useEffect(() => {
    if (reloadAsked === reloadSeen.current) return
    reloadSeen.current = reloadAsked
    reload()
  }, [reloadAsked, reload])
  useEffect(() => {
    if (!resetAsked) return
    setKeptBad(false)
    reload()
    void kept.current()
  }, [resetAsked, reload])

  /** What main last said the log and the status file were — '' for nothing told on this port yet. */
  const actsStamp = useRef('')
  const hear = useRef<() => Promise<void>>(async () => {})
  hear.current = async (): Promise<void> => {
    const asked = actsStamp.current
    const r = await window.lanes.artifactActs(path, asked)
    // Not this page in the frame, nothing new, or a new port asked again since.
    if (!r || 'same' in r || actsStamp.current !== asked) return
    actsStamp.current = r.stamp
    port.current?.postMessage({ lanes: 1, type: 'status', acts: r.acts } satisfies WindowMessage)
    const now = { total: r.total, waiting: r.waiting, unreadable: r.unreadable }
    setActs(now)
    latest.current.onActs(now)
  }
  useEffect(() => {
    const heard = (e: MessageEvent): void => {
      const win = frame.current?.contentWindow
      // Only from this frame's own window, never from anything else that posts.
      if (!win || e.source !== win) return
      const m = readAgentMessage(e.data)
      if (!m) return
      const now = latest.current
      switch (m.type) {
        case 'hello':
        case 'title': {
          now.onTitle(m.title.trim() || name)
          if (m.type !== 'hello') break
          const was = places.get(path)
          if (was) win.postMessage({ lanes: 1, type: 'scrollTo', x: was.x, y: was.y } satisfies WindowMessage, '*')
          now.tellComments()
          // A port of the agent's own for this load, which the page never
          // holds: a draft is taken by it and by nothing else. A page that
          // says hello again gets the agent a new one, and the old one shut.
          port.current?.close()
          const channel = new MessageChannel()
          const answer = (seq: number, result: Acted): void =>
            channel.port1.postMessage({ lanes: 1, type: 'acted', seq, result } satisfies WindowMessage)
          const reply = (seq: number, result: StateGot | StateSet): void =>
            channel.port1.postMessage({ lanes: 1, type: 'answer', seq, result } satisfies WindowMessage)
          channel.port1.onmessage = (ev: MessageEvent): void => {
            const d = readAgentMessage(ev.data)
            if (d?.type === 'act') {
              // An act, as a draft: only while the page has the focus, and
              // never closer to the last than a person ticking down a list
              // clicks. Main reads the rest, and writes it down or refuses.
              if (document.activeElement !== frame.current) return answer(d.seq, { ok: false, reason: 'not-focused' })
              const at = Date.now()
              if (at - actedAt.current < ACT_GAP_MS) return answer(d.seq, { ok: false, reason: 'too-fast' })
              actedAt.current = at
              void window.lanes.artifactAct(path, d.intent).then(
                (r) => answer(d.seq, r),
                () => answer(d.seq, { ok: false, reason: 'failed' })
              )
              return
            }
            if (d?.type === 'stateGet') {
              // What the page keeps, from main — and, its file not reading as
              // one, nothing for the page and a word under the head.
              void window.lanes.artifactState(path).then(
                (r) => {
                  setKeptBad(!r.ok && r.reason === 'unreadable')
                  reply(d.seq, r)
                },
                () => reply(d.seq, { ok: false, reason: 'failed' })
              )
              return
            }
            if (d?.type === 'stateSet') {
              void window.lanes.artifactStateSet(path, d.value).then(
                (r) => {
                  setKeptBad(!r.ok && r.reason === 'unreadable')
                  reply(d.seq, r)
                  if (r.ok) void kept.current()
                },
                () => reply(d.seq, { ok: false, reason: 'failed' })
              )
              return
            }
            if (d?.type !== 'draft') return
            // Only while the page has the focus — the press the agent waited
            // for put it there — so a page cannot fill a chip once somebody
            // has gone back to typing elsewhere. And once a second.
            if (document.activeElement !== frame.current) return
            const at = Date.now()
            if (at - drafted.current < DRAFT_MS) return
            drafted.current = at
            latest.current.onDraft(d.label, d.text)
          }
          port.current = channel.port1
          win.postMessage({ lanes: 1, type: 'port' } satisfies WindowMessage, '*', [channel.port2])
          actsStamp.current = ''
          void hear.current()
          void kept.current()
          break
        }
        case 'scroll':
          places.set(path, { x: m.x, y: m.y })
          break
        case 'blocked':
          if (WEB.test(m.uri)) setBlocked((n) => n + 1)
          break
        case 'selection':
          setSelection(m.anchor ? { anchor: m.anchor, rect: m.rect } : null)
          break
        case 'pick':
          // A pick opens the field, and does nothing else: nothing is written
          // until someone types in it and presses ↵.
          if (now.comments?.ok === false) break
          setPicking(false)
          setField({ kind: 'new', anchor: m.anchor, rect: m.rect })
          break
        case 'picking':
          setPicking(m.on)
          break
        case 'target':
          setField((f) => (f?.kind === 'new' ? { ...f, rect: m.rect } : f))
          break
        case 'anchored':
          now.onAnchored(Object.fromEntries(m.states.map((s) => [s.id, s.state])))
          break
        case 'open':
          if (now.comments?.ok && now.comments.comments.some((c) => c.id === m.id)) setField({ kind: 'old', id: m.id, rect: m.rect })
          break
        case 'commentKey':
          if (now.comments?.ok !== false) now.commentKey()
          break
        case 'homeKey':
          now.onHomeKey()
          break
        case 'key':
          // Only from a page that holds the caret: a key is typed where the
          // caret is, and a page that merely says one, unseen, is not heard.
          if (document.activeElement === frame.current) now.onKey(m.key)
          break
        case 'wheel': {
          // Handed to the window from the frame, for the swipe that folds the
          // left of the window: the window believes a swipe of it only with
          // the pointer over this frame (App.tsx, the trackpad). The window
          // cannot tell that from here — over a frame, the window hears
          // nothing of the pointer, not even that it is there.
          const { dx, dy, at, taken } = m
          frame.current?.dispatchEvent(new CustomEvent<PageWheel>(PAGE_WHEEL, { bubbles: true, detail: { dx, dy, at, taken } }))
          break
        }
        case 'draft':
        case 'act':
          // Posted in the envelope, where the page can post anything: not
          // taken. A draft and an act come by the agent's port (`hello`, above).
          break
      }
    }
    window.addEventListener('message', heard)
    return () => window.removeEventListener('message', heard)
  }, [path, name])

  // The comments changed — one written, one resolved — and the page is told.
  const said = JSON.stringify(list.map((c) => [c.id, c.status, c.anchor.selector]))
  useEffect(() => {
    tellComments()
  }, [said, tellComments])

  // A comment asked for from the details list: brought into view, and opened.
  useEffect(() => {
    if (reveal && active) tell({ lanes: 1, type: 'reveal', id: reveal.id })
  }, [reveal, tell, active])

  // ⌥⌘M with the caret in the window rather than the page: on the words
  // selected there, or comment mode — not while typing somewhere else.
  useEffect(() => {
    if (!readable || !active) return
    const onKey = (e: KeyboardEvent): void => {
      if (!(e.metaKey && e.altKey && !e.ctrlKey && !e.shiftKey && e.code === 'KeyM')) return
      const el = document.activeElement as HTMLElement | null
      const typing = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || Boolean(el?.isContentEditable)
      if (typing && !selectionRef.current) return
      e.preventDefault()
      e.stopPropagation()
      commentKey()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [readable, commentKey, active])

  // Out of sight, nothing of a comment is left open over it: comment mode
  // ends on the page, the field closes, the words selected are let go.
  useEffect(() => {
    if (active) return
    setField(null)
    setSelection(null)
    setPicking((was) => {
      if (was) tell({ lanes: 1, type: 'picking', on: false })
      return false
    })
  }, [active, tell])

  /* ---------- following the file ---------- */

  const check = useRef<() => Promise<void>>(async () => {})
  useEffect(() => {
    let live = true
    /** The mtime of what is on screen. */
    let seen: number | null = null
    /** A change seen, and since when, until it has held long enough to draw. */
    let held: { m: number; since: number } | null = null
    let again = 0
    const ask = async (): Promise<void> => {
      void hear.current()
      const m = await window.lanes.artifactMtime(path)
      if (!live || m === null) return
      if (seen === null || Math.abs(m - seen) <= 1) {
        seen ??= m
        held = null
        return
      }
      if (!held || held.m !== m) held = { m, since: Date.now() }
      if (Date.now() - held.since < SETTLE_MS) {
        window.clearTimeout(again)
        again = window.setTimeout(() => void ask(), SETTLE_MS + 20)
        return
      }
      seen = m
      held = null
      reload()
    }
    check.current = ask
    void ask()
    const tick = window.setInterval(() => void ask(), POLL_MS)
    return () => {
      live = false
      window.clearInterval(tick)
      window.clearTimeout(again)
    }
  }, [path, reload])
  useEffect(() => {
    if (poke) void check.current()
  }, [poke])

  /* ---------- the field, under what it is about ---------- */

  // Not `display: none` before it is placed: a field that cannot be seen
  // cannot take the caret, and it is placed before anything is painted.
  const [place, setPlace] = useState<React.CSSProperties>({ position: 'absolute', left: 0, top: 0, opacity: 0 })
  useLayoutEffect(() => {
    const host = body.current?.getBoundingClientRect()
    const fr = frame.current?.getBoundingClientRect()
    if (!field || !host || !fr) return
    const r = field.rect
    const width = Math.min(340, host.width - 24)
    const left = Math.max(12, Math.min(fr.left - host.left + r.x, host.width - width - 12))
    const top = fr.top - host.top
    const under = top + Math.max(0, r.y + r.h) + 8
    const fits = under + 150 < host.height
    setPlace(
      fits
        ? { position: 'absolute', left, top: under, width, zIndex: 5 }
        : { position: 'absolute', left, top: Math.max(top + 8 + 150, top + r.y - 8), width, zIndex: 5, transform: 'translateY(-100%)' }
    )
  }, [field])

  const close = useCallback(() => setField(null), [])
  const submit = async (text: string): Promise<void> => {
    if (!field) return
    const r = await onComment(
      field.kind === 'new' ? { kind: 'add', text, anchor: field.anchor } : { kind: 'edit', id: field.id, text }
    )
    if (r.ok && field.kind === 'new') {
      tell({ lanes: 1, type: 'settled' })
      setSelection(null)
    }
    setField(null)
  }
  /**
   * Send: the comment as it now reads — written first if it is new, its words
   * saved if they changed — and then to a thread. Main marks it sent once the
   * message has gone.
   */
  const sendIt = async (text: string, now: boolean): Promise<void> => {
    if (!field) return
    let comment: ArtifactComment | undefined
    if (field.kind === 'new') {
      const r = await onComment({ kind: 'add', text, anchor: field.anchor })
      if (!r.ok) return
      comment = r.comments[r.comments.length - 1]
      tell({ lanes: 1, type: 'settled' })
      setSelection(null)
    } else {
      comment = list.find((c) => c.id === field.id)
      if (comment && text.trim() !== comment.text) {
        const r = await onComment({ kind: 'edit', id: comment.id, text })
        comment = r.ok ? r.comments.find((c) => c.id === field.id) : comment
      }
    }
    setField(null)
    if (comment) onSendComment(comment, now)
  }
  const resolve = async (): Promise<void> => {
    if (field?.kind === 'old') await onComment({ kind: 'resolve', id: field.id })
    setField(null)
  }
  const old = field?.kind === 'old' ? list.find((c) => c.id === field.id) : null

  if (!info) {
    return (
      <div
        data-artifact-kept={path}
        style={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          ...(active ? null : KEPT_AWAY),
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 5,
          padding: `16px ${padX}`
        }}
      >
        <div style={{ font: '400 11px var(--mono)', color: 'var(--mute)' }}>
          {hydrated ? t('this artifact is not in the vault') : t('opening…')}
        </div>
        <div style={{ font: '400 10px var(--mono)', color: 'var(--faint)', maxWidth: 420, textAlign: 'center', overflowWrap: 'anywhere' }}>
          {path}
        </div>
      </div>
    )
  }

  const action = (label: string, title: string, run: () => void, mark: string, on = false): React.JSX.Element => (
    <div
      onClick={run}
      title={title}
      className="note-copy"
      data-artifact-action={mark}
      data-on={on ? '1' : '0'}
      style={{
        cursor: 'pointer',
        flex: 'none',
        font: '400 11px var(--sans)',
        color: on ? 'var(--ink)' : undefined,
        textDecoration: on ? 'underline' : undefined,
        textDecorationColor: 'var(--rule)',
        textUnderlineOffset: 3
      }}
    >
      {label}
    </div>
  )

  /**
   * What the line under the head says, when it has anything to say: a file
   * that could not be read, comment mode, or — side by side — the page's acts
   * its reader has yet to settle and the requests its policy refused.
   */
  const told = [
    keptBad ? t('its state file could not be read') : '',
    acts.unreadable ? t('its status file could not be read') : acts.waiting ? t('{n} waiting', { n: acts.waiting }) : '',
    blocked ? tn(blocked, '{n} request to the web was blocked', '{n} requests to the web were blocked') : ''
  ].filter(Boolean)
  const status = !readable
    ? t('its comments file could not be read — left as it is')
    : picking
      ? t('click what to comment on · esc')
      : told.join(' · ')
  /** The same words wherever they are drawn: in the line, or over the page. */
  const line = {
    'data-artifact-status': status,
    'data-artifact-blocked': blocked,
    'data-artifact-comments': readable ? undefined : 'unreadable',
    'data-artifact-waiting': acts.waiting,
    'data-artifact-acts': acts.unreadable ? 'unreadable' : undefined,
    'data-artifact-kept': keptBad ? 'unreadable' : undefined,
    title: !readable
      ? `.lanes/comments/${path}.json`
      : keptBad
        ? `.lanes/artifact-state/${path}.json`
        : acts.unreadable
        ? `.lanes/actions/${path}.status.json`
        : acts.waiting
          ? t('acts on this page its reader has not settled yet')
          : t('Settings → Safety → Let artifacts load from the web')
  }

  return (
    <div
      ref={body}
      // Only the page in front answers to `data-artifact`: a kept one is
      // `data-artifact-kept`, and out of sight.
      data-artifact={active ? path : undefined}
      data-artifact-kept={path}
      data-artifact-full={full ? '1' : '0'}
      style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', position: 'relative', ...(active ? null : KEPT_AWAY) }}
    >
      {/* Folded away whole with the pane given over to the page — and the
          slot kept, so the frame after it is the same frame either way.

          ONE LINE: the head's kind, folder and meta, and at its end what the
          line under it used to hold — the status, comment, show in Finder,
          open as text. The title is the tab's, and the page's own. */}
      {full || !active || !header ? null : (
      <div data-artifact-head="1" style={{ flex: 'none', padding: `0 ${padX} 9px` }}>
        {header(
          <>
            <div
              {...line}
              style={{
                flex: '0 1 auto',
                minWidth: 0,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                font: '400 11px var(--sans)',
                color: readable && !acts.unreadable && !keptBad ? 'var(--mute)' : 'var(--ink)'
              }}
            >
              {status}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 'none', margin: '0 4px 0 6px', color: 'var(--mute)' }}>
              {readable ? action(t('comment'), t('Pick something on the page to comment on — ⌥⌘M'), togglePicking, 'comment', picking) : null}
              {action(
                revealed === false ? t('not there') : t('show in Finder'),
                t('Show the file in the Finder'),
                () =>
                  void window.lanes.reveal(path).then((ok) => {
                    setRevealed(ok)
                    if (!ok) setTimeout(() => setRevealed(null), 1800)
                  }),
                'reveal'
              )}
              {action(t('open as text'), t('Open the page’s source in your text editor — read, not run'), () => void window.lanes.artifactSource(path), 'source')}
            </div>
          </>
        )}
      </div>
      )}
      <iframe
        ref={frame}
        data-artifact-frame={active ? '1' : undefined}
        title={info.title}
        // Scripts, and links out through main's one door. Never
        // allow-same-origin, allow-top-navigation, allow-forms or allow-modals.
        sandbox="allow-scripts allow-popups"
        src={`${artifactUrl(path)}?r=${load}`}
        style={{
          flex: 1,
          minHeight: 0,
          width: '100%',
          border: 0,
          // Ruled off from the head above it; with the whole pane the page
          // meets the pane's own edge, and needs no line of its own.
          borderTop: full ? 0 : '1px solid var(--div)',
          // A page that sets no ground of its own is a page on white, as it
          // would be in a browser — not one drawn over this window's sheet.
          background: '#fff',
          colorScheme: 'light'
        }}
      />
      {full && active && status ? (
        // The line's words, with no line to say them in: over the page's
        // corner, across from where COMMENT is offered.
        <div
          {...line}
          style={{
            position: 'absolute',
            right: 14,
            bottom: 14,
            zIndex: 4,
            maxWidth: 'calc(100% - 28px)',
            padding: '6px 11px',
            borderRadius: 7,
            background: 'var(--raise)',
            boxShadow: '0 0 0 1px var(--edge), var(--sh1)',
            font: '400 11px var(--sans)',
            color: readable && !acts.unreadable && !keptBad ? 'var(--mute)' : 'var(--ink)',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis'
          }}
        >
          {status}
        </div>
      ) : null}
      {active && selection && !field && readable ? (
        <div style={{ position: 'absolute', left: 14, bottom: 14, zIndex: 4 }}>
          <div
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setField({ kind: 'new', anchor: selection.anchor, rect: selection.rect })}
            data-comment-offer="1"
            title={t('Comment on these words — ⌥⌘M')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '7px 13px',
              borderRadius: 7,
              background: 'var(--raise)',
              color: 'var(--ink)',
              boxShadow: '0 0 0 1px var(--edge), var(--sh1)',
              font: '600 10.5px var(--sans)',
              cursor: 'pointer'
            }}
          >
            {t('COMMENT')}
            <span style={{ font: '400 9.5px var(--mono)', color: 'var(--faint)' }}>⌥⌘M</span>
          </div>
        </div>
      ) : null}
      {active && field && (field.kind === 'new' || old) ? (
        <div style={place} data-artifact-field={field.kind}>
          <CommentField
            key={field.kind === 'old' ? field.id : `new:${field.anchor.selector}:${field.anchor.quote.exact.slice(0, 40)}`}
            initial={old ? old.text : ''}
            words={field.kind === 'new' ? aboutOf(field.anchor) : old ? aboutOf(old.anchor) : null}
            old={field.kind === 'old'}
            note={
              old?.sent
                ? info.edited > old.sent.at
                  ? t('changed since you sent this')
                  : t('sent to a thread')
                : null
            }
            onSubmit={(text) => void submit(text)}
            onSend={(text, now) => void sendIt(text, now)}
            onResolve={() => void resolve()}
            onClose={close}
          />
        </div>
      ) : null}
    </div>
  )
}
