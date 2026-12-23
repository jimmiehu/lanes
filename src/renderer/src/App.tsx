import { startTransition, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import {
  AppearanceGlyph,
  BrowseGlyph,
  CogGlyph,
  PlusGlyph,
  SearchPill,
  SessionClock,
  SplitGlyph,
  HomeGlyph,
  PagesGlyph,
  StatusBar,
  TopChip,
  Wordmark
} from './components/Chrome'
import ContextMenu, { type CtxTarget } from './components/ContextMenu'
import EmptyPane, { type EmptyRow, type EmptySurface } from './components/EmptyPane'
import MoveNote from './components/MoveNote'
import NotePeek from './components/NotePeek'
import FromPhone from './components/FromPhone'
import { offersOf, type PhoneStarted } from '@shared/fromPhone'
import NewMenu from './components/NewMenu'
import Palette, { type OpenMark, type PalKind } from './components/Palette'
import PathMenu, { type PathTarget } from './components/PathMenu'
import FileMenu, { type FileTarget } from './components/FileMenu'
import Pane from './components/Pane'
import GraphGlyph from './components/GraphGlyph'
import PagesBar, { type BarPage, type PageShot } from './components/PagesBar'
import EdgeMenu, { type EdgeItem } from './components/EdgeMenu'
import { defaultPins, targetOf, type KnownKey } from '@shared/edge'
import { graphViewIn, sameGraph, type VaultGraph } from '@shared/graph'
import { readSectionTabId, sectionTabId, type PluginInfo, type PluginSection } from '@shared/plugins'
import { shapeOf } from '@shared/graphShape'
import { RailMemo, RailShell, type RailRow } from './components/Rail'
import type { Fact, LinkRow } from './components/PaneHeader'
import SplitSeam from './components/SplitSeam'
import { ArtifactOpenContext, FileMenuContext, VaultNamesContext, WikiMenuContext, type MenuEvent } from './components/Runs'
import { filePathOf, shortestTarget, wikiLink } from './lib/noteLink'
import Settings from './components/Settings'
import SettingsPanel from './components/SettingsPanel'
import { StatusLine } from './components/ReadAloud'
import { configureReader, readOrToggle, setRate, stopReading, type ReadTarget } from './lib/reader'
import { installReaderMarks } from './lib/readerMarks'
import { speedOf } from '@shared/speech'
import { tokens } from '@shared/contextWindow'
import { familyOf, familyRoot } from '@shared/pathways'
import { signInFaultIn } from '@shared/signin'
import { limitIn } from '@shared/limit'
import type { UpdateLanded, UpdateState } from '@shared/update'
import UpdateStatus from './components/UpdateStatus'
import { mergeUsage } from '@shared/usage'
import { applyPatch } from '@shared/patch'
import { k, langOf, locale, setLang, t, tn, type Lang } from '@shared/i18n'
import { findComments, reviewPrompt } from '@shared/comments'
import { startOptions } from '@shared/options'
import type { Elsewhere, Phone } from '@shared/elsewhere'
import { runOf } from '@shared/prompts'
import { firstWords, UNTITLED } from '@shared/noteTitle'
import { age, ago, folderLabel, isReadOnly, laneOfPath, sizeLabel } from './lib/format'
import { laneLabel, openFolders } from '@shared/lanes'
import { APP_PAD, GUTTER, LEFT_RAIL, LIGHTS_END, paneWidth, RAIL_STRIP, SLIM_RAIL_TOP } from './lib/layout'
import { PaneSlot, usePaneSlide } from './components/PaneSlot'
import { charCount, countSaid, readingMinutes, wordCount } from './lib/wordCount'
import { applyHighlight, applyLinks, applySkin, applyTheme, cycleTheme, onSystemThemeChange, stepText } from './lib/theme'
import { giveTypingBack, holdTyping } from './lib/typeAhead'
import { PAGE_WHEEL, SIDEWAYS, scrollsSideways, swipeReader, type PageWheel, type Wheel } from './lib/swipe'
import {
  activeTab,
  canGo,
  closeTab as closeTabAt,
  closeOthers as closeOthersAt,
  emptyPane,
  blankPane,
  blankNoteTab,
  emptyTab,
  MAX_TABS,
  moveTab,
  isBlank,
  paneFor,
  placeBehind,
  placeTab,
  roleOf,
  togglePin,
  tabUid,
  pushHistory,
  GRAPH_ID,
  type PaneState,
  type TabKind,
  type TabState
} from './state/pane'
import type { ActsSummary, AnchorState, ArtifactComment, ArtifactComments, CommentOp, WindowKey } from '@shared/artifacts'
import {
  fullWith,
  isArtifactPath,
  monogramsOf,
  movePageStar,
  quoteLine,
  reviewArtifactPrompt,
  STARRED_KEYS,
  starredPagesOf,
  windowKeyEvent
} from '@shared/artifacts'
import type {
  NoteLinks,
  AppState,
  ArtifactEntry,
  ArtifactInfo,
  ContextUsage,
  EffortId,
  ForkFailure,
  ImageBlock,
  LaneDef,
  LinkedNote,
  Message,
  ModelDef,
  Note,
  NoteEntry,
  NoteHit,
  TaskHit,
  CommentHit,
  Quote,
  SavedTab,
  SavedPrompt,
  PermissionRequest,
  PromptRun,
  RanNotice,
  Seam,
  SkillDef,
  StartOptions,
  StreamEvent,
  TextBlock,
  ThreadHit,
  ThreadSummary
} from '@shared/types'

/**
 * M7 — two panes, each a tab strip. A tab holds a chat or a note and owns
 * everything live about it, history included. Every open lands in the focused
 * pane through `openIn`; clicking replaces the active tab, ⌘-clicking adds one.
 */

type PaneIndex = 0 | 1

/**
 * A PATH YOU LEFT WHILE IT WAS STILL ANSWERING.
 *
 * Not a cache of the transcript: the conversation exactly as its pane had it
 * when you stepped away, kept up to date by the same stream that would have
 * been drawing it. Coming back is then not a re-read at all — you are handed
 * what you would have been looking at, which is the only version of "keep both
 * roads open" that cannot show you a turn twice.
 *
 * Reading it back off disk instead was the obvious thing and it does not work.
 * The file and the stream name messages differently — the file by position, the
 * stream by the turn a draft belongs to — so nothing can tell whether the
 * half-written answer on disk and the one arriving are the same answer. This
 * sidesteps that question rather than answering it.
 */
interface Away {
  title: string
  started: number
  messages: Message[]
  seams: Seam[]
  pending: { verb: string; started: number } | null
  ask: PermissionRequest | null
  error: string | null
  context: ContextUsage | null
}

/**
 * What one stream event does to a conversation — whichever conversation. Tabs
 * and left-behind paths take the same steps, because a path that is off screen
 * is not a different kind of thing from one that is on it.
 */
function step(e: StreamEvent) {
  return (s: Pick<Away, 'messages'>): Partial<Away> => {
    switch (e.type) {
      case 'started':
        return { pending: { verb: e.verb, started: e.at }, error: null }
      case 'message':
        return { messages: [...s.messages, e.message] }
      case 'patch':
        return { messages: applyPatch(s.messages, e) }
      case 'context':
        return { context: e.context }
      case 'done':
      case 'exit':
        return { pending: null }
      case 'permission':
        // Guarded only. The turn has already ended — the CLI refused the call
        // rather than waiting — so this sits above the composer until answered.
        return { ask: e.request, pending: null }
      case 'error':
        return { error: e.message }
      default:
        return {}
    }
  }
}

/**
 * A label for a chat the moment it has one message in it. The namer needs a
 * finished turn and then a round trip of its own, which is seconds of a tab
 * still reading "New thread" while you are already talking to it. This is what it
 * says in the meantime — the first line of what you asked, which is a sentence
 * rather than a name, but is never nothing.
 */
function openingLabel(text: string, images?: { name: string }[]): string {
  const line = text.split('\n').find((l) => l.trim())?.trim()
  if (!line) return images?.length ? (images[0].name || t('Image')) : t('New thread')
  // Long enough to tell two chats apart, short enough for a tab to show it.
  const cut = line.length > 48 ? `${line.slice(0, 47).trimEnd()}…` : line
  return cut
}

/**
 * Everything a message actually SAID, with the tool rows left out.
 *
 * Not `message.text`. That is the LEAD paragraph, and only when it leads: the
 * moment a turn opens with a tool call — a skill, a file read, a search, which
 * is how most real work here begins — the prose that follows lands in `blocks`
 * and `text` stays empty for the whole message. The namer read `text`, found
 * nothing to name, and gave up on every such thread, quietly, on every turn it
 * ever finished.
 */
const saidBy = (m: Message): string =>
  (
    m.source ??
    [m.text, ...m.blocks.filter((b): b is TextBlock => b.kind === 'text').map((b) => b.text)]
      .filter(Boolean)
      .join('\n\n')
  ).trim()

/** A note's filename, for the second or so before the note list can give its title. */
const nameOfPath = (path: string): string =>
  (path.split('/').pop() ?? path).replace(/\.md$/, '')

/** A plugin's section, by its tab id (`<plugin>/<section>`), among the plugins that are on: or null. */
function sectionOf(list: PluginInfo[], id: string): { plugin: PluginInfo; section: PluginSection } | null {
  const at = readSectionTabId(id)
  if (!at) return null
  const plugin = list.find((p) => p.id === at.plugin)
  const section = plugin?.sections.find((s) => s.id === at.section)
  return plugin && section ? { plugin, section } : null
}
/** A section's title, by its tab id, or null while the plugins are not in. */
const sectionNamed = (list: PluginInfo[], id: string): string | null => sectionOf(list, id)?.section.title ?? null

/** The tools whose landing may have changed a file an artifact is drawn from. */
const WRITERS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit', 'Bash'])
/** Home never asked for, for every artifact tab but home's: one value, so its pane's effect is not run again. */
const NO_HOME_ASKED = { n: 0, pressed: false }

/** A stable empty array, so the memo below does not re-run every render. */
const EMPTY_MARKS: string[] = []
/** No lanes, as one array: a state that has none yet is not a new answer every render. */
const NO_LANES: LaneDef[] = []

/**
 * Where a new note lands when its name carries no folder of its own: the folder
 * Settings names, the vault root when it names none — and never a folder kept
 * read only, which would refuse the note, so the root then too.
 */
function newNoteHome(s: AppState | null | undefined): string {
  const set = (s?.newNoteFolder ?? '').trim().replace(/^\/+|\/+$/g, '')
  return isReadOnly(set, s?.readOnlyFolders, openFolders(s)) ? '' : set
}

/**
 * What a refused fork says. It used to say nothing at all — the click landed,
 * main declined, and the reader was left to conclude the action was broken.
 * Each of these is a real state with a way out of it.
 */
/** Each appearance, as a word in the top bar's title. */
const THEME_WORDS: Record<string, string> = { light: k('light'), dark: k('dark'), auto: k('auto') }

const FORK_REFUSED: Record<ForkFailure, string> = {
  racing: k('The transcript is still catching up — try that again in a moment.'),
  'nothing-answered': k('Nothing was answered before here, so there is no conversation to carry over.'),
  moved: k('This thread has moved on since it was drawn — reopen it and try again.'),
  unreadable: k('That transcript could not be copied.')
}

export default function App(): React.JSX.Element {
  const [models, setModels] = useState<ModelDef[]>([])
  const [state, setState] = useState<AppState | null>(null)
  /** The Mac's language, as main read it: what the `system` setting comes to. */
  const [systemLang, setSystemLang] = useState<Lang>('en')
  /**
   * The language every word in the window is asked in (src/shared/i18n.ts),
   * set here, before any of them is: the whole window draws again when the
   * setting changes, so a change is seen at once, with nothing to relaunch.
   */
  const language = langOf(state?.language, systemLang)
  setLang(language)
  // The page says which language it is in: spelling, hyphenation and a screen
  // reader's voice follow it.
  useEffect(() => {
    document.documentElement.lang = language
  }, [language])
  /**
   * The person's lanes, read from state wherever they are asked for — so a lane
   * made, renamed or taken away shows at once, without a relaunch. None is an
   * answer, and the chrome that would name one says nothing instead.
   */
  const lanes = Array.isArray(state?.lanes) ? state.lanes : NO_LANES
  /** The folder this window works in, as main resolved it at launch. */
  const [vault, setVault] = useState('')
  /**
   * EVERY model this app knows: the built-in table plus the ones added in
   * Settings. Custom models used to reach the state file and the default-model
   * setting and nothing else — the composer's picker was handed the built-in
   * three — so a model you had added could be made the default and then never
   * chosen for a single thread.
   */
  const allModels = useMemo(
    () => [...models, ...(state?.customModels ?? [])],
    [models, state?.customModels]
  )
  const [threads, setThreads] = useState<ThreadSummary[]>([])
  /**
   * The threads another process is running right now — the Claude app, for a
   * session on the phone, most often — as main last found them. The rail
   * rings their dots; a pane showing one follows it and does not send into it.
   */
  const [elsewhere, setElsewhere] = useState<Elsewhere[]>([])
  const awayMap = useMemo(() => new Map(elsewhere.map((e) => [e.id, e])), [elsewhere])
  const awayRef = useRef(awayMap)
  awayRef.current = awayMap
  /** Sends turned away from a thread running elsewhere, by thread: each flashes its note once. */
  const [awayNudge, setAwayNudge] = useState<Record<string, number>>({})
  const nudgeAway = useCallback(
    (id: string) => setAwayNudge((prev) => ({ ...prev, [id]: (prev[id] ?? 0) + 1 })),
    []
  )
  /**
   * The threads of Lanes' own that are open to the phone (Continue on phone),
   * by id, as main last said: on, on the way, or refused. Their dots ring in
   * the rail like a thread running elsewhere, but nothing is held back — the
   * phone and Lanes write into the one process.
   */
  const [phones, setPhones] = useState<Record<string, Phone>>({})
  /** The rail's rings: threads running elsewhere, and threads on the phone through Lanes. */
  const liveMap = useMemo(() => {
    const m = new Map<string, Elsewhere & { phone?: boolean }>(awayMap)
    for (const ph of Object.values(phones)) {
      if (ph.state === 'failed') continue
      m.set(ph.id, { id: ph.id, busy: ph.busy, phone: true })
    }
    return m
  }, [awayMap, phones])
  /** Where each thread has been and who last wrote it, for the note over its composer. */
  const threadById = useMemo(() => new Map(threads.map((x) => [x.id, x])), [threads])
  /** The list the app shows: transcript titles, with our own names over them. */
  const named = useMemo(() => {
    const over = state?.titleOverrides
    if (!over || !Object.keys(over).length) return threads
    return threads.map((t) => (over[t.id] ? { ...t, title: over[t.id] } : t))
  }, [threads, state?.titleOverrides])
  /**
   * One row per family. Every pathway stays in `named` — a restored tab, a
   * resolved link and the palette all address a path by its own id — but a
   * family is one thread, so the lists a reader browses show it once, under the
   * name and the id it started with.
   */
  const oneEach = useMemo(() => named.filter((t) => t.root === t.id), [named])
  const threadRoots = useMemo(() => new Map(threads.map((t) => [t.id, t.root])), [threads])
  const threadNames = useMemo(
    () => new Set(threads.filter((t) => t.named).map((t) => t.id)),
    [threads]
  )
  const [query, setQuery] = useState('')
  /** What the rail shows, in order — notes and the focused note's chats alike. */
  const [visibleOrder, setVisibleOrder] = useState<RailRow[]>([])
  /** The focused note's chats. */
  /** Where the focused note points and what points back at it. */

  const [panes, setPanes] = useState<[PaneState, PaneState]>([emptyPane(), blankPane()])
  const [split, setSplit] = useState(false)
  const [focus, setFocus] = useState<PaneIndex>(0)
  const [vw, setVw] = useState(window.innerWidth)
  const [now, setNow] = useState(Date.now())
  const [skills, setSkills] = useState<SkillDef[]>([])
  const [settingsOpen, setSettingsOpen] = useState(false)
  /** The full surface: models, safety, skills. Reached from the panel. */
  const [moreSettings, setMoreSettings] = useState(false)
  /** `newTab` is set when the palette was opened from a strip's `+`. */
  const [palette, setPalette] = useState<{ newTab: boolean; kind?: PalKind } | null>(null)
  /** A note a page's link shows over the page before it is opened (NotePeek). */
  const [peek, setPeek] = useState<string | null>(null)
  const [ctx, setCtx] = useState<CtxTarget | null>(null)
  /** The path a seam label was right-clicked on. */
  const [pathCtx, setPathCtx] = useState<PathTarget | null>(null)
  /** The file or folder a path in a note or a thread was right-clicked for. */
  const [fileCtx, setFileCtx] = useState<FileTarget | null>(null)
  /**
   * The top bar's `+` asks which kind of thing. ⌘N opens the same menu already
   * on the note, so one control answers the button and the shortcut both.
   */
  const [newMenu, setNewMenu] = useState(false)
  /** The Pages bar, out from the right edge (⌥6, or the Pages chip): see PagesBar.tsx. */
  const [pagesBar, setPagesBar] = useState(false)
  /**
   * The note made a moment ago. It opens in EDIT rather than READING, and stops
   * being new as soon as anything else is opened — a note is new once, and
   * coming back to it later should read rather than edit.
   */
  const [freshNote, setFreshNote] = useState<string | null>(null)
  /**
   * The chat tab made a moment ago — it opens with the composer already
   * focused. The count is what makes the next one a new event rather than more
   * of the same: the composer is one long-lived field, so an id alone cannot
   * tell "still the fresh tab" from "a second fresh tab".
   */
  const [freshChat, setFreshChat] = useState<{ id: string; n: number } | null>(null)
  /**
   * Whether the note outline is shut, by TAB rather than by note: the same note
   * open in both panes can be open in one and closed in the other, and a tab
   * keeps its answer while you switch away and back. Undefined is "not chosen
   * here yet", which the pane resolves from its own margin.
   *
   * Not persisted — a tab key is minted on insert and means nothing across a
   * relaunch.
   */
  const [tocOff, setTocOff] = useState<Record<string, boolean>>({})
  /**
   * WRITE or READ, by NOTE rather than by tab. A note you have opened the
   * markdown of is one you are working on, and it should still be open when you
   * come back to it a tab or two later — where a mode kept per tab would put
   * you in the wrong one the moment the tab showed something else.
   *
   * Keyed by the note's IDENTITY, which a rename keeps: by path, naming an
   * untitled note mid-sentence would have put it back in READ under the caret.
   *
   * Undefined or 0 is READ, which is what a note opens as: it is mostly there to
   * be read from, beside the thread that is using it, and writing is the thing
   * you ask for — ⌘E, the pair, or a double-click where you mean to write. A
   * note made a moment ago is the exception, and opens in WRITE.
   *
   * In WRITE the number says WHICH stretch of writing this is, counted up each
   * time a note goes into WRITE: esc offers to discard what was written since
   * then, and the editor needs to know whether it is being shown again in the
   * same stretch — a tab switched away and back — or a new one has begun.
   */
  const [writeOn, setWriteOn] = useState<Record<string, number>>({})
  const writeSeq = useRef(0)
  /** The note whose folder is being changed, if any. */
  const [moving, setMoving] = useState<string | null>(null)
  /** Which pane has the find bar open, if any. */
  const [findPane, setFindPane] = useState<PaneIndex | null>(null)
  const [findNonce, setFindNonce] = useState(0)
  /**
   * The last thing looked for. A ref, not state: it changes on every keystroke
   * in the find field and nothing outside that field renders from it — the bar
   * seeds itself from this when it opens, which is what makes ⌘G on a closed
   * bar mean "find that again" rather than "find nothing".
   */
  const findQuery = useRef('')
  /** The palette's query and the text matches it is waiting on. */
  const [palQuery, setPalQuery] = useState('')
  const [palContent, setPalContent] = useState<NoteHit[]>([])
  const [palTasks, setPalTasks] = useState<TaskHit[]>([])
  const [palComments, setPalComments] = useState<CommentHit[]>([])
  /**
   * A comment to land on, once its note is in front: ⌘K's COMMENTS opens the
   * note at it. Counted, so landing on the same one twice is two landings.
   */
  const [commentLand, setCommentLand] = useState<{ path: string; from: number; text: string; n: number } | null>(null)
  const [palThreads, setPalThreads] = useState<ThreadHit[]>([])

  /**
   * Whether the CLI can sign in — asked once at launch and again whenever a
   * turn comes back complaining about it, because that is the moment it may
   * have just been fixed in a terminal. `null` from main means "unreadable",
   * which is not evidence of anything and says nothing on screen. `'missing'`
   * is no CLI at all: nothing to sign in to until Claude Code is installed.
   */
  const [signedOut, setSignedOut] = useState(false)
  const [cliMissing, setCliMissing] = useState(false)
  const askAuth = useCallback(
    (): Promise<void> =>
      window.lanes.authStatus().then((s) => {
        if (s === 'missing') {
          setCliMissing(true)
          setSignedOut(false)
          return
        }
        if (!s) return
        setCliMissing(false)
        setSignedOut(!s.loggedIn)
      }),
    []
  )
  useEffect(() => {
    void askAuth()
  }, [askAuth])
  /** What is being dragged, and which pane is lit up as its destination. */
  const [drag, setDrag] = useState<
    { kind: 'chat' | 'note'; id: string; from?: PaneIndex } | null
  >(null)
  const [dropPane, setDropPane] = useState<PaneIndex | null>(null)
  /** Note bodies behind open note tabs, by vault path. */
  const [noteCache, setNoteCache] = useState<Record<string, Note>>({})
  /** What main read of each open artifact — its title and when it was written — by vault path. */
  const [artifactCache, setArtifactCache] = useState<Record<string, ArtifactInfo>>({})
  const artifactCacheRef = useRef(artifactCache)
  artifactCacheRef.current = artifactCache
  /**
   * The vault as a graph, for the graph tab: read when one is open, and again
   * whenever the notes or the threads move — so a note Claude writes, and the
   * links in it, are in the graph a moment after the sweep has seen them.
   */
  const [vaultGraph, setVaultGraph] = useState<VaultGraph | null>(null)
  /** The note the graph was asked to centre on — the one in front when it opened — counted so the same note can be asked twice. */
  const [graphAim, setGraphAim] = useState<{ path: string; n: number } | null>(null)
  /** Every artifact in the vault, for ⌘K: listed at launch, pushed with the sweep. */
  const [allArtifacts, setAllArtifacts] = useState<ArtifactEntry[]>([])
  /** The plugins added in Settings → Plugins, as main tells them: listed at launch, pushed when one changes. */
  const [plugins, setPlugins] = useState<PluginInfo[]>([])
  /** The sections in windows of their own (`plugin/section`), as main says them. */
  const [sectionWindows, setSectionWindows] = useState<string[]>([])
  const pluginsRef = useRef(plugins)
  pluginsRef.current = plugins
  /** Each plugin section's reload asked (⌘R on it), counted, by its tab id. */
  const [pluginReloads, setPluginReloads] = useState<Record<string, number>>({})
  /** Each open artifact's comments, as main keeps them, by its path. */
  const [artifactNotes, setArtifactNotes] = useState<Record<string, ArtifactComments>>({})
  const artifactNotesRef = useRef(artifactNotes)
  artifactNotesRef.current = artifactNotes
  /** Where the agent found each of them on the page's last load, by path and then id. */
  const [artifactAnchors, setArtifactAnchors] = useState<Record<string, Record<string, AnchorState>>>({})
  /** How each artifact's acts stood when its page last heard, by path: for its details. */
  const [artifactActs, setArtifactActs] = useState<Record<string, ActsSummary>>({})
  /** How much each artifact's page keeps, by path: none, a size, or that its file does not read. */
  const [artifactKept, setArtifactKept] = useState<Record<string, { bytes: number } | 'unreadable' | null>>({})
  /**
   * Counted up each time home is asked for with home in front: its page goes
   * back to its overview. `pressed`: by the window's own chip or ⌥4, not by a
   * ⌥4 a page passed on, which the page could say with no key at all.
   */
  const [homeAsked, setHomeAsked] = useState<{ path: string; n: number; pressed: boolean } | null>(null)
  /** Counted up, by path, each time a person reset what that page keeps: its pane loads it again. */
  const [artifactResets, setArtifactResets] = useState<Record<string, number>>({})
  /** Counted up, by path, by ⌘R with that page in front: its pane loads it again, as ↻ does. */
  const [artifactReloads, setArtifactReloads] = useState<Record<string, number>>({})
  /**
   * THE WHOLE WINDOW (⌥3): the right pane given everything — the rail, the
   * other pane and the status line put away, its tab row kept and the head of
   * a page in it folded. Nothing of the window's own is changed to do it: the
   * rail, the split and which pane has the focus are as they were underneath,
   * and are simply not drawn, so giving the window back is this going false.
   * In memory only: a relaunch opens the window as it was.
   */
  const [stage, setStage] = useState(false)
  /** A comment asked for from the details list, to be brought into view on its page. */
  const [artifactReveal, setArtifactReveal] = useState<{ path: string; id: string; n: number } | null>(null)
  /**
   * Counted up whenever an artifact on screen may have changed under it — a
   * tool row that wrote something landed, or a turn ended — so its pane asks
   * the file now rather than at its next tick.
   */
  const [artifactPoke, setArtifactPoke] = useState(0)
  /** Read by the undo, which needs what the note says NOW, not last render. */
  const noteCacheRef = useRef<Record<string, Note>>({})
  noteCacheRef.current = noteCache
  const [linked, setLinked] = useState<LinkedNote[]>([])
  /** The note pane's backlinks and the chats that touched it — details panel. */
  const [noteBacklinks, setNoteBacklinks] = useState<NoteLinks>({ out: [], back: [] })
  const [noteChats, setNoteChats] = useState<ThreadSummary[]>([])
  /** Per pane: is the details panel disclosed? */
  const [details, setDetails] = useState<[boolean, boolean]>([false, false])
  /** Every note in the vault — titles and paths only, for the notes browser. */
  const [allNotes, setAllNotes] = useState<NoteEntry[]>([])
  /**
   * What a thread's prose is read against for links it does not spell out (see
   * `threadLinks`): each note's file name to the note — only the names exactly
   * one note has, since two notes of one name are not guessed between — and the
   * vault's top-level folders, which make a bare path the vault's.
   */
  const vaultNames = useMemo(() => {
    const notes = new Map<string, string>()
    const twice = new Set<string>()
    const roots = new Set<string>()
    for (const n of allNotes) {
      const parts = n.path.split('/')
      if (parts.length > 1) roots.add(parts[0])
      const name = (parts[parts.length - 1] ?? '').toLowerCase()
      if (!name) continue
      if (notes.has(name)) twice.add(name)
      else notes.set(name, n.path)
    }
    for (const name of twice) notes.delete(name)
    return { notes, roots }
  }, [allNotes])
  /**
   * The folders a lane can be put on, for Settings: every top-level folder of
   * the vault and every one a level below, read off the notes in them — a lane
   * is `projects/garden` or `essays`, rarely deeper. Hidden folders are no
   * one's lane.
   */
  const laneFolders = useMemo(() => {
    const out = new Set<string>()
    for (const n of allNotes) {
      const parts = n.path.split('/').slice(0, -1)
      if (!parts.length || parts.some((p) => p.startsWith('.'))) continue
      out.add(parts[0])
      if (parts.length > 1) out.add(`${parts[0]}/${parts[1]}`)
    }
    return [...out].sort((a, b) => a.localeCompare(b))
  }, [allNotes])
  /** Unchecked tasks across every note — the empty note pane's counted chip. */
  const [openTasks, setOpenTasks] = useState(0)
  const [notesLoading, setNotesLoading] = useState(true)
  /** Bumped when the index reports a change, to re-ask it for the note column. */
  const [indexVersion, setIndexVersion] = useState(0)
  /**
   * Notes whose file moved on under unsaved typing, by path — each held until
   * its person chooses which version stands. A set, not one slot: a second
   * note in conflict used to take the first one's place, and the first one's
   * banner went with it while its held words were written over the version it
   * had conflicted with the moment the window closed.
   */
  const [conflicts, setConflicts] = useState<ReadonlySet<string>>(() => new Set())
  /**
   * Notes whose last write did not land, and what to say about it. Said in the
   * pane's bar — a write that fails silently is words that exist on screen and
   * nowhere else, which is the one thing a writing surface must never hide.
   */
  const [saveTrouble, setSaveTrouble] = useState<Record<string, string>>({})
  const conflictRef = useRef(new Set<string>())
  const markConflict = (path: string): void => {
    conflictRef.current.add(path)
    setConflicts(new Set(conflictRef.current))
  }
  const clearConflict = (path: string): void => {
    if (conflictRef.current.delete(path)) setConflicts(new Set(conflictRef.current))
  }
  /**
   * The mtime this app last read or wrote each note at, by path. What an
   * outside edit is detected against — by the poll, and by main itself, which
   * refuses a write over a file that has moved on since (see `writeNote`).
   */
  const mtimes = useRef(new Map<string, number>())
  /**
   * Notes with a write in flight, which the poll must not mistake for somebody
   * else's — and the body each one carries, which until it lands is newer than
   * anything a read of the file can hand back (see `tabContent`).
   */
  const writing = useRef(new Map<string, { body: string }>())
  const dirtyRef = useRef(false)
  /**
   * Keystrokes typed into the note pane that have not reached the app yet —
   * unsaved work the poll must see. NOT "the editor is open": an open editor
   * with nothing owed has nothing to lose to a change on disk.
   */
  const editingNote = useRef(false)
  /**
   * The writes each note is owed, by path, each on its own timer. One shared
   * timer meant a second note edited within half a second of the first
   * cancelled the first one's save — its last words never reached the disk.
   */
  const saves = useRef(
    new Map<string, { timer: ReturnType<typeof setTimeout> | null; body: string; since: number }>()
  )
  /**
   * Where a renamed note went. A save already on its way, bound to the path it
   * was typed at, would otherwise land on the OLD path after the rename and
   * quietly recreate the file it just left.
   */
  const movedTo = useRef(new Map<string, string>())
  /**
   * A note's identity, which a rename keeps: the path it was first opened at.
   * The editor is keyed on this, so naming a note mid-sentence does not tear
   * the editor down under the caret, taking its undo history with it.
   */
  const noteIds = useRef(new Map<string, string>())
  const noteIdOf = (path: string): string => noteIds.current.get(path) ?? path
  /**
   * A path made new again forgets what it used to be. Naming `untitled.md` frees
   * that name, and the next ⌘N takes it: without this, the new note would
   * inherit the old one's identity (and share its editor, history and all) and
   * every save to it would be redirected into the note that left.
   */
  const freshPath = (path: string): void => {
    movedTo.current.delete(path)
    noteIds.current.set(path, `${path}\u0000${Date.now()}`)
  }
  /**
   * Put a note into WRITE or take it out. Going in starts a new stretch of
   * writing; asking for WRITE while already in it is not one.
   */
  const setWriting = useCallback((path: string, on: boolean): void => {
    const id = noteIds.current.get(path) ?? path
    setWriteOn((was) => {
      if (on) return was[id] ? was : { ...was, [id]: (writeSeq.current += 1) }
      return was[id] ? { ...was, [id]: 0 } : was
    })
  }, [])
  /** Untitled notes being named right now, so one title cannot rename a file twice. */
  const titling = useRef(new Set<string>())

  const searchRef = useRef<HTMLInputElement>(null)
  /** The stream router reads panes without re-subscribing on every keystroke. */
  const panesRef = useRef(panes)
  panesRef.current = panes
  const splitRef = useRef(split)
  splitRef.current = split
  const focusRef = useRef(focus)
  focusRef.current = focus

  /**
   * A conversation you are actually looking at: the ACTIVE tab of a pane that
   * is on screen, in a window that has focus. Everything else is somewhere
   * else, however few clicks away — the other tab, the pane the split is
   * hiding, or this whole window behind another app.
   */
  const watching = useCallback((id: string): boolean => {
    if (!document.hasFocus()) return false
    const on: PaneIndex[] = splitRef.current ? [0, 1] : [focusRef.current]
    return on.some((i) => {
      const pane = panesRef.current[i]
      const t = pane.tabs[pane.active]
      return t?.kind === 'chat' && t.id === id
    })
  }, [])
  const stateRef = useRef<AppState | null>(null)
  /** path → title, for naming a note the wikilink menu just resolved. */
  const noteTitles = useRef(new Map<string, string>())


  /* ---------- one thread, however many paths it is made of ---------- */

  /**
   * The id a thread is KNOWN by — the root of its family. Everything keyed per
   * thread rather than per session goes through here: its name, its star, the
   * row that goes bold. A note path is not a session id and is in no family, so
   * it comes back unchanged.
   */
  /** What family main says each session belongs to. See `rootOf`. */
  const rootsRef = useRef(new Map<string, string>())
  /**
   * Sessions whose transcript carries a name of their own — renamed in the CLI,
   * or named by it. What tells `nameThread` there is nothing left for it to do.
   */
  const ownNames = useRef(new Set<string>())

  /**
   * Paths left mid-answer, by session id. See `Away`. A ref because the stream
   * writes to it many times a second and nothing on screen reads it directly —
   * `awayNow` is the part a seam has to draw, which is only what each of them
   * is doing.
   */
  const away = useRef(new Map<string, Away>())
  const [awayNow, setAwayNow] = useState<Record<string, 'answering' | 'asking'>>({})
  const tellSeams = useCallback(() => {
    const now: Record<string, 'answering' | 'asking'> = {}
    for (const [id, a] of away.current) {
      if (a.pending) now[id] = 'answering'
      else if (a.ask) now[id] = 'asking'
    }
    setAwayNow((was) => {
      const keys = Object.keys(now)
      const same =
        keys.length === Object.keys(was).length && keys.every((k) => was[k] === now[k])
      return same ? was : now
    })
  }, [])

  const rootOf = useCallback(
    (id: string): string => {
      /*
       * Main's answer first. It is the side that knows which transcripts still
       * exist, and it promotes a member whose root has gone — every path of a
       * rootless family becomes a thread of its own. Deriving this here from
       * the records alone would keep pointing at the missing root, and the two
       * sides would disagree the moment a transcript is deleted from under the
       * app: two rail rows, both bold, both opening the same path.
       */
      const known = rootsRef.current.get(id)
      if (known) return known
      const p = stateRef.current?.pathways
      return p ? familyRoot(p, id) : id
    },
    []
  )

  /** Two chat ids are the same thread when they are paths of one family. */
  const sameThread = useCallback(
    (a: string, b: string): boolean => a === b || rootOf(a) === rootOf(b),
    [rootOf]
  )

  /**
   * A thread's paths in the order they came to exist — the one it started as
   * first, then each cut as it was taken. Empty for a thread nobody has forked,
   * which is what keeps the head's meta line quiet in the ordinary case.
   */
  const pathOrder = useCallback(
    (id: string): string[] => {
      const p = stateRef.current?.pathways
      if (!p) return []
      const fam = familyOf(p, id)
      if (fam.length < 2) return []
      const root = familyRoot(p, id)
      return [
        root,
        ...fam
          .filter((x) => x !== root)
          .sort((a, b) => (p[a]?.created ?? 0) - (p[b]?.created ?? 0))
      ]
    },
    []
  )

  /**
   * Which path to actually open for a thread. A family is listed under its root
   * but read on whichever path you were last on, so opening one from the rail
   * returns you to where you were rather than to where it started.
   */
  const pathOf = useCallback(
    (id: string): string => {
      const s = stateRef.current
      if (!s) return id
      const at = s.pathwayActive[familyRoot(s.pathways, id)]
      return at ?? id
    },
    []
  )

  /** Patches one tab by index — a tab, not a pane, is what owns live state. */
  /**
   * The same patch addressed by the tab's own key rather than by where it sits.
   *
   * An index is only true for as long as the strip does not move, and the whole
   * point of an async load is that things happen while it is in flight: close a
   * tab to its left, drag one across, and the reply lands on whichever tab slid
   * into that slot. The key is minted once and never reused, so it cannot.
   */
  const patchTabByKey = useCallback((i: PaneIndex, key: string, patch: Partial<TabState>) => {
    setPanes((prev) => {
      const pane = prev[i]
      const ti = pane.tabs.findIndex((t) => t.key === key)
      if (ti < 0) return prev
      const tabs = pane.tabs.slice()
      tabs[ti] = { ...tabs[ti], ...patch }
      const next = prev.slice() as [PaneState, PaneState]
      next[i] = { ...pane, tabs }
      return next
    })
  }, [])

  const patchTabAt = useCallback((i: PaneIndex, ti: number, patch: Partial<TabState>) => {
    setPanes((prev) => {
      const pane = prev[i]
      if (!pane.tabs[ti]) return prev
      const tabs = pane.tabs.slice()
      tabs[ti] = { ...tabs[ti], ...patch }
      const next = prev.slice() as [PaneState, PaneState]
      next[i] = { ...pane, tabs }
      return next
    })
  }, [])

  const patchTab = useCallback(
    (i: PaneIndex, patch: Partial<TabState>) => patchTabAt(i, panesRef.current[i].active, patch),
    [patchTabAt]
  )

  /**
   * Patches every tab holding one session, across both panes. The same chat can
   * be the active tab of one pane and a background tab of the other, and an
   * event delivered only to the active one leaves the other frozen mid-turn.
   */
  const patchSession = useCallback(
    (sessionId: string, patch: (t: TabState) => Partial<TabState>) => {
      setPanes((prev) => {
        let any = false
        const next = prev.map((pane) => {
          let hit = false
          const tabs = pane.tabs.map((t) => {
            if (t.kind !== 'chat' || t.id !== sessionId) return t
            hit = true
            any = true
            return { ...t, ...patch(t) }
          })
          return hit ? { ...pane, tabs } : pane
        }) as [PaneState, PaneState]
        return any ? next : prev
      })
    },
    []
  )

  /**
   * Drops a chat's process, but only once nothing is still showing it — the
   * same session can be open in both panes, and closing one tab must not
   * silence the other.
   */
  const dropSessions = useCallback((ids: string[], after: [PaneState, PaneState]) => {
    for (const id of ids) {
      const shown = after.some((pane) => pane.tabs.some((t) => t.kind === 'chat' && t.id === id))
      // A turn still being written has not finished with its process merely
      // because nobody is watching it. The whole point of leaving a path
      // running is that it keeps running.
      if (shown || away.current.has(id)) continue
      void window.lanes.close(id)
    }
    // A parked path belongs to a thread. When the last tab of that thread goes
    // — closed, or evicted by the six-tab cap — it goes with it: there is
    // nowhere left to come back to, and its transcript keeps everything it said.
    for (const [id] of away.current) {
      const kin = after.some((pane) =>
        pane.tabs.some((t) => t.kind === 'chat' && sameThread(t.id, id))
      )
      if (kin) continue
      away.current.delete(id)
      void window.lanes.close(id)
    }
    tellSeams()
  }, [sameThread, tellSeams])

  /** Session ids already named, or being named — one attempt per thread. */
  const naming = useRef(new Set<string>())
  /** The chat whose title is being edited in place, if any. */
  const [renaming, setRenaming] = useState<string | null>(null)

  /**
   * Patches every tab showing any PATH of one thread. What names a thread names
   * all of it — the family is one thread with one name — where the live stream
   * addresses exactly one session and must keep doing so.
   */
  const patchThread = useCallback(
    (id: string, patch: (t: TabState) => Partial<TabState>) => {
      setPanes((prev) => {
        let any = false
        const next = prev.map((pane) => {
          let hit = false
          const tabs = pane.tabs.map((t) => {
            if (t.kind !== 'chat' || !sameThread(t.id, id)) return t
            hit = true
            any = true
            return { ...t, ...patch(t) }
          })
          return hit ? { ...pane, tabs } : pane
        }) as [PaneState, PaneState]
        return any ? next : prev
      })
    },
    [sameThread]
  )

  /**
   * A manual rename is the same thing as a generated one — a titleOverride —
   * so it lands in the store the sidebar, the palette and the next launch all
   * already read, and it stops Haiku renaming it later because `nameThread`
   * only fires on a title still reading "New thread".
   *
   * Keyed by the thread rather than the session: one conversation has one name
   * however many paths it has been cut into, and renaming from a path has to
   * rename the thread rather than give that path a private name.
   */
  const renameChat = useCallback(
    (id: string, next: string) => {
      setRenaming(null)
      const title = next.trim()
      if (!title) return
      const root = rootOf(id)
      patchThread(root, () => ({ title, provisional: false }))
      naming.current.add(root)
      setState((prev) =>
        prev ? { ...prev, titleOverrides: { ...prev.titleOverrides, [root]: title } } : prev
      )
      void window.lanes.patchState({
        titleOverrides: { ...(stateRef.current?.titleOverrides ?? {}), [root]: title }
      })
    },
    [patchThread, rootOf]
  )

  /**
   * A thread arrives as "New thread" and, left alone, stays that way: the CLI's
   * own fallback is the first sixty characters of the opening prompt, which is
   * a sentence, not a name. Once a turn finishes, Haiku names it.
   *
   * What counts as unnamed is the THREAD not having a name of its own — no
   * title override, whether Haiku's or a rename by hand — rather than this tab
   * having been born unnamed. Those differ the moment anything interrupts the
   * first turn: a thread whose tab was closed, or that was still working when
   * the app was quit, comes back with `provisional: false` on every later open
   * and used to keep the CLI's opening-line fallback for good. Naming it on the
   * next turn it finishes is how those get their name at last.
   *
   * Best-effort by design — no key, no CLI, a refusal or a slow reply all just
   * leave the tab as it was.
   */
  const nameThread = useCallback(
    async (sessionId: string) => {
      // A thread is named once, under the id it is known by. The turn that
      // earns the name may well finish on a path rather than on the root —
      // after a fork that is where the conversation carries on — so gating on
      // the session would leave a forked thread unnamed for good.
      const root = rootOf(sessionId)
      if (naming.current.has(root)) return
      if (stateRef.current?.titleOverrides?.[root]) return
      /*
       * The CLI names its own threads and writes the name into the transcript.
       * When it has, there is nothing here to improve on and a second model
       * call to say the same thing again is waste — the effect that keeps a
       * tab's name in step with its thread brings that one to the tab. This is
       * the fallback for the threads the CLI never named: a first turn that was
       * interrupted, or quit through.
       */
      if (ownNames.current.has(root) || ownNames.current.has(sessionId)) return
      // The turn that earns a name can finish on a path nobody is looking at,
      // now that a path can be left running — so the conversation is looked for
      // wherever it actually is.
      const tab =
        panesRef.current.flatMap((p) => p.tabs).find((t) => t.kind === 'chat' && t.id === sessionId) ??
        away.current.get(sessionId)
      if (!tab) return
      // Named from the exchange that OPENED the thread, whichever turn we are
      // on now: a name is what the conversation is about, and that was settled
      // by its first question.
      const ask = tab.messages.find((m) => m.role === 'you')
      const reply = tab.messages.find((m) => m.role === 'claude')
      const said = reply ? saidBy(reply) : ''
      if (!ask?.text.trim() || !said) return
      /*
       * Held for the length of the call so two turns landing together cannot
       * both spend one, and RELEASED IF IT COMES BACK EMPTY. A refusal, a
       * timeout or a missing CLI used to mark the thread named-for-good in a
       * set nothing ever cleared, so a thread that failed to be named once
       * stayed unnamed until the app was relaunched.
       */
      naming.current.add(root)
      const title = await window.lanes.title(ask.text, said)
      if (!title) {
        naming.current.delete(root)
        return
      }
      patchThread(root, () => ({ title, provisional: false }))
      // Persisted too, so the sidebar and the next launch agree with the tab.
      setState((prev) =>
        prev ? { ...prev, titleOverrides: { ...prev.titleOverrides, [root]: title } } : prev
      )
      void window.lanes.patchState({
        titleOverrides: { ...(stateRef.current?.titleOverrides ?? {}), [root]: title }
      })
    },
    [patchThread, rootOf]
  )

  /** Patches carrying lanes that main has not answered yet. See `onLanes`. */
  const lanesOnTheWay = useRef(0)
  const patch = useCallback((p: Partial<AppState>) => {
    setState((prev) => (prev ? { ...prev, ...p } : prev))
    if (!('lanes' in p)) {
      void window.lanes.patchState(p)
      return
    }
    lanesOnTheWay.current += 1
    void window.lanes.patchState(p).finally(() => {
      lanesOnTheWay.current -= 1
    })
  }, [])

  /**
   * The split, while it is being dragged. Every frame moves the panes; only the
   * release goes to disk. A `patch` per pointer move put an IPC round trip
   * behind every pixel of a resize, which the state file does not need to hear
   * about until the drag is over.
   */
  const setRatio = useCallback((splitRatio: number, done: boolean) => {
    setState((prev) => (prev ? { ...prev, splitRatio } : prev))
    if (done) void window.lanes.patchState({ splitRatio })
  }, [])


  stateRef.current = state
  rootsRef.current = threadRoots
  ownNames.current = threadNames

  const settingsFor = useCallback(
    (id: string | null): { model: string; effort: EffortId } =>
      (state?.threadSettings ?? {})[id ?? ''] ?? {
        model: state?.defaultModel ?? 'sonnet',
        effort: state?.defaultEffort ?? 'mid'
      },
    [state]
  )

  /**
   * Everything the transport needs for one chat: the thread's own model and
   * effort over the app-wide safety mode and tool restrictions. Built in one
   * place — `startOptions`, shared with a saved prompt's run and with main's
   * scheduler — so a setting cannot reach `send` but miss `configure`, or a run.
   */
  const optionsFor = useCallback(
    (id: string | null, over?: Partial<StartOptions>): StartOptions =>
      startOptions(state, settingsFor(id), { sessionId: id ?? undefined, ...over }),
    [settingsFor, state]
  )

  /* ---------- opening things into tabs ---------- */

  /**
   * What a tab shows, fetched. Everything transient is reset with it: a
   * composer draft belongs to the chat it was typed at, and following it into
   * a replacement would put it in front of the wrong reader.
   */
  const tabContent = useCallback(
    async (kind: TabKind, id: string): Promise<Partial<TabState> | null> => {
      const blank = {
        id,
        fresh: false,
        // Whatever this is, its title came from the transcript or the vault.
        provisional: false,
        pending: null,
        error: null,
        ask: null,
        quote: null,
        composer: '',
        messages: [],
        seams: [],
        context: null
      }
      if (kind === 'chat') {
        const snapshot = await window.lanes.thread(id)
        /*
         * OUR NAME WINS. A title override is what a rename writes and what the
         * namer writes, and it is the answer to "what is this thread called" —
         * the transcript's own title is the CLI's first-line fallback until
         * something better exists.
         *
         * Without this, every path that builds a tab from the transcript threw
         * the name away: reopening a renamed thread, or merely landing on a
         * restored tab, which hydrates through here. The rail kept the name and
         * the tab lost it, so the two disagreed about the same thread — and a
         * name Haiku had just chosen vanished on the next tab switch.
         */
        // Under the thread's own id, not the path's: one conversation, one
        // name, whichever of its paths is on screen.
        const named = stateRef.current?.titleOverrides?.[rootOf(id)]
        /*
         * A path left mid-answer was kept exactly as its pane had it, so coming
         * back is not a re-read: take what you would have been looking at. The
         * transcript is behind by whatever the turn has written since, and it
         * cannot say which half-written answer on disk is the one still
         * arriving — so it is not asked.
         */
        const parked = away.current.get(id)
        if (parked) {
          away.current.delete(id)
          tellSeams()
          const { title, started, ...rest } = parked
          return { ...blank, kind: 'chat', title: named ?? title, started, ...rest }
        }
        return {
          ...blank,
          kind: 'chat',
          title: named ?? snapshot?.title ?? t('New thread'),
          started: snapshot?.started ?? Date.now(),
          messages: snapshot?.messages ?? [],
          seams: snapshot?.seams ?? [],
          context: snapshot?.context ?? null
        }
      }
      if (kind === 'graph') return { ...blank, kind: 'graph', title: t('Graph'), started: Date.now() }
      // A plugin's section: its title from its manifest, or its id until the list is in.
      if (kind === 'plugin') {
        const at = readSectionTabId(id)
        if (!at) return null
        return { ...blank, kind: 'plugin', title: sectionNamed(pluginsRef.current, id) ?? at.section, started: Date.now() }
      }
      if (kind === 'artifact') {
        const [a, notes] = await Promise.all([window.lanes.artifactInfo(id), window.lanes.artifactComments(id)])
        if (!a) return null
        setArtifactCache((prev) => ({ ...prev, [id]: a }))
        if (notes) setArtifactNotes((prev) => ({ ...prev, [id]: notes }))
        return { ...blank, kind: 'artifact', title: a.title, started: a.created }
      }
      const n = await window.lanes.note(id)
      if (!n) return null
      /*
       * WORDS ON THEIR WAY TO THE FILE ARE NEWER THAN THE FILE. Close a note
       * mid-sentence and open it again a moment later — ⇧⌘T, its row, ⌘[ back
       * to it — and its last words are still owed: waiting on the save's timer,
       * or in the write itself. The read comes back without them. Taken, it put
       * the note on screen as it was before them, out of the editor's history;
       * the save then landed where nothing showed it, and the next keystroke
       * saved the old text straight back over it. So whatever is still owed
       * stands in for the body, and the file's mtime is left for that write to
       * record — it is the one that moves it.
       */
      const owed = saves.current.get(id) ?? writing.current.get(id)
      /*
       * And keystrokes still in the note pane — typed into this very note and
       * not handed over yet. The note is on screen, so what the app last had
       * stands, and the mtime stays where it was: moved on to this read, it
       * would call a change from outside that nobody has seen yet "seen", and
       * the next save would go over it without a banner.
       */
      const typing = !owed && editingNote.current && watched.current === id
      const cached = noteCacheRef.current[id]
      if (!owed && !typing) mtimes.current.set(id, n.edited)
      const took = owed
        ? { ...n, body: owed.body, title: cached?.title ?? n.title }
        : typing && cached
          ? { ...n, body: cached.body, title: cached.title }
          : n
      setNoteCache((prev) => ({ ...prev, [id]: took }))
      return { ...blank, kind: 'note', title: took.title, started: n.created }
    },
    [rootOf, tellSeams]
  )

  /**
   * The one way anything opens — sidebar click, wikilink, search hit, note row,
   * `+`. `newTab` is the ⌘-click rule: false replaces the active tab in place
   * and continues its history, true appends a tab of its own.
   */
  /**
   * Where every open lands.
   *
   * The caller's pane argument is advisory and DELIBERATELY IGNORED: panes are
   * role-assigned, so the target follows the kind of the thing being opened.
   * Every caller — rail rows, palette results, wikilinks, backlinks, the empty
   * state's own rows — goes through here, which is why "open" never has to be
   * aimed and a note can never appear where a thread was.
   *
   * Opening a note also forces the split on, because a note has nowhere to go
   * in a single pane.
   */
  const openIn = useCallback(
    async (
      _advisory: PaneIndex,
      kind: TabKind,
      id: string,
      /** `evenGone`: an artifact that is not in the vault still gets its tab, which says so. */
      opts?: { newTab?: boolean; from?: AppState; fresh?: boolean; evenGone?: boolean }
    ) => {
      const target = paneFor(kind)
      // A thread needs the thread pane: the whole window, if the right pane
      // had it, is given back for it.
      if (target === 0) setStage(false)
      /*
       * A thread is LISTED under its root and READ on the path you were last
       * on, and almost every list hands over the root: the palette, the empty
       * pane's rows, a note's chats, a rail row's menu, a dropped row. Resolved
       * here rather than at each of them, because getting it wrong is not a
       * cosmetic miss — `placeTab` would find the family's tab, replace it with
       * the root in place, and report the path it left as closed, which reaps a
       * live process and takes the draft in the composer with it.
       */
      const at = kind === 'chat' ? pathOf(id) : id
      /*
       * A path of this family may be answering in the tab this is about to
       * replace. It is not stopped and it is not lost: parked, so it keeps its
       * process and its page, and hands both back when you return to it.
       */
      if (kind === 'chat') {
        const busy = panesRef.current[paneFor(kind)].tabs.find(
          (t) => t.kind === 'chat' && t.id !== at && (t.pending || t.ask) && sameThread(t.id, at)
        )
        if (busy) {
        away.current.set(busy.id, {
          title: busy.title,
          started: busy.started,
          messages: busy.messages,
          seams: busy.seams,
          pending: busy.pending,
          ask: busy.ask,
          error: busy.error,
          context: busy.context
        })
        tellSeams()
        }
      }
      const content =
        (await tabContent(kind, at)) ??
        (kind === 'artifact' && opts?.evenGone ? { id: at, kind, title: at.slice(at.lastIndexOf('/') + 1), started: Date.now() } : null)
      if (!content) return
      // A note made a moment ago is marked fresh HERE, in the same batch as the
      // tab that shows it — marking it before the read cost a whole render of
      // the window before the note existed on screen.
      setFreshNote((cur) => (kind === 'note' && (opts?.fresh || at === cur) ? at : null))
      // A note opens in READ — except one made a moment ago, which is there to
      // be written in: it opens in WRITE with the caret ready.
      if (kind === 'note' && opts?.fresh) setWriting(at, true)
      setFreshChat((cur) => (kind === 'chat' && at === cur?.id ? cur : null))
      // A note, or an artifact, has nowhere to go in a single pane, so opening
      // one opens the split. Idempotent, and cheaper than reading the value.
      if (target === 1) setSplit(true)
      setFocus(target)

      const { pane, closed } = placeTab(
        panesRef.current[target],
        kind,
        at,
        opts?.newTab ?? false,
        () => ({ ...emptyTab(), ...content }) as TabState,
        sameThread
      )
      const tabs = pane.tabs.slice()
      tabs[pane.active] = {
        ...tabs[pane.active],
        hist: pushHistory(tabs[pane.active].hist, {
          kind,
          id: at,
          title: content.title ?? at
        })
      }
      const placed = { ...pane, tabs }

      setPanes((prev) => {
        const next = prev.slice() as [PaneState, PaneState]
        next[target] = placed
        dropSessions(closed, next)
        return next
      })

      if (kind !== 'chat') return
      const base = opts?.from ?? state
      if (base) {
        // Remembered as the thread, not the path: a trail that listed three
        // paths of one conversation as three separate visits would push
        // everything else out of a list meant to say where you have been.
        const seen = rootOf(id)
        const visited = [seen, ...base.visited.filter((v) => v !== seen)].slice(0, 50)
        if (opts?.from) setState({ ...opts.from, visited })
        patch({ visited })
      }
    },
    [tabContent, dropSessions, patch, state, sameThread, rootOf, pathOf, tellSeams, setWriting]
  )

  /** The common case, kept short because most callers only ever open a chat. */
  const openThread = useCallback(
    (id: string, target: PaneIndex, opts?: { newTab?: boolean; from?: AppState }) =>
      openIn(target, 'chat', id, opts),
    [openIn]
  )

  /**
   * "Edits save as you type", debounced — a write per keystroke would hammer
   * the Dropbox mount for no benefit.
   */
  /**
   * What each note said before each change made in this app, so ⌘Z can put it
   * back. Per note path, in memory, and bounded: this is the session's editing
   * history rather than a document format, and a note edited elsewhere between
   * launches has a past this app never saw.
   */
  const noteHist = useRef<Record<string, { past: string[]; future: string[] }>>({})
  const HIST_DEPTH = 80
  /** And no more than this much text held for it, per note. */
  const HIST_BYTES = 24_000_000

  /**
   * Writes a note. `remember` is what separates an edit from an undo: an edit
   * pushes what the note said onto the past and forks the timeline, an undo is
   * already moving through that history and must not record itself as a step.
   */
  const putNote = useCallback((typedAt: string, body: string, remember: boolean) => {
    let path = typedAt
    for (let i = 0; i < 8 && movedTo.current.has(path); i += 1) path = movedTo.current.get(path) ?? path
    if (remember) {
      const before = noteCacheRef.current[path]?.body
      if (before !== undefined && before !== body) {
        const h = (noteHist.current[path] ??= { past: [], future: [] })
        h.past = [...h.past, before].slice(-HIST_DEPTH)
        // Bounded by size as well as by count. Every step is the whole note,
        // and eighty copies of a note a few MB long is a quarter of a
        // gigabyte held for an undo the editor's own history already gives.
        let bytes = 0
        for (let i = h.past.length - 1; i >= 0; i -= 1) {
          bytes += h.past[i].length
          if (bytes > HIST_BYTES) {
            h.past = h.past.slice(i + 1)
            break
          }
        }
        h.future = []
      }
    }
    dirtyRef.current = true
    /*
     * The title follows the `# ` line AS YOU TYPE IT — main reads it the same
     * way — so the tab and the rail name the note by what it is called now,
     * not by what it was called when it was opened.
     */
    const was = noteCacheRef.current[path]
    // Main's rule exactly: the first `#` line decides, and an EMPTY one — a
    // note not named yet — falls back to the filename. `\s` would run on past
    // the end of `# ` and take the first line of the body for a title.
    const h1 = /^#(?:[^\S\n]+(.*))?$/m.exec(body)?.[1]?.trim()
    // A note nobody named is called by its first line of writing — main's rule,
    // shared, so the tab and the rail agree with the index as you type.
    const title =
      h1 ||
      (UNTITLED.test(path)
        ? firstWords(body) || t('Untitled')
        : (path.split('/').pop() ?? path).replace(/\.md$/, '').replace(/[-_]/g, ' '))
    setNoteCache((prev) => (prev[path] ? { ...prev, [path]: { ...prev[path], body, title } } : prev))
    if (was && was.title !== title) {
      setPanes(
        (prev) =>
          prev.map((pane) => ({
            ...pane,
            tabs: pane.tabs.map((t) => (t.kind === 'note' && t.id === path ? { ...t, title } : t))
          })) as [PaneState, PaneState]
      )
      setAllNotes((prev) => prev.map((n) => (n.path === path ? { ...n, title } : n)))
    }
    const held = saves.current.get(path)
    if (held?.timer) clearTimeout(held.timer)
    // Held while the note is in conflict: the person is choosing which version
    // stands, and writing on a timer would choose for them.
    if (conflictRef.current.has(path)) {
      saves.current.set(path, { body, timer: null, since: held?.since ?? Date.now() })
      return
    }
    /*
     * A pause of half a second, but never more than three from the first
     * unsaved keystroke. A pure debounce never fires while you keep typing, and
     * a long stretch of writing would sit in memory until you stopped.
     */
    const since = held?.since ?? Date.now()
    const wait = Math.max(0, Math.min(500, since + 3000 - Date.now()))
    saves.current.set(path, { body, since, timer: setTimeout(() => void flushSave(path), wait) })
  }, [])

  /*
   * THE LAST WORDS BEFORE THE WINDOW GOES. Typing reaches the disk on timers —
   * the editor's, the pane's, this one's — and quitting, or closing the window,
   * tears all three down with the renderer. Up to a second of writing went with
   * them. So on the way out every note pane settles what it holds (synchronous
   * event, handled before this continues), and every note still owed a write
   * gets it synchronously, before the page is allowed to go.
   */
  useEffect(() => {
    const leave = (): void => {
      window.dispatchEvent(new Event('lanes:settle'))
      for (const [path, held] of saves.current) {
        if (held.timer) clearTimeout(held.timer)
        // A note still in conflict is not written over the version that caused
        // it, and not dropped either: what was on screen goes to a copy beside
        // it, the way Dropbox keeps both when two machines disagree.
        const conflicted = conflictRef.current.has(path)
        const to = conflicted ? path.replace(/\.md$/, ' (conflicted copy).md') : path
        // With the mtime it was last seen at: a change nobody has seen yet —
        // Claude's, since the last poll — is kept, and these words go beside it.
        // `pending`: a save of it still on its way back, whose mtime main has and
        // the app does not yet.
        window.lanes.noteWriteSync(to, held.body, conflicted ? undefined : mtimes.current.get(path), writing.current.has(path))
      }
      saves.current.clear()
      dirtyRef.current = false
    }
    window.addEventListener('beforeunload', leave)
    return () => window.removeEventListener('beforeunload', leave)
  }, [])

  /** Notes being renamed or moved right now: their saves wait for the new path (see `flushSave`). */
  const relocating = useRef(new Set<string>())
  /** Each note's write on its way, so the next one waits for it rather than racing it. */
  const flights = useRef(new Map<string, Promise<void>>())
  /** Where a note is now, through the renames and moves the app has heard of. */
  const followPath = (path: string): string => {
    let at = path
    for (let i = 0; i < 8 && movedTo.current.has(at); i += 1) at = movedTo.current.get(at) ?? at
    return at
  }

  /**
   * Write what a note is owed now, rather than when its timer runs out.
   *
   * ONE WRITE OF A NOTE AT A TIME. A write sent while the note's last one was
   * still on its way carried the mtime from before that one, and main — seeing
   * the file had moved on since — refused it as a conflict: the app's own save
   * taken for somebody else's, a banner, and every save after it held. So a
   * write waits for the one before it, and goes with the mtime that one left.
   *
   * And NOT WHILE THE NOTE IS MOVING. A save sent while a rename was on its way
   * went to where the note had been — main made the file again there, a stray
   * copy with the first sentences in it, while the renamed note went on without
   * them. Held instead, it is handed to the new path when the rename lands (see
   * `notePathChanged`), or sent where it was going if the rename does not.
   *
   * Nor while the note is in conflict, unless it is "Keep mine" choosing:
   * writing then would choose for the person.
   */
  const flushSave = useCallback((path: string, force = false): Promise<void> => {
    const now = async (): Promise<void> => {
      const held = saves.current.get(path)
      if (!held) return
      if (held.timer) clearTimeout(held.timer)
      if (relocating.current.has(path) || (conflictRef.current.has(path) && !force)) {
        saves.current.set(path, { ...held, timer: null })
        return
      }
      saves.current.delete(path)
      writing.current.set(path, held)
      const r = await window.lanes
        .noteWrite(path, held.body, force ? undefined : mtimes.current.get(path))
        .catch((err: unknown) => ({ ok: false as const, reason: String(err), edited: undefined, path: undefined }))
      // Only this write's own mark: a newer write of the note can have gone out
      // behind it while it was on its way, and that one is still in flight.
      if (writing.current.get(path) === held) writing.current.delete(path)
      // Where the note is now: it may have been renamed while this was on its
      // way, and main then wrote it there (see `movedAway` in main).
      const at = followPath(r.path ?? path)
      // A newer body queued while this one was in flight is the one that counts;
      // an older one is never put back over it.
      const again = (entry: { body: string; since: number; timer: ReturnType<typeof setTimeout> | null }): void => {
        if (!saves.current.has(at)) saves.current.set(at, entry)
      }
      if (r.ok) {
        if (r.edited) mtimes.current.set(at, r.edited)
        // Main wrote other words than these: a rename's rewrite of a link or a
        // heading, made again in words sent from before it (`rewrites` in
        // main). Taken up as a change from outside is, once nothing newer is
        // on its way — the editor holding words of its own passes it by, and
        // main makes the same rewrite in those.
        if (r.merged !== undefined && !saves.current.has(at) && !writing.current.has(at)) {
          const merged = r.merged
          setNoteCache((prev) => (prev[at] ? { ...prev, [at]: { ...prev[at], body: merged } } : prev))
        }
        setSaveTrouble((was) => {
          if (!(path in was)) return was
          const { [path]: _gone, ...rest } = was
          return rest
        })
      } else if (r.reason === 'conflict') {
        // Refused, not failed: the file moved on under this write. Held, untimed,
        // until the person chooses which version stands.
        again({ body: held.body, since: held.since, timer: null })
        markConflict(at)
      } else {
        again({ body: held.body, since: Date.now(), timer: setTimeout(() => void flushSave(at), 2000) })
        setSaveTrouble((was) => ({ ...was, [at]: t('not saved yet — trying again') }))
      }
      dirtyRef.current = saves.current.size > 0
    }
    const run = (flights.current.get(path) ?? Promise.resolve()).then(now)
    flights.current.set(path, run)
    void run.finally(() => {
      if (flights.current.get(path) === run) flights.current.delete(path)
    })
    return run
  }, [])

  const saveNote = useCallback(
    (path: string, body: string) => putNote(path, body, true),
    [putNote]
  )

  /**
   * ⌘Z and ⇧⌘Z on the note you are looking at. Returns false when there is
   * nothing to step to, so the keymap can leave the event alone rather than
   * swallowing it into nothing.
   */
  const stepNote = useCallback(
    (redo: boolean): boolean => {
      const t = activeTab(panesRef.current[focus])
      if (!t || t.kind !== 'note') return false
      const h = noteHist.current[t.id]
      if (!h) return false
      const from = redo ? h.future : h.past
      const to = redo ? h.past : h.future
      const body = from[from.length - 1]
      if (body === undefined) return false
      const now = noteCacheRef.current[t.id]?.body
      if (now === undefined) return false
      from.pop()
      to.push(now)
      putNote(t.id, body, false)
      return true
    },
    [focus, putNote]
  )

  /** The pane you are looking at — the focused one of two, or the only one. */
  const targetPane = useCallback((): PaneIndex => focus, [focus])

  /**
   * Take the version on disk and drop the local edits. Shared by the pane's
   * conflict banner and anything else showing the note, so the two cannot come
   * what "reload" does.
   */
  const reloadNote = useCallback((path: string) => {
    const held = saves.current.get(path)
    if (held) {
      if (held.timer) clearTimeout(held.timer)
      saves.current.delete(path)
    }
    dirtyRef.current = saves.current.size > 0
    clearConflict(path)
    void window.lanes.note(path).then((fresh) => {
      if (!fresh) return
      mtimes.current.set(fresh.path, fresh.edited)
      setNoteCache((prev) => ({ ...prev, [fresh.path]: fresh }))
    })
  }, [])

  /**
   * The other answer to a conflict: what is on screen stands, and goes over
   * whatever changed on disk. Everything the pane still holds is handed over
   * first, so what is written is what you see.
   */
  const keepMine = useCallback(
    (path: string) => {
      clearConflict(path)
      window.dispatchEvent(new Event('lanes:settle'))
      void flushSave(path, true)
    },
    [flushSave]
  )

  /**
   * Makes a note and opens it. Shared by the navigator's field and the top
   * bar's menu — two places that ask for the same thing, and would otherwise
   * be two chances to disagree about where it lands.
   */
  const createNote = useCallback(
    async (name: string, into: string): Promise<string | null> => {
      const res = await window.lanes.noteCreate(name, into)
      if (!res.ok || !res.path) return res.reason ?? t('could not create it')
      freshPath(res.path)
      // A blank tab is a question — "which note?" — so a note made from one is
      // its answer and takes its place, rather than leaving the question open
      // in the strip beside it.
      const onBlank = isBlank(activeTab(panesRef.current[1]))
      await openIn(targetPane(), 'note', res.path, { newTab: !onBlank, fresh: true })
      // AFTER it is open, never before, and at low priority. The list is for
      // the rail; awaiting it first made every new note wait on it — and it
      // used to mean a rebuild of the whole vault's index before the note
      // could appear.
      void window.lanes.notesList().then((n) => startTransition(() => setAllNotes(n)))
      return null
    },
    [openIn, targetPane]
  )

  /**
   * A NOTE, NOW — with no name asked for.
   *
   * ⌘N is for a thought you want down before it goes, and "what shall we call
   * it" is the question that loses it. So the note is made at once as
   * `untitled.md` (then `-2`, `-3`…), opened with the caret in its title, and
   * named by what you type there — or not at all: ↵ with nothing typed goes
   * straight to the words. The file takes the title as its name when the
   * title is settled. See `commitNoteTitle`.
   *
   * The caret leaves where it was on the keystroke, not when the note lands.
   * Until the note was on screen the caret stayed in whatever you left — the
   * note you were writing, as often as not — and the letters typed straight
   * after ⌘N went into that one and were saved there. They are held instead,
   * and typed into the new note's title once it takes the caret. See
   * `lib/typeAhead.ts`.
   */
  const makeUntitled = useCallback(async (): Promise<void> => {
    const typed = holdTyping()
    const res = await window.lanes.noteCreateUntitled(newNoteHome(stateRef.current))
    if (!res.ok || !res.path) {
      giveTypingBack(typed)
      return
    }
    freshPath(res.path)
    const onBlank = isBlank(activeTab(panesRef.current[1]))
    await openIn(targetPane(), 'note', res.path, { newTab: !onBlank, fresh: true })
    void window.lanes.notesList().then((n) => startTransition(() => setAllNotes(n)))
  }, [openIn, targetPane])

  /**
   * A note's path changed under us — renamed, or moved. Everything that names
   * it by path has to follow: the tabs showing it, the note cache, the marks,
   * the attachments and the overrides. A note is its path here, so a move is a
   * rename of the one thing every other structure keys on.
   */
  const notePathChanged = useCallback((from: string, to: string, edited?: number) => {
    if (from === to) return
    movedTo.current.set(from, to)
    // The new path is a live note now: nothing addressed to it is to be sent
    // on anywhere else, whatever an earlier move once left pointing from it.
    movedTo.current.delete(to)
    // The mtime the move left the file with — a rename writes the heading, and
    // moves it — or, from a main that does not say, the one it had before.
    const known = edited ?? mtimes.current.get(from)
    if (known !== undefined) mtimes.current.set(to, known)
    if (conflictRef.current.has(from)) {
      clearConflict(from)
      markConflict(to)
    }
    noteIds.current.set(to, noteIds.current.get(from) ?? from)
    // The old path gets an identity of its own, never this note's: whatever
    // appears there next — made here, or written by Claude — is a different
    // note and must not be handed this one's editor.
    noteIds.current.set(from, `${from}\u0000moved${Date.now()}`)
    // The redirect is for saves already on their way, which are sub-second. It
    // is not a standing alias: the old path belongs to whatever is made there
    // next, and `freshPath` clears it the moment that happens.
    setTimeout(() => {
      if (movedTo.current.get(from) === to) movedTo.current.delete(from)
    }, 15000)
    // A write still owed under the old path goes to the new one.
    const owedHere = saves.current.get(from)
    if (owedHere) {
      saves.current.delete(from)
      if (owedHere.timer) clearTimeout(owedHere.timer)
      saves.current.set(to, {
        body: owedHere.body,
        since: owedHere.since,
        timer: conflictRef.current.has(to) ? null : setTimeout(() => void flushSave(to), 500)
      })
    }
    setPanes((prev) => {
      const next = prev.map((pane) => ({
        ...pane,
        tabs: pane.tabs.map((t) => (t.kind === 'note' && t.id === from ? { ...t, id: to } : t))
      })) as [PaneState, PaneState]
      return next
    })
    setNoteCache((prev) => {
      const held = prev[from]
      if (!held) return prev
      const { [from]: _gone, ...rest } = prev
      return { ...rest, [to]: { ...held, path: to } }
    })
    /*
     * And then the note itself, read back from where it now is. The id swap
     * above is instant and enough to keep the tab pointing at a real file, but
     * a note's TITLE and FOLDER are facts about its new path — the tab strip
     * and the head both state them, and both would otherwise go on saying what
     * the note used to be called and where it used to live.
     */
    void window.lanes.note(to).then((fresh) => {
      if (!fresh) return
      /*
       * The body from disk carries what the move itself wrote — a renamed
       * note's new heading — so it is taken, EXCEPT when words typed here are
       * still on their way to disk: naming an untitled note happens while you
       * are already writing its first line, and the file read back is then a
       * keystroke or two behind the page.
       */
      const ahead = saves.current.has(to) || writing.current.has(to) || editingNote.current
      setNoteCache((prev) => ({
        ...prev,
        [to]: ahead && prev[to] ? { ...fresh, body: prev[to].body, title: prev[to].title } : fresh
      }))
      mtimes.current.set(to, fresh.edited)
      setPanes(
        (prev) =>
          prev.map((pane) => ({
            ...pane,
            tabs: pane.tabs.map((t) =>
              t.kind === 'note' && t.id === to ? { ...t, title: fresh.title } : t
            )
          })) as [PaneState, PaneState]
      )
    })
    setState((prev) => {
      if (!prev) return prev
      const marks = prev.marks.map((m) => (m === from ? to : m))
      const attachments = Object.fromEntries(
        Object.entries(prev.attachments).map(([k, v]) => [k, v === from ? to : v])
      )
      const patched = { marks, attachments }
      void window.lanes.patchState(patched)
      return { ...prev, ...patched }
    })
    void window.lanes.notesList().then(setAllNotes)
    setIndexVersion((v) => v + 1)
  }, [])

  /**
   * A title settled in the head of an UNTITLED note: the file takes it as its
   * name. Everything typed so far goes to disk first — the rename moves the
   * file, and a save still in flight would otherwise arrive after it.
   *
   * Only for `untitled.md` and its numbered siblings. A note that already has a
   * name keeps its filename when its title is edited, exactly as editing the
   * `# ` line always has; renaming one is the tab's Rename, which says so.
   */
  /**
   * The notes a rename rewrote the links in, read again — the ones on screen or
   * kept, and only those with nothing of their own on its way: a word typed
   * into one is sent as it stands, and main makes the same rewrite in it
   * (`rewrites` in main), handing back what it wrote. Left alone, an open note
   * went on saying `[[alpha]]` over a file that says `[[beta]]`, and its next
   * save raised a conflict with nobody but the app on the other side.
   */
  const refreshRelinked = (paths: string[] | undefined): void => {
    for (const p of paths ?? []) {
      if (!noteCacheRef.current[p] || saves.current.has(p) || writing.current.has(p)) continue
      void window.lanes.note(p).then((fresh) => {
        if (!fresh || saves.current.has(p) || writing.current.has(p)) return
        flushSync(() => setNoteCache((prev) => (prev[p] ? { ...prev, [p]: fresh } : prev)))
        mtimes.current.set(p, fresh.edited)
      })
    }
  }

  const commitNoteTitle = useCallback(
    async (path: string, text: string): Promise<void> => {
      const name = text.trim()
      if (!name || !/(^|\/)untitled(-\d+)?\.md$/.test(path) || titling.current.has(path)) return
      // Not while the note is in conflict: the rename writes its heading over a
      // file that has moved on, and the held words would follow it there.
      if (conflictRef.current.has(path)) return
      titling.current.add(path)
      try {
        await flushSave(path)
        if (conflictRef.current.has(path)) return
        relocating.current.add(path)
        const res = await window.lanes.noteRename(path, name, true)
        if (res.ok && res.path) notePathChanged(path, res.path, res.edited)
        if (res.ok) refreshRelinked(res.relinkedPaths)
      } finally {
        titling.current.delete(path)
        relocating.current.delete(path)
        // A rename that did not happen: what was held for it goes where it was going.
        if (saves.current.has(path)) void flushSave(path)
      }
    },
    [flushSave, notePathChanged]
  )

  /*
   * Before a note moves, everything typed into it goes to disk. A rename
   * rewrites the note's heading ON DISK; a save still owed from before it, sent
   * after it, would carry the old heading — and put it back. So the pane hands
   * over what it holds (the same synchronous settle the window uses on its way
   * out), the note's write goes now, and only then is the file moved.
   */
  const settleNote = useCallback(
    async (path: string): Promise<void> => {
      window.dispatchEvent(new Event('lanes:settle'))
      await flushSave(path)
    },
    [flushSave]
  )

  /**
   * A rename or a move, with the note held still around it: settled to disk
   * first, refused while it is in conflict — the move writes over a file that
   * has moved on, and the held words would follow it there — and its saves held
   * while the move is on its way, so none of them goes to where it was.
   */
  const relocateNote = useCallback(
    async (
      path: string,
      move: () => Promise<{ ok: boolean; path?: string; reason?: string; relinked?: number; relinkedPaths?: string[]; edited?: number }>
    ): Promise<{ ok: boolean; path?: string; reason?: string; relinked?: number; relinkedPaths?: string[]; edited?: number }> => {
      const busy = { ok: false, reason: t('this note changed on disk — choose which version stands first') }
      if (conflictRef.current.has(path)) return busy
      await settleNote(path)
      if (conflictRef.current.has(path)) return busy
      relocating.current.add(path)
      try {
        const res = await move()
        if (res.ok && res.path) notePathChanged(path, res.path, res.edited)
        if (res.ok) refreshRelinked(res.relinkedPaths)
        return res
      } finally {
        relocating.current.delete(path)
        if (saves.current.has(path)) void flushSave(path)
      }
    },
    [flushSave, notePathChanged, settleNote]
  )

  const renameNoteTo = useCallback(
    (path: string, name: string) => relocateNote(path, () => window.lanes.noteRename(path, name)),
    [relocateNote]
  )

  const moveNoteTo = useCallback(
    (path: string, folder: string) => relocateNote(path, () => window.lanes.noteMove(path, folder)),
    [relocateNote]
  )

  /**
   * To the system Trash, and the tabs showing it close. Recoverable in the
   * Finder, which is why this is a menu item and not a modal: the app's own
   * confirmation would be asking about something macOS can already undo.
   */
  const trashNoteAt = useCallback(
    async (path: string) => {
      // What is owed to the note goes with it. Left on its timer, the save
      // fired after the trash, found no file and made it again — the note you
      // had just thrown away, back. Put back if the trash does not happen.
      // Settled first: words still held by the editor and the pane come to the
      // app now, to be dropped with the rest — left there, they were handed
      // over when the tab closed, after the trash, and saved.
      window.dispatchEvent(new Event('lanes:settle'))
      const owedHere = saves.current.get(path)
      if (owedHere?.timer) clearTimeout(owedHere.timer)
      saves.current.delete(path)
      const res = await window.lanes.noteTrash(path)
      if (!res.ok) {
        if (owedHere) saves.current.set(path, { ...owedHere, timer: setTimeout(() => void flushSave(path), 500) })
        return res
      }
      clearConflict(path)
      dirtyRef.current = saves.current.size > 0
      setPanes((prev) => {
        const next = prev.map((pane) => {
          const tabs = pane.tabs.filter((t) => !(t.kind === 'note' && t.id === path))
          return {
            tabs,
            active: Math.max(0, Math.min(pane.active, tabs.length - 1))
          }
        }) as [PaneState, PaneState]
        return next
      })
      setNoteCache((prev) => {
        const { [path]: _gone, ...rest } = prev
        return rest
      })
      setState((prev) =>
        prev ? { ...prev, marks: prev.marks.filter((m) => m !== path) } : prev
      )
      void window.lanes.notesList().then(setAllNotes)
      setIndexVersion((v) => v + 1)
      return res
    },
    [flushSave]
  )

  /**
   * Fork a chat at a message, and optionally ask it again.
   *
   * The page FOLDS. A session is its transcript, so the fork is still a
   * truncated copy under a new id — nothing is edited, nothing is lost, and the
   * conversation it was cut from is untouched — but the copy is a path of this
   * thread rather than a thread of its own, so it opens in the tab you are
   * already in. Everything below the cut slides away: it belongs to the other
   * path now, and the seam at the foot of the page says so and takes you back.
   *
   * No new tab, no `Fork · ` name, no second row in the rail. One conversation
   * that happens to have gone two ways is one thread, and the strip is for the
   * things you are holding open, not for the shape of any one of them.
   */
  const branchFrom = useCallback(
    async (
      i: PaneIndex,
      atMessage: number,
      mode: 'fork' | 'edit' | 'again',
      /** The thread as just read from disk, when it can have moved since the pane last drew it. */
      fresher?: Message[]
    ) => {
      const pane = panesRef.current[i]
      const ti = pane.active
      const from = pane.tabs[ti]
      if (!from || from.kind !== 'chat') return
      const list = fresher ?? from.messages
      // What this side believes sits there, so main can refuse an index that
      // has come to mean a different turn than the one under the click.
      const m = list[atMessage]
      const expect = m
        ? { role: m.role, preview: m.text.slice(0, 60), total: list.length }
        : undefined
      // A fork keeps the answer it was taken under. An edit drops the question,
      // which is what leaves it unasked so it can be put differently — and a
      // resend cuts in exactly the same place, for exactly the same reason. The
      // difference between those two is only what happens to the words next.
      const res = await window.lanes.fork(from.id, atMessage, mode === 'fork', expect)
      if (!res.ok) {
        patchTab(i, { error: t(FORK_REFUSED[res.reason]) })
        return
      }
      const id = res.at.id

      // Main has already written the kinship, and everything the new path
      // inherits from the one it was cut out of, so those maps come back from
      // there rather than being rebuilt here. Only the ones it touched are
      // taken: swapping the whole state in would undo anything this side set in
      // the milliseconds the fork was in flight.
      setState((prev) =>
        prev
          ? {
              ...prev,
              pathways: res.state.pathways,
              pathwayActive: res.state.pathwayActive,
              threadSettings: res.state.threadSettings,
              attachments: res.state.attachments,
              laneOverrides: res.state.laneOverrides
            }
          : prev
      )

      // Read from what main just returned, not from `stateRef`: that is only
      // reassigned on the next render, so it still has the kinship this fork
      // created missing — and the path would come up wearing the transcript's
      // own first-line fallback instead of the thread's name.
      const root = familyRoot(res.state.pathways, id)
      const title = res.state.titleOverrides[root] ?? from.title

      /*
       * THE WHOLE TURN, not just its text: what you typed, the images that went
       * with it, and the note you were quoting. The re-send that once lived
       * here took only the words and dropped the rest without saying so, which
       * is what made it worth replacing — so both verbs that reach for a turn
       * again now read it from one place.
       */
      const turn = m
        ? {
            text: m.source ?? m.text,
            images: m.blocks
              .filter((b): b is ImageBlock => b.kind === 'image')
              .map((b) => ({ mediaType: b.mediaType, data: b.data, name: b.name })),
            quote: (() => {
              const q = m.blocks.find((b) => b.kind === 'quote')
              return q ? { label: q.label, text: q.text } : null
            })()
          }
        : null

      /*
       * An edit hands your words back rather than sending them for you: the
       * point of asking DIFFERENTLY is to change them first, so they land in
       * the composer unsent.
       *
       * A resend is the other half of that, and takes the other branch on
       * purpose. Its words are already what you meant, so they go as they are —
       * and whatever draft was in the composer is left exactly where it was,
       * because resending an old turn is not a reason to throw away a new one.
       */
      const again =
        mode === 'edit' && turn
          ? { composer: turn.text, images: turn.images, quote: turn.quote }
          : { composer: from.composer, images: from.images, quote: from.quote }

      const content = await tabContent('chat', id)
      if (!content) return
      setPanes((prev) => {
        const next = prev.slice() as [PaneState, PaneState]
        const tabs = next[i].tabs.slice()
        if (!tabs[ti]) return prev
        tabs[ti] = {
          ...tabs[ti],
          ...content,
          ...again,
          title,
          provisional: false,
          hydrated: true,
          hist: pushHistory(tabs[ti].hist, { kind: 'chat', id, title })
        }
        next[i] = { ...next[i], tabs }
        // The path we cut from is no longer on screen anywhere, so its process
        // has nothing left to talk to. The seam resumes it if you go back.
        dropSessions([from.id], next)
        return next
      })
      setFocus(i)
      // The composer takes the caret, the same way a new thread's does — the
      // words are already in it and waiting to be changed.
      if (mode === 'edit') setFreshChat((was) => ({ id, n: (was?.n ?? 0) + 1 }))

      /*
       * A RESEND SENDS ITSELF — and has to name its model rather than ask for it.
       *
       * `optionsFor` reads a thread's model and effort out of `state`, and this
       * path was created milliseconds ago: its settings are in the `setState`
       * above, which has not been committed to the `state` this closure closed
       * over. Asking by id would find nothing there and fall back to the app
       * defaults — so a thread you had put on Opus would quietly answer in the
       * default model, on the one turn you asked it to try again. Main has just
       * handed back the record it wrote; that is the copy to read.
       *
       * The guard is `send`'s own: a turn with neither words nor pictures is
       * not a message, and there is nothing to ask twice.
       */
      if (mode === 'again' && turn && (turn.text.trim() || turn.images.length)) {
        const cfg = res.state.threadSettings[id] ?? settingsFor(from.id)
        void window.lanes.send(
          optionsFor(id, { fresh: false, model: cfg.model, effort: cfg.effort }),
          turn.text,
          turn.quote ?? undefined,
          turn.images.length ? turn.images : undefined
        )
      }
    },
    [dropSessions, tabContent, patchTab, optionsFor, settingsFor]
  )

  /**
   * Step to another path of the thread this pane is on.
   *
   * The tab does not move and is not replaced — it changes which session it is
   * showing, in place, keeping its key and its history. That is the whole of
   * the mechanism: `tab.id` has always been "the session the composer talks
   * to", so the composer, the stream routing, the context meter and the ask bar
   * all follow without being told.
   *
   * Refused while a turn is running. One live turn per thread is the rule for
   * now: interrupt, or wait. It keeps every event routed to a tab that is
   * actually on screen, which is what the stream layer already assumes.
   */
  /**
   * The seams a pane is drawing were worked out in main when it read the
   * transcript — the labels come out of the SIBLING files, so they are main's
   * answer to give. A change to the FAMILY leaves them describing a thread that
   * has moved on, and nothing else re-reads them: naming a path or letting one
   * go is not a navigation, so no tab re-hydrates on its own.
   */
  const reseam = useCallback(async () => {
    for (const i of [0, 1] as PaneIndex[]) {
      const pane = panesRef.current[i]
      const tab = activeTab(pane)
      if (!tab || tab.kind !== 'chat' || tab.fresh) continue
      const snap = await window.lanes.thread(tab.id)
      if (snap) patchTabAt(i, pane.active, { seams: snap.seams })
    }
    // A path you walked away from draws seams too — it is simply not on screen
    // to draw them yet. Its record froze at the moment you left, so a sibling
    // renamed or let go since would still be named on it when you came back.
    // Fixed here rather than on the way back, so returning stays immediate.
    for (const id of [...away.current.keys()]) {
      const snap = await window.lanes.thread(id)
      // Re-read: the stream may have moved this record on while we were asking,
      // and it may have been returned to and dropped altogether.
      const now = away.current.get(id)
      if (snap && now) away.current.set(id, { ...now, seams: snap.seams })
    }
  }, [patchTabAt])

  const goPath = useCallback(
    async (i: PaneIndex, id: string) => {
      const pane = panesRef.current[i]
      const ti = pane.active
      const was = pane.tabs[ti]
      if (!was || was.kind !== 'chat' || was.id === id) return
      // Answering, or stopped with a question of its own: leave it running, and
      // keep the page it had. Both roads at once is the point of a fork, and a
      // turn you walked away from is exactly the one worth walking back to.
      if (was.pending || was.ask) {
        away.current.set(was.id, {
          title: was.title,
          started: was.started,
          messages: was.messages,
          seams: was.seams,
          pending: was.pending,
          ask: was.ask,
          error: was.error,
          context: was.context
        })
        tellSeams()
      }
      // Asked for directly, because `tabContent` hands back a usable empty shell
      // for a chat that does not exist — which would replace the page the reader
      // is on with a blank thread. A path can be gone for ordinary reasons: a
      // seam drawn a moment before it was let go, a transcript deleted from
      // under the app. Stay put, and re-read what the seams should say.
      const snap = await window.lanes.thread(id)
      if (!snap) {
        // Not leaving after all, so take the parked copy back. Nothing is lost
        // with it: every event that reached the record reached the tab too.
        if (away.current.delete(was.id)) tellSeams()
        void reseam()
        return
      }
      const content = await tabContent('chat', id)
      if (!content) {
        if (away.current.delete(was.id)) tellSeams()
        return
      }

      setPanes((prev) => {
        const next = prev.slice() as [PaneState, PaneState]
        const tabs = next[i].tabs.slice()
        // A half-written message, a quote waiting above it and the images in
        // the tray all belong to the TAB you set them down in, not to the path
        // that happened to be showing when you did.
        tabs[ti] = {
          ...tabs[ti],
          ...content,
          composer: was.composer,
          quote: was.quote,
          images: was.images,
          hydrated: true,
          hist: pushHistory(was.hist, { kind: 'chat', id, title: content.title ?? id })
        }
        next[i] = { ...next[i], tabs }
        // Nothing shows the path we just left, so its process has nothing left
        // to talk to. A switch back resumes it from its transcript.
        dropSessions([was.id], next)
        return next
      })
      setFocus(i)

      // Where this thread is read from now on, until it is told otherwise.
      const root = rootOf(id)
      patch({ pathwayActive: { ...(stateRef.current?.pathwayActive ?? {}), [root]: id } })
    },
    [tabContent, dropSessions, patch, rootOf, reseam, tellSeams]
  )

  /**
   * Naming a path.
   *
   * A path's name is a convenience over its opening words, and it is kept apart
   * from both the kinship record and `titleOverrides`. Not the kinship, because
   * a family's FIRST path has no such record — it is the thread's own session —
   * and a name it alone could not be given would be an asymmetry with nothing
   * behind it. Not `titleOverrides`, because that answers a different question:
   * a thread has one name however many ways it went.
   */
  const namePath = useCallback(
    async (id: string, next: string) => {
      const had = stateRef.current?.pathwayLabels
      if (!had) return
      const label = next.trim()
      // Emptying the field is how a path goes back to being called by its own
      // opening words, so this removes a name as well as setting one — a stored
      // empty string would read as a path called nothing.
      const { [id]: _was, ...rest } = had
      const pathwayLabels = label ? { ...had, [id]: label } : rest
      setState((prev) => (prev ? { ...prev, pathwayLabels } : prev))
      // Awaited rather than fired and forgotten: the seams are re-read FROM
      // main, and asking for them before it has the new name would put the old
      // one straight back on screen.
      await window.lanes.patchState({ pathwayLabels })
      void reseam()
    },
    [reseam]
  )

  /**
   * To the system Trash, so it can be got back — the same answer this app gives
   * for a note, and the reason neither needs a modal asking twice.
   */
  const trashPath = useCallback(
    async (id: string) => {
      // Read now, while the record still exists. Main prunes it, and asking the
      // pruned map which family this path belonged to gets the path itself back
      // — which is the one answer `goPath` refuses, leaving the pane standing on
      // a transcript that has just been thrown away.
      const home = rootOf(id)
      const res = await window.lanes.pathTrash(id)
      if (!res.ok || !res.state) return
      setState((prev) =>
        prev
          ? {
              ...prev,
              pathways: res.state!.pathways,
              pathwayActive: res.state!.pathwayActive,
              pathwayLabels: res.state!.pathwayLabels
            }
          : prev
      )
      setIndexVersion((v) => v + 1)
      // It can be let go while it is still answering: the seam offers it with
      // the dot still on. Its process has just lost the transcript it was
      // writing to, so it stops here rather than running on into the Trash —
      // and the page it was keeping goes with it, since the seam that was the
      // way back to it is about to stop naming it.
      if (away.current.delete(id)) {
        void window.lanes.close(id)
        tellSeams()
      }
      // A pane standing on the path that just went has to be put somewhere real.
      let moved = false
      for (const i of [0, 1] as PaneIndex[]) {
        const tab = activeTab(panesRef.current[i])
        if (tab?.kind === 'chat' && tab.id === id) {
          moved = true
          await goPath(i, home === id ? familyRoot(res.state.pathways, id) : home)
        }
      }
      // A pane that was NOT on it is still drawing a seam that names it — and a
      // label naming a transcript that has gone is one click from replacing the
      // page with nothing.
      if (!moved) void reseam()
    },
    [goPath, reseam, rootOf, tellSeams]
  )

  /**
   * Menu coordinates are measured against the workspace, not the window, so a
   * menu opened near an edge folds back inside instead of being clipped.
   */
  const openCtxAt = useCallback(
    (clientX: number, clientY: number, kind: 'chat' | 'note', id: string, title: string) => {
      const host = document.querySelector('[data-ws]')
      const r = host?.getBoundingClientRect()
      const w = r?.width ?? 1200
      const h = r?.height ?? 800
      const x = Math.min(clientX - (r?.left ?? 0), Math.max(6, w - 214))
      const y = Math.min(clientY - (r?.top ?? 0), Math.max(6, h - 268))
      setCtx({ kind, id, title, x: Math.max(6, x), y: Math.max(6, y) })
    },
    []
  )

  const openCtx = useCallback(
    (e: React.MouseEvent, kind: 'chat' | 'note', id: string, title: string) => {
      e.preventDefault()
      e.stopPropagation()
      openCtxAt(e.clientX, e.clientY, kind, id, title)
    },
    [openCtxAt]
  )

  /**
   * Right-click on a `[[wikilink]]`. The target has to be resolved before the
   * menu can name a note, so the coordinates are read *before* awaiting — the
   * event is long since handled by the time the path comes back.
   */
  const wikiCtx = useCallback(
    (e: MenuEvent, target: string) => {
      e.preventDefault()
      e.stopPropagation()
      const { clientX, clientY } = e
      void (async () => {
        const path = await window.lanes.resolveLink(target)
        if (!path) return
        openCtxAt(clientX, clientY, 'note', path, noteTitles.current.get(path) ?? target)
      })()
    },
    [openCtxAt]
  )

  /**
   * Right-click on a path to a file — a link to one, or a path in backticks.
   * Found before the menu opens, as a wikilink's note is, so the menu can say
   * where — or that it is nowhere.
   */
  const fileMenu = useCallback((e: MenuEvent, text: string, note: string, link = false) => {
    e.preventDefault()
    e.stopPropagation()
    const { clientX, clientY } = e
    void window.lanes.locate(text, note, link).then(({ found, more }) => {
      const host = document.querySelector('[data-ws]')
      const r = host?.getBoundingClientRect()
      const w = r?.width ?? 1200
      const h = r?.height ?? 800
      // Its height, near enough: a head, then a folder and three rows a place.
      const tall = 40 + Math.max(1, found.length) * 109 + (more ? 22 : 0)
      const x = Math.min(clientX - (r?.left ?? 0), Math.max(6, w - 262))
      const y = Math.min(clientY - (r?.top ?? 0), Math.max(6, h - tall))
      setFileCtx({ text, found, more, x: Math.max(6, x), y: Math.max(6, y) })
    })
  }, [])

  /**
   * A note handed on from a right-click — a rail row, a tab, a link to it, the
   * graph: its file, whole, for anywhere a path goes, or the `[[link]]` the
   * editor's `[[` would write for it. Answers whether it reached the clipboard.
   * See `lib/noteLink`.
   */
  const copyNote = useCallback(
    async (path: string, as: 'path' | 'link'): Promise<boolean> => {
      try {
        // The title as main reads it now: the index's is from the last sweep,
        // and a heading changed since would put the old one after the bar.
        const title = async (): Promise<string> =>
          (await window.lanes.note(path).catch(() => null))?.title || noteTitles.current.get(path) || nameOfPath(path)
        const text =
          as === 'path'
            ? filePathOf(vault, path)
            : wikiLink(await shortestTarget(path, (target) => window.lanes.resolveLink(target)), await title())
        await navigator.clipboard.writeText(text)
        return true
      } catch {
        return false
      }
    },
    [vault]
  )

  /**
   * "Open in a tab of its own". The pane is no longer the caller's to pick —
   * the kind decides — so this is now only about newTab and dismissing the menu.
   */
  const openInPane = useCallback(
    (pane: PaneIndex, kind: TabKind, id: string) => {
      setCtx(null)
      void openIn(pane, kind, id, { newTab: true })
    },
    [openIn]
  )

  /**
   * Dropping a rail row on a pane still opens it — but the pane you dropped on
   * no longer chooses where it lands, because a note dropped on the thread pane
   * would have to become a thread. Dragging a TAB between panes is gone with
   * the same rule: a strip only ever holds one kind, so there is nothing a
   * cross-pane move could mean.
   */
  const onPaneDrop = useCallback(
    (pane: PaneIndex) => {
      const d = drag
      setDrag(null)
      setDropPane(null)
      if (!d || d.from !== undefined) return
      void openIn(pane, d.kind, d.id, { newTab: true })
    },
    [drag, openIn]
  )

  /**
   * A `[[wikilink]]` behaves like a link: it replaces the tab you clicked from,
   * and back returns to it. The column that used to preview notes is gone.
   *
   * Followed out of a *thread* it does the opposite: the thread is a reference
   * to the note, not the note itself, so the link opens beside it — the other
   * pane's active tab — rather than turning the conversation into it. ⌘-click
   * is the same exception every other row in this app makes for a tab of its
   * own, so a reference you want to keep does not cost you the tab you were on.
   */
  const followWiki = useCallback(
    async (target: string, fromChat?: PaneIndex, newTab?: boolean, address = false): Promise<boolean> => {
      const path = await window.lanes.resolveLink(target)
      if (!path) {
        /*
         * A link to a note that does not exist yet, followed from a NOTE, is a
         * note you are about to write: it is made, by that name, and opened.
         * From a thread it is not — Claude names notes in passing that nobody
         * asked to have made — and nor is a path written as an ADDRESS, a
         * markdown link: that names a file, and the file is not there. Either
         * way the link says so where it stands (see `NoteLink`).
         */
        if (fromChat !== undefined || address) return false
        void createNote(target, newNoteHome(stateRef.current))
        return true
      }
      if (fromChat === undefined) {
        // ⌘ HERE TOO. A wikilink followed from a CHAT has always honoured it;
        // the same link inside a NOTE dropped it and replaced the note you were
        // reading — which is the one case where you most want both, since
        // following a link out of a note is how you leave the thing you were
        // in the middle of.
        void openIn(targetPane(), 'note', path, { newTab: Boolean(newTab) })
        return true
      }
      const other = (1 - fromChat) as PaneIndex
      if (!split) setSplit(true)
      void openIn(other, 'note', path, { newTab: Boolean(newTab) })
      setFocus(other)
      return true
    },
    [openIn, targetPane, split, createNote]
  )

  // A `file:` link into the vault that reached main's door out rather than one
  // of the page's own link handlers: opened as the same link would be, written
  // as an address, in a tab of its own. See main's open.ts.
  useEffect(() => window.lanes.onOpenNote((path) => void followWiki(path, undefined, true, true)), [followWiki])
  // A page's own link to a note: shown first, over the page, which stays (NotePeek).
  useEffect(() => window.lanes.onPeekNote((path) => setPeek(path)), [])
  // And a `file:` link to an artifact, which main has said is one: on the
  // right, in a tab of its own, the thread it was followed from left where it
  // was. See main's open.ts.
  useEffect(() => window.lanes.onOpenArtifact((path) => void openIn(1, 'artifact', path, { newTab: true })), [openIn])

  /**
   * An artifact's page said what it is called. The head and every tab showing
   * it follow — its `<title>` as the page has it now, which a script may have
   * set after the file was read.
   */
  const artifactTitled = useCallback((path: string, title: string) => {
    setArtifactCache((prev) => (prev[path] && prev[path].title !== title ? { ...prev, [path]: { ...prev[path], title } } : prev))
    setPanes((prev) => {
      let any = false
      const next = prev.map((pane) => {
        let hit = false
        const tabs = pane.tabs.map((t) => {
          if (t.kind !== 'artifact' || t.id !== path || t.title === title) return t
          hit = true
          any = true
          return { ...t, title }
        })
        return hit ? { ...pane, tabs } : pane
      }) as [PaneState, PaneState]
      return any ? next : prev
    })
  }, [])

  /**
   * A link to an artifact, or the tool row that wrote one, followed: the path
   * as written — the vault's own spelling, or absolute inside it — asked of
   * main, and opened on the right in a tab of its own. False, and nothing
   * opened, for anything main would not serve as an artifact.
   */
  const openArtifactLink = useCallback(
    async (written: string): Promise<boolean> => {
      let rel = written.trim().replace(/^\.\//, '')
      if (rel.startsWith('/')) {
        const root = vault.endsWith('/') ? vault : `${vault}/`
        if (!vault || !rel.startsWith(root)) return false
        rel = rel.slice(root.length)
      }
      const a = await window.lanes.artifactInfo(rel)
      if (!a) return false
      await openIn(1, 'artifact', a.path, { newTab: true })
      return true
    },
    [openIn, vault]
  )

  /**
   * One change to an artifact's comments, made by main; what main says they
   * are after it is what the window shows. A refusal of one op — a comment
   * resolved elsewhere — leaves the list as it was; a file that could not be
   * read is said, and nothing more is shown.
   */
  const artifactComment = useCallback(async (path: string, op: CommentOp): Promise<ArtifactComments> => {
    const r = await window.lanes.artifactComment(path, op)
    if (r.ok || r.reason === 'unreadable') setArtifactNotes((prev) => ({ ...prev, [path]: r }))
    return r
  }, [])

  /** An artifact's file changed: what its head says of it, read again. */
  const artifactReread = useCallback((path: string) => {
    void window.lanes.artifactInfo(path).then((a) => {
      if (a) setArtifactCache((prev) => ({ ...prev, [path]: { ...a, title: prev[path]?.title ?? a.title } }))
    })
  }, [])

  /* ---------- bootstrap ---------- */

  /** The bootstrap has placed every tab it restores. */
  const [booted, setBooted] = useState(false)

  useEffect(() => {
    void (async () => {
      const boot = await window.lanes.bootstrap()
      // The language first: what is made below — a restored tab's title — is
      // made in it, before the render that would set it.
      setLang(langOf(boot.state.language, boot.systemLang))
      // The blank thread the window opened on was named before the language
      // was known: named again in it.
      setPanes((prev) => {
        const named = (p: PaneState): PaneState => ({
          ...p,
          tabs: p.tabs.map((x) =>
            x.kind === 'chat' && x.fresh && x.provisional && !x.messages.length ? { ...x, title: t('New thread') } : x
          )
        })
        return [named(prev[0]), named(prev[1])]
      })
      setSystemLang(boot.systemLang)
      setModels(boot.models)
      setVault(boot.vault ?? '')
      setState(boot.state)
      const list = await window.lanes.threads()
      setThreads(list)
      setSkills(await window.lanes.skills())
      // The last-visited thread may not exist any more — a transcript deleted,
      // or a different vault behind LANES_VAULT — so fall back to the newest
      // rather than opening a pane onto an id nothing answers to.
      const restored = restoreTabs(boot.state, list)
      if (restored) {
        setPanes(restored)
        setSplit(boot.state.split)
        // Only the two tabs actually on screen are read from disk; the rest
        // fill in when they reach the front. Nothing is asked for here — the
        // effect above watches what is in front and does it, which is the one
        // place that knows.
      } else {
        const root = list.find((t) => t.id === boot.state.visited[0])?.id ?? list[0]?.id
        // The trail remembers threads; a thread is read on whichever path you
        // were last on. Falls back to the root if that path has since gone.
        const at = root ? boot.state.pathwayActive[root] : undefined
        const first = at && list.some((t) => t.id === at) ? at : root
        if (first) void openThread(first, 0, { from: boot.state })
      }
      // An attachment can outlive the chat it was made for. Start a chat on a
      // note, close it without sending, and there is no transcript behind its
      // id — nothing else records it, and the note's count would carry it for
      // ever while the row expands to show nothing. A chat with no transcript
      // is not restored either, so anything the thread list does not know about
      // by now is gone.
      const alive = new Set(list.map((t) => t.id))
      const kept: Record<string, string> = {}
      for (const [id, path] of Object.entries(boot.state.attachments)) {
        if (alive.has(id)) kept[id] = path
      }
      if (Object.keys(kept).length !== Object.keys(boot.state.attachments).length) {
        setState((prev) => (prev ? { ...prev, attachments: kept } : prev))
        void window.lanes.patchState({ attachments: kept })
      }
      /*
       * RUNS THAT HAPPENED WITH NO WINDOW. A schedule fires whether or not
       * anything is on screen, so its tab is made here, behind whatever is in
       * front, marked unseen — and asking again, if it stopped on a refusal
       * whose process is still waiting for the yes.
       */
      for (const [promptId, run] of Object.entries(boot.state.runs ?? {})) {
        if (run.shown || !alive.has(run.sessionId)) continue
        placeRun(promptId, run, boot.state.titleOverrides[run.sessionId] ?? t('Scheduled run'), false)
      }
      // And one that started while this was booting: live, so its stream fills it.
      for (const n of earlyRuns.current.splice(0)) {
        setState((prev) =>
          prev
            ? {
                ...prev,
                titleOverrides: { ...prev.titleOverrides, [n.sessionId]: n.title },
                threadSettings: { ...prev.threadSettings, [n.sessionId]: n.settings },
                ...(n.lane ? { laneOverrides: { ...prev.laneOverrides, [n.sessionId]: n.lane } } : {}),
                runs: { ...prev.runs, [n.promptId]: n.run }
              }
            : prev
        )
        placeRun(n.promptId, n.run, n.title, true)
      }
      // Tabs are where they will stay: what a first setup left to open can go in.
      setBooted(true)

      // After the chat is up: building the note index reads the vault, and the
      // browser is not what anyone is looking at on the first frame.
      void window.lanes.notesList().then((n) => {
        setAllNotes(n)
        setNotesLoading(false)
      })
      void window.lanes.artifactsList().then(setAllArtifacts)
    })()
  }, [])

  // The vault is not only ours to change: a turn writes notes, and so does
  // anything else with the folder open. Main pushes when it notices.
  useEffect(() => window.lanes.onNotes(setAllNotes), [])
  useEffect(() => window.lanes.onArtifacts(setAllArtifacts), [])
  // The plugins, and each change to one: added, switched, its engine started or stopped.
  useEffect(() => {
    void window.lanes.pluginList().then(setPlugins)
    return window.lanes.onPlugins(setPlugins)
  }, [])
  // The sections in windows of their own, as main says them.
  useEffect(() => {
    void window.lanes.pluginWindowsOpen().then(setSectionWindows)
    return window.lanes.onPluginWindows(setSectionWindows)
  }, [])
  // A section's tab is called what its manifest calls it, once the list says so.
  useEffect(() => {
    setPanes((prev) => {
      let moved = false
      const next = prev.map((pane) => {
        let changed = false
        const tabs = pane.tabs.map((tb) => {
          if (tb.kind !== 'plugin') return tb
          const title = sectionNamed(plugins, tb.id)
          if (!title || title === tb.title) return tb
          changed = true
          return { ...tb, title }
        })
        if (!changed) return pane
        moved = true
        return { ...pane, tabs }
      }) as [PaneState, PaneState]
      return moved ? next : prev
    })
  }, [plugins])
  // Counted from the same index the note list comes from, so it refreshes on
  // the same signal and cannot say a number the palette's Tasks filter won't.
  useEffect(() => {
    void window.lanes.openTasks().then(setOpenTasks)
  }, [allNotes])

  /**
   * When main last looked at the vault. Pushed on every sweep rather than
   * inferred from the change events above, because "synced" means checked, not
   * changed — a quiet vault is up to date, not stale. The label's own minute
   * ticker lives inside StatusBar so it cannot re-render the whole app.
   */
  const [sweptAt, setSweptAt] = useState(() => Date.now())
  useEffect(() => window.lanes.onSwept(setSweptAt), [])
  // An update build/follow.sh has ready, and what the last quit with one did:
  // both said in the status bar (UpdateStatus).
  const [update, setUpdate] = useState<UpdateState | null>(null)
  const [updateLanded, setUpdateLanded] = useState<UpdateLanded | null>(null)
  useEffect(() => {
    void window.lanes.update().then(setUpdate)
    void window.lanes.updateLanded().then(setUpdateLanded)
    return window.lanes.onUpdate(setUpdate)
  }, [])
  const restartUpdate = useCallback(() => void window.lanes.updateRestart().then(setUpdate), [])
  const cancelUpdate = useCallback(() => void window.lanes.updateCancel().then(setUpdate), [])

  useEffect(() => {
    if (state) applyTheme(state.theme, state.textScale, state.measure)
  }, [state?.theme, state?.textScale, state?.measure, state])

  useEffect(() => applyHighlight(state?.highlight), [state?.highlight])
  useEffect(() => applyLinks(state?.links), [state?.links])
  useEffect(() => applySkin(state?.skin), [state?.skin])

  // `auto` defers to the system, so the system flipping at dusk has to reach
  // the document. Without this subscription auto would only ever be read once,
  // at launch, and then sit on whatever it resolved to then.
  useEffect(() => {
    if (state?.theme !== 'auto') return
    return onSystemThemeChange(() => applyTheme('auto', state.textScale, state.measure))
  }, [state?.theme, state?.textScale, state?.measure])

  // Text search runs in the main process over a folded copy of the vault. It is
  // debounced harder than the name match because it reads every note's text.
  useEffect(() => {
    if (!palette || palQuery.trim().length < 3) {
      setPalContent([])
      setPalTasks([])
      setPalThreads([])
      return
    }
    const t = setTimeout(() => {
      void window.lanes.searchContent(palQuery).then(setPalContent)
      // Tasks come off the same index pass; two searches, one read of the vault.
      void window.lanes.searchTasks(palQuery).then(setPalTasks)
      // And the transcripts, which are their own index in main — warmed at
      // launch, so this scans folded text main already holds rather than
      // reading the transcripts.
      void window.lanes.searchThreads(palQuery).then(setPalThreads)
    }, 180)
    return () => clearTimeout(t)
  }, [palQuery, palette])

  // Comments are few, so every one of them is listed with nothing typed — and,
  // typed, the ones that match, a beat behind the keys.
  useEffect(() => {
    if (!palette) {
      setPalComments([])
      return
    }
    const t = setTimeout(() => void window.lanes.searchComments(palQuery).then(setPalComments), palQuery ? 150 : 0)
    return () => clearTimeout(t)
  }, [palQuery, palette])

  // The index sweeps the session directory on a timer and after every turn, so
  // a thread run in a terminal beside this app shows up without a relaunch —
  // and so does a note the turn just wrote, via `indexVersion` below.
  useEffect(
    () =>
      window.lanes.onThreads((list) => {
        setThreads(list)
        setIndexVersion((v) => v + 1)
      }),
    []
  )

  // Which threads are running elsewhere: asked once, then told of each change.
  useEffect(() => {
    void window.lanes.elsewhere().then((list) => {
      if (Array.isArray(list)) setElsewhere(list)
    })
    return window.lanes.onElsewhere((list) => setElsewhere(Array.isArray(list) ? list : []))
  }, [])
  // And which are on the phone through Lanes: asked once; `phone` events say the rest.
  useEffect(() => {
    void window.lanes.phones().then((list) => {
      if (Array.isArray(list)) setPhones(Object.fromEntries(list.map((p) => [p.id, p])))
    })
  }, [])

  /*
   * FOLLOWING A THREAD THAT IS WRITTEN ELSEWHERE. A pane on a thread the
   * Claude app is running — a session on the phone — reads it again whenever
   * its transcript moves, so a turn taken on the phone shows up here while you
   * watch. Every three seconds the transcript's size and time are asked (a
   * stat, nothing more), and only a change re-reads it. Every fourth tick asks
   * whether the other side still holds it, so the note over the composer goes
   * soon after the session ends there; the one re-read after that brings in
   * whatever it wrote last.
   */
  const followIds = useMemo(() => {
    const ids = new Set<string>()
    for (const pane of panes) {
      const tab = activeTab(pane)
      if (tab && tab.kind === 'chat' && !tab.fresh && !tab.pending && awayMap.has(tab.id)) ids.add(tab.id)
      // On the phone through Lanes: its turns come down the thread's own
      // process, but the question asked there is only in the transcript.
      if (tab && tab.kind === 'chat' && !tab.fresh && phones[tab.id]?.state === 'on') ids.add(tab.id)
    }
    return [...ids].sort().join(' ')
  }, [panes, awayMap, phones])
  const rereadOpen = useCallback(
    async (id: string) => {
      const snap = await window.lanes.thread(id)
      if (!snap) return
      patchSession(id, (tab) =>
        tab.kind !== 'chat' || tab.pending || tab.fresh
          ? {}
          : { messages: snap.messages, seams: snap.seams, context: snap.context }
      )
    },
    [patchSession]
  )
  const followed = useRef(new Map<string, string | null>())
  useEffect(() => {
    const ids = followIds ? followIds.split(' ') : []
    // A thread no longer followed — the other side let go of it — is read one
    // last time, for what it wrote on the way out.
    for (const id of [...followed.current.keys()]) {
      if (ids.includes(id)) continue
      followed.current.delete(id)
      void rereadOpen(id)
    }
    if (!ids.length) return
    let tick = 0
    let alive = true
    const look = async (): Promise<void> => {
      tick += 1
      for (const id of ids) {
        const stamp = await window.lanes.threadStamp(id)
        if (!alive) return
        const had = followed.current.get(id)
        followed.current.set(id, stamp)
        if (had !== undefined && had !== stamp) void rereadOpen(id)
      }
      if (tick % 4 === 0) void window.lanes.elsewhere(true)
    }
    void look()
    const timer = setInterval(() => void look(), 3000)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [followIds, rereadOpen])

  /*
   * LANES CHANGED SOMEWHERE ELSE. This window's own changes reach its state
   * through `patch`; a lane written into state by anything else — a check,
   * another window — arrives as a push, the way a run's record does, and the
   * threads re-filed under it follow on `onThreads` above (main weighs a
   * thread's lane, so it is main that says which threads moved). Not while
   * this window has lanes of its own on the way: what comes back then is its
   * own echo, and an echo of the last keystroke but one must not land over
   * the last. The push is asked for by name and may not be on the bridge yet;
   * without it a lane made elsewhere shows at the next launch.
   */
  useEffect(() => {
    const bridge = window.lanes as typeof window.lanes & {
      onLanes?: (fn: (lanes: LaneDef[]) => void) => () => void
    }
    return bridge.onLanes?.((next) => {
      if (lanesOnTheWay.current > 0 || !Array.isArray(next)) return
      setState((prev) =>
        prev && JSON.stringify(prev.lanes) !== JSON.stringify(next) ? { ...prev, lanes: next } : prev
      )
    })
  }, [])

  /**
   * WHAT IS OPEN, as ⌘K asks it: by the id it lists a thing under. A thread is
   * listed under its family's root while a tab may hold any path of it, so a
   * chat tab answers for its root — through `rootOf`, not the thread list,
   * which learns of a fork only at the next refresh while the tab is already
   * on the new path. A blank tab and an unsent thread hold nothing the palette
   * lists, and are left out.
   */
  const openMarks = useMemo(() => {
    const marks = new Map<string, OpenMark>()
    for (const pane of panes) {
      for (const t of pane.tabs) {
        if (!t.id || t.fresh) continue
        const at = `${t.kind}:${t.kind === 'chat' ? rootOf(t.id) : t.id}`
        const had = marks.get(at)
        marks.set(at, {
          answering: Boolean(had?.answering || t.pending),
          unseen: Boolean(had?.unseen || t.unseen)
        })
      }
    }
    return marks
    // `threads` and the pathways move what `rootOf` answers without moving
    // `panes`, so they are asked about too.
  }, [panes, rootOf, threads, state?.pathways])

  // The focused pane's chat decides what LINKED holds. RELATED THREADS left the
  // design with the note column; `related()` stays in main, unsurfaced.
  const focusedTab = activeTab(panes[focus])
  const focusedId = focusedTab?.kind === 'chat' ? focusedTab.id : null
  // The note showing in the note pane, whichever pane has focus — with roles
  // assigned there is only one place a note can be, so this no longer has to
  // ask which pane it is looking at.
  const noteTab = activeTab(panes[1])
  const note = noteTab?.kind === 'note' ? (noteCache[noteTab.id] ?? null) : null
  /*
   * How long it is, for its details: the words and the characters, with and
   * without the spaces, and the minutes it takes to read. Counted when the
   * window has nothing better to do, as the head's own count is (Pane.tsx).
   */
  const countedNote = useDeferredValue(note?.body ?? '')
  const noteCounts = useMemo(
    () => {
      if (!countedNote) return null
      const words = wordCount(countedNote)
      return { words, chars: charCount(countedNote), solid: charCount(countedNote, false), minutes: readingMinutes(words) }
    },
    [countedNote]
  )
  useEffect(() => {
    if (!focusedId) return
    let live = true
    void window.lanes.linked(focusedId).then((notes) => {
      if (live) setLinked(notes)
    })
    return () => {
      live = false
    }
  }, [focusedId, indexVersion])

  /*
   * Dropbox's mount does not fire watch events, so the note is polled instead.
   *
   * ONE INTERVAL, FOR AS LONG AS THE APP IS UP. It used to be set up again
   * whenever the note object changed — which is every save — so while you were
   * typing it was cleared and restarted before it could ever fire, and a change
   * Claude made to the note in those seconds went unseen until your next save
   * wrote straight over it. It reads the watched note through a ref instead.
   *
   * With nothing owed here, the change on disk simply arrives in the editor.
   * With keystrokes owed, both sides have something to lose, and that — only
   * that — is a conflict.
   */
  const watched = useRef<string | null>(null)
  watched.current = note?.path ?? null
  useEffect(() => {
    const owes = (path: string): boolean => saves.current.has(path) || editingNote.current
    const t = setInterval(() => {
      void (async () => {
        const path = watched.current
        if (!path || writing.current.has(path)) return
        const m = await window.lanes.noteMtime(path)
        const known = mtimes.current.get(path)
        if (m === null || known === undefined || Math.abs(m - known) <= 1) return
        if (writing.current.has(path) || watched.current !== path) return
        if (owes(path)) {
          // Moved by main's own hand — a rename rewriting a link or the heading
          // in this note — which main makes again in the words on their way
          // (`rewrites` in main): not a conflict, and those words go with the
          // mtime the rewrite left.
          if (await window.lanes.noteOwnChange(path)) {
            mtimes.current.set(path, m)
            return
          }
          markConflict(path)
          return
        }
        const fresh = await window.lanes.note(path)
        // Asked again after the read: typing may have started while it ran,
        // and a body read before those keystrokes must not replace them.
        if (!fresh || watched.current !== path || writing.current.has(path)) return
        if (owes(path)) {
          markConflict(path)
          return
        }
        /*
         * HANDED OVER IN THE SAME BREATH AS IT WAS ASKED. "Nothing owed" is
         * only true until the next key goes down, and a render left to React's
         * own time comes a task or two later — the pane taking the body in an
         * effect after that, and the editor in one after that. A key typed in
         * between made both of them pass the body by as older than what was
         * typed, nothing ever offered it again, and with the mtime already
         * moved on to it the next save went over it with no banner: Claude's
         * edit, gone without a word. So the body goes all the way into the
         * editor before this returns — the pane and the editor take it in
         * LAYOUT effects, which run inside this — and nothing typed can land
         * between the question and the answer. A key before it is owed, and
         * the question says conflict; a key after it lands on top of it.
         * The mtime is recorded once the body is in, which is when it is true.
         */
        flushSync(() => setNoteCache((prev) => ({ ...prev, [path]: fresh })))
        mtimes.current.set(path, fresh.edited)
      })()
    }, 4000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    const onResize = (): void => setVw(window.innerWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  /* ---------- the live stream, routed to every tab holding that session ---------- */

  /** Tool calls already seen to land, so each one pokes an artifact once. */
  const landed = useRef(new Set<string>())
  useEffect(() => {
    return window.lanes.onEvent((e: StreamEvent) => {
      if (e.type === 'phone') {
        const next = e.phone
        setPhones((prev) => {
          const { [e.sessionId]: _was, ...rest } = prev
          return next ? { ...rest, [e.sessionId]: next } : rest
        })
        return
      }
      // A turn from the phone, over: the thread as the transcript has it.
      if (e.type === 'reread') {
        void rereadOpen(e.sessionId)
        return
      }
      const take = step(e)
      /*
       * AN ARTIFACT ON SCREEN IS ASKED AT ONCE when something may have written
       * it: a tool that writes files has landed — the page, a stylesheet
       * beside it, a script that rewrote either — or the turn has ended. Its
       * own once-a-second poll would find out anyway; this is the second
       * sooner, in the moment it is being watched for.
       */
      if (e.type === 'done' || e.type === 'exit') setArtifactPoke((n) => n + 1)
      if (e.type === 'message' || e.type === 'patch') {
        let wrote = false
        for (const b of e.message.blocks) {
          if (b.kind !== 'tool' || b.running || landed.current.has(b.id)) continue
          landed.current.add(b.id)
          if (WRITERS.has(b.name)) wrote = true
        }
        if (wrote) setArtifactPoke((n) => n + 1)
      }
      // Whatever is on screen showing this session...
      patchSession(e.sessionId, take)
      // ...and the path you left, which is the same conversation with nobody
      // in front of it. Routing only to tabs is what used to drop a permission
      // prompt, and the tail of an answer, for a path you had stepped off.
      const parked = away.current.get(e.sessionId)
      if (parked) {
        away.current.set(e.sessionId, { ...parked, ...take(parked) })
        tellSeams()
      }
      /*
       * The sign-in banner, kept honest without ever spawning anything extra.
       * An error that reads as "not signed in" raises it; a turn that actually
       * produced words is proof it has been fixed, and lowers it. Both answers
       * come from traffic that was going to happen anyway.
       */
      if (e.type === 'error' && signInFaultIn(e.message)) setSignedOut(true)
      /*
       * A session limit that says when it lifts is the end of the window, told
       * by the one party that knows — so the clock in the top bar is set to
       * it, over whatever was set by hand. Read here, as it arrives, because a
       * relative "resets in 2h" only means anything at the moment it was said.
       * A weekly or credit limit is not the five-hour window and sets nothing.
       */
      if (e.type === 'error') {
        const hit = limitIn(e.message)
        if (hit?.scope === 'session' && hit.resetsAt !== null && hit.resetsAt > Date.now())
          patch({ sessionEndsAt: hit.resetsAt })
      }
      /*
       * And every turn says it without being refused: the usage windows as the
       * turn left them. The session window's end is the clock's, over a hand-set
       * one for the same reason a limit's is. Newest wins, window by window, so
       * an event silent on the week does not wipe a week still running.
       */
      if (e.type === 'usage') {
        const now = Date.now()
        const usage = mergeUsage(stateRef.current?.usage ?? null, e.usage, now)
        const ends = usage.session?.resetsAt
        patch({
          usage,
          ...(ends && ends > now && ends !== stateRef.current?.sessionEndsAt
            ? { sessionEndsAt: ends }
            : {})
        })
      }
      // A message that arrived is proof the CLI signed in. Nothing else needs
      // asking, and no second process needs starting to find out.
      if (e.type === 'message' || e.type === 'patch') setSignedOut(false)
      if (e.type === 'done' || e.type === 'exit') {
        void nameThread(e.sessionId)
        /*
         * AN ANSWER THAT LANDED WHILE YOU WERE ELSEWHERE.
         *
         * Running several threads at once is what this app is for, so most
         * answers finish somewhere you are not looking — behind another tab, in
         * the other pane while the split is closed, or with the whole window in
         * the background. The strip said nothing about any of them, and the
         * only way to find out was to go through the tabs.
         *
         * Watched means the ACTIVE tab of a pane that is on screen, in a window
         * that has focus. Anything else is unseen until you go back to it, and
         * `sawIt` below is what clears it.
         */
        if (!watching(e.sessionId)) patchSession(e.sessionId, () => ({ unseen: true }))
        // Its turn is over and nothing is showing it, so the process has
        // nothing left to say. The transcript keeps everything it said.
        const shown = panesRef.current.some((pane) =>
          pane.tabs.some((t) => t.kind === 'chat' && t.id === e.sessionId)
        )
        if (!shown && !away.current.get(e.sessionId)?.ask) void window.lanes.close(e.sessionId)
      }
    })
  }, [patchSession, nameThread, tellSeams, watching, patch, rereadOpen])

  /**
   * GOING BACK TO IT IS WHAT MARKS IT SEEN.
   *
   * Not clicking the tab — arriving at it, by whatever route: the strip, ⌘K,
   * ⌥↑↓, ⌃⇥, the rail, a link. So this watches the ANSWER to "what is on
   * screen" rather than any of the ways of changing it, and there is one place
   * that can be wrong instead of eight.
   *
   * Window focus counts. An answer that lands while the app is behind another
   * one has not been seen even if its tab was already in front, which is most
   * of when this matters.
   */
  useEffect(() => {
    const sawIt = (): void => {
      if (!document.hasFocus()) return
      const on: PaneIndex[] = split ? [0, 1] : [focus]
      setPanes((prev) => {
        let any = false
        const next = prev.map((pane, i) => {
          if (!on.includes(i as PaneIndex)) return pane
          const t = pane.tabs[pane.active]
          if (!t?.unseen) return pane
          any = true
          const tabs = pane.tabs.slice()
          tabs[pane.active] = { ...t, unseen: false }
          return { ...pane, tabs }
        }) as [PaneState, PaneState]
        return any ? next : prev
      })
    }
    sawIt()
    window.addEventListener('focus', sawIt)
    return () => window.removeEventListener('focus', sawIt)
  }, [panes, split, focus])

  useEffect(() => {
    if (!panes.some((pane) => pane.tabs.some((t) => t.pending))) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [panes])

  /* ---------- navigation ---------- */

  const histGo = useCallback(
    async (i: PaneIndex, delta: number) => {
      const pane = panesRef.current[i]
      const ti = pane.active
      const tab = pane.tabs[ti]
      // An empty pane has no trail to walk.
      if (!tab || !canGo(tab.hist, delta)) return
      const at = tab.hist.i + delta
      const entry = tab.hist.stack[at]
      const content = await tabContent(entry.kind, entry.id)
      if (!content) return
      // Deliberately not through `openIn`: a step back is navigation *within*
      // this tab, not a jump to whichever other tab happens to show that thing.
      patchTabAt(i, ti, { ...content, hist: { ...tab.hist, i: at } })
    },
    [patchTabAt, tabContent]
  )

  /**
   * ⌥↑↓ steps through the rail. It is threads again, but `RailEntry` still
   * carries a `kind` — a pane parked on a note has nothing of its own in the
   * list, so this falls through to the top of it rather than doing nothing.
   */
  const flip = useCallback(
    (i: PaneIndex, delta: number) => {
      if (!visibleOrder.length) return
      const tab = activeTab(panesRef.current[i])
      // The rail lists threads, and the tab may be on any path of one, so where
      // we ARE in the list is a question about the family. Stepping off a path
      // otherwise started from the top of the list every time.
      const at = tab
        ? visibleOrder.findIndex(
            (e) =>
              e.kind === tab.kind &&
              (e.kind === 'chat' ? sameThread(e.id, tab.id) : e.id === tab.id)
          )
        : -1
      const to = at === -1 ? 0 : at + delta
      // Settings → wrap when flipping: off, the ends of the list are ends.
      if (state?.flags.wrapFlip === false && (to < 0 || to >= visibleOrder.length)) return
      const next = visibleOrder[(to + visibleOrder.length) % visibleOrder.length]
      if (next) void openIn(i, next.kind, next.id)
    },
    [visibleOrder, openIn, state, sameThread]
  )

  const send = useCallback(
    (i: PaneIndex) => {
      const tab = activeTab(panesRef.current[i])
      if (!tab || tab.kind !== 'chat') return
      const text = tab.composer.trim()
      // Not gated on `tab.pending`: this is the path the composer's own
      // placeholder advertises — "Enter queues your next message" — and it used
      // to drop the message on the floor instead. The session queues it.
      // An image on its own is a message: "look at this" is most of why one
      // gets attached, and the words for it are usually in the picture. So is
      // a page's draft: its words are the message, read in the chip.
      if (!text && !tab.images.length && !tab.quote?.page) return
      // Running somewhere else: the words stay where they are, and the note
      // over the composer says why and offers a copy to write them in.
      if (!tab.fresh && awayRef.current.has(tab.id)) {
        nudgeAway(tab.id)
        return
      }
      const quote = tab.quote ?? undefined
      const images = tab.images.length ? tab.images : undefined
      // A comment on an artifact goes with its page and its place; which
      // comment it is stays here, to be marked sent once the message has gone.
      const from = quote?.artifact
      const wire: Quote | undefined =
        quote && from ? { label: quote.label, text: quote.text, artifact: { path: from.path, selector: from.selector } } : quote
      patchTab(i, {
        composer: '',
        quote: null,
        images: [],
        fresh: false,
        // Only while the title is still a stand-in, and only for the message
        // that opens the chat: every later one would rename it out from under
        // whatever it had settled on being called.
        ...(tab.provisional && !tab.messages.length
          ? { title: openingLabel(text || (quote?.page ? quote.label : ''), images) }
          : {})
      })
      void window.lanes.send(optionsFor(tab.id, { fresh: tab.fresh }), text, wire, images).then((id) => {
        if (id === null) {
          // Main found the thread running elsewhere after all — the window's
          // picture was a sweep old. Nothing went: the words go back.
          const pane = panesRef.current[i]
          const ti = pane.tabs.findIndex((x) => x.kind === 'chat' && x.id === tab.id)
          if (ti >= 0 && !pane.tabs[ti].composer)
            patchTabAt(i, ti, { composer: tab.composer, quote: tab.quote, images: tab.images })
          nudgeAway(tab.id)
          return
        }
        if (from?.comment) void artifactComment(from.path, { kind: 'send', id: from.comment, thread: id })
      })
    },
    [patchTab, patchTabAt, optionsFor, artifactComment, nudgeAway]
  )

  /**
   * "Write in a copy", from the note over a thread running elsewhere: the
   * thread as it is on disk now — the phone may have moved it on since the
   * pane last drew — cut after its last message, as a path of its own. The
   * draft goes with it.
   */
  const copyAway = useCallback(
    async (i: PaneIndex) => {
      const tab = activeTab(panesRef.current[i])
      if (!tab || tab.kind !== 'chat') return
      const snap = await window.lanes.thread(tab.id)
      const list = snap?.messages ?? tab.messages
      if (!list.length) return
      await branchFrom(i, list.length - 1, 'fork', list)
    },
    [branchFrom]
  )

  /**
   * CONTINUE ON PHONE, from the phone sign in a thread's head or its card:
   * the thread's own process opened to the phone, or let go of it. What main
   * answers is where it stands; the `phone` events that follow say the rest.
   * Null to an `on` is a thread another process holds after all — the rail
   * is told, and the note over the composer says so.
   */
  const togglePhone = useCallback(
    (i: PaneIndex, on: boolean) => {
      const tab = activeTab(panesRef.current[i])
      if (!tab || tab.kind !== 'chat' || tab.fresh) return
      const id = tab.id
      if (!on) {
        setPhones((prev) => {
          const { [id]: _was, ...rest } = prev
          return rest
        })
      }
      void window.lanes.phone(optionsFor(id, { fresh: false }), on).then((ph) => {
        if (on && ph) setPhones((prev) => ({ ...prev, [id]: ph }))
      })
    },
    [optionsFor]
  )

  /**
   * A quote needs a composer, so it lands on a *chat* tab: the target pane's if
   * it has one, otherwise the other pane's. Quoting into a note pane used to
   * set a chip nothing rendered.
   */
  const quoteInto = useCallback(
    (target: PaneIndex, label: string, text: string) => {
      const excerpt = text.length > 600 ? `${text.slice(0, 600)}…` : text
      const candidates: PaneIndex[] = split ? [target, (1 - target) as PaneIndex] : [0]
      for (const i of candidates) {
        const pane = panesRef.current[i]
        if (!pane.tabs.length) continue
        const ti =
          pane.tabs[pane.active]?.kind === 'chat'
            ? pane.active
            : pane.tabs.map((t) => t.kind).lastIndexOf('chat')
        if (ti < 0) continue
        setPanes((prev) => {
          const next = prev.slice() as [PaneState, PaneState]
          const tabs = next[i].tabs.slice()
          tabs[ti] = { ...tabs[ti], quote: { label, text: excerpt } }
          next[i] = { tabs, active: ti }
          return next
        })
        setFocus(i)
        return
      }
    },
    [split]
  )

  /* ---------- tabs ---------- */

  const hydrate = useCallback(
    async (i: PaneIndex, tab: TabState) => {
      const content = await tabContent(tab.kind, tab.id)
      // By KEY: the read takes a moment, and the strip can be a different shape
      // by the time it lands. `hydrated: true` even when there was nothing to
      // read, so a note that has left the vault settles on saying so instead of
      // being asked for again on every render.
      patchTabByKey(i, tab.key, content ? { ...content, hydrated: true } : { hydrated: true })
    },
    [tabContent, patchTabByKey]
  )

  /**
   * WHATEVER IS IN FRONT GETS LOADED — and this is the only place that says so.
   *
   * A restored tab carries its title and nothing else; its transcript or its
   * note is read when you land on it. "When you land on it" used to mean one
   * thing only: `selectTab`, the click. But six things move the selection —
   * closing a tab, closing the others, trashing a note out from under one,
   * quoting into a chat, a `placeTab` that found the thing already open, and
   * the click — and five of them left an unread tab in front of you.
   *
   * You saw that as a tab that would not load until you clicked away and back:
   * the trip away was doing the loading, because it was the only route that
   * hydrates. Nothing was broken about the tab; nothing had ever asked for it.
   *
   * So it is not asked at the call sites at all. This watches what is actually
   * in front of the reader in each pane and loads it, which is true however the
   * selection got there and stays true for whatever moves it next.
   */
  const hydrating = useRef(new Set<string>())
  useEffect(() => {
    for (const i of [0, 1] as PaneIndex[]) {
      const front = panes[i].tabs[panes[i].active]
      // Guarded by key: this effect re-runs on every streamed token, and a
      // second read of the same tab would race the first one's patch.
      if (!front || front.hydrated || hydrating.current.has(front.key)) continue
      hydrating.current.add(front.key)
      const key = front.key
      void hydrate(i, front).finally(() => hydrating.current.delete(key))
    }
  }, [panes, hydrate])

  const selectTab = useCallback((i: PaneIndex, ti: number) => {
    setPanes((prev) => {
      const next = prev.slice() as [PaneState, PaneState]
      next[i] = { ...next[i], active: ti }
      return next
    })
    setFocus(i)
  }, [])

  /**
   * Tabs closed by hand, newest first, for ⇧⌘T. In memory only, and only the
   * ones there is something to come back to: a chat that never sent has no
   * transcript behind its id, so reopening it would restore an empty shell.
   *
   * Deliberately not fed by the cross-pane drag, which also calls closeTabAt —
   * that is a move, and the tab is still on screen.
   */
  const reopenable = useRef<{ kind: TabKind; id: string; title: string; pane: PaneIndex }[]>([])

  const closeTabIn = useCallback(
    (i: PaneIndex, ti: number) => {
      const gone = panesRef.current[i].tabs[ti]
      if (gone && !isBlank(gone) && !(gone.kind === 'chat' && gone.fresh && !gone.messages.length)) {
        reopenable.current = [
          { kind: gone.kind, id: gone.id, title: gone.title, pane: i },
          ...reopenable.current.filter((t) => !(t.kind === gone.kind && t.id === gone.id))
        ].slice(0, 12)
      }
      const { pane, closed } = closeTabAt(panesRef.current[i], ti)
      setPanes((prev) => {
        const next = prev.slice() as [PaneState, PaneState]
        next[i] = pane
        dropSessions(closed, next)
        return next
      })
    },
    [dropSessions]
  )

  /**
   * ⌘T, the `+` at the end of a strip, and the top bar's brand `+` — all
   * unattached. The navigator's `+` passes a note, and that is the whole
   * difference between a chat that has a home in the vault and one that does
   * not: ⌘T stays instant, because ceremony on a new chat is a tax on the
   * cheapest thing the app does.
   *
   * An attachment is app state rather than something the index derives. The
   * touched-notes index learns from transcripts, and this chat has none yet —
   * it would belong to the note only after its first turn, which is exactly
   * when the reader has stopped looking for it in the spine.
   */
  const newTabIn = useCallback(
    /**
     * `seed` is what the composer opens holding — the words the palette was
     * asked to start a thread with. A thread has no name of its own until its
     * first message earns one, so "make a thread called X" can only mean "make
     * one with X ready to send", which is also why it is not sent: what you
     * typed to FIND something is rarely phrased the way you would ask it.
     */
    (_advisory: PaneIndex, noteId?: string, seed?: string) => {
      // Role-assigned, like every other open. The caller's pane is advisory:
      // a chat belongs in the thread pane, and the usual state when this fires
      // is that you are looking at a note — which is precisely when passing the
      // focused pane would drop a chat into the note strip.
      const i = paneFor('chat')
      const fresh = emptyTab()
      if (noteId) {
        const title = noteTitles.current.get(noteId) ?? nameOfPath(noteId)
        fresh.title = t('New thread · {title}', { title })
        // The note goes in as a wikilink rather than a body: the CLI runs in
        // the vault and can open the path itself. It also puts the note in the
        // transcript, so the index reaches the same conclusion the attachment
        // asserts and the two never drift.
        fresh.composer = `[[${noteId.replace(/\.md$/, '')}]] `
      } else if (seed) {
        fresh.composer = seed
      }
      const { pane, closed } = placeTab(panesRef.current[i], 'chat', fresh.id, true, () => fresh)
      setPanes((prev) => {
        const next = prev.slice() as [PaneState, PaneState]
        next[i] = pane
        dropSessions(closed, next)
        return next
      })
      setFocus(i)
      setFreshChat((was) => ({ id: fresh.id, n: (was?.n ?? 0) + 1 }))
      if (!noteId) return

      const base = stateRef.current
      if (!base) return
      const patched: Partial<AppState> = {
        attachments: { ...base.attachments, [fresh.id]: noteId }
      }
      // A chat inherits the note's lane, so a note and the chats about it
      // still read as one thing. Outside every lane's folder there is no lane
      // to inherit, and the pane's own chat lends its lane rather than none.
      const lane =
        laneOfPath(noteId, lanes)?.id ??
        (() => {
          const host = activeTab(panesRef.current[i])
          if (!host || host.kind !== 'chat') return null
          // The same resolution every other reader uses. Consulting only the
          // override map made this rung dead on any install where nobody had
          // used "move to lane" — which is most of them, since a chat's lane
          // normally comes from the paths its transcript touched. An override
          // naming a lane that is gone is passed over, as `laneOf` passes it.
          const live = (id: string | null | undefined): string | null =>
            id && lanes.some((l) => l.id === id) ? id : null
          return live(base.laneOverrides[rootOf(host.id)]) ?? live(threads.find((t) => t.id === host.id)?.lane)
        })()
      if (lane) patched.laneOverrides = { ...base.laneOverrides, [fresh.id]: lane }
      setState((prev) => (prev ? { ...prev, ...patched } : prev))
      void window.lanes.patchState(patched)
    },
    [dropSessions, lanes, threads, rootOf]
  )

  /**
   * AFTER A FIRST SETUP (main's setup.ts): the note it wrote to read first,
   * on the right, and — when the interview skill was taken — a new thread
   * holding `/get-to-know-me`, unsent. Asked once, when the window has its
   * state; main forgets it as it answers, so a reload opens on nothing new.
   */
  const welcomed = useRef(false)
  useEffect(() => {
    if (!booted || welcomed.current) return
    welcomed.current = true
    void window.lanes.setupWelcome().then(async (w) => {
      if (!w) return
      // The note beside the threads, the way it says they stand: notes right.
      const i = paneFor('chat')
      if (w.open) await followWiki(w.open, i, false, true)
      if (!w.interview) return
      const seed = '/get-to-know-me'
      // Into the blank thread a new window opens on, rather than a second one beside it.
      const blank = activeTab(panesRef.current[i])
      if (blank && blank.kind === 'chat' && blank.fresh && !blank.messages.length && !blank.composer) {
        setPanes((prev) => {
          const next = prev.slice() as [PaneState, PaneState]
          next[i] = { ...next[i], tabs: next[i].tabs.map((x) => (x.key === blank.key ? { ...x, composer: seed } : x)) }
          return next
        })
        setFocus(i)
        setFreshChat((was) => ({ id: blank.id, n: (was?.n ?? 0) + 1 }))
      } else newTabIn(0, undefined, seed)
    })
  }, [booted, followWiki, newTabIn])

  /**
   * A SAVED PROMPT, RUN: a new thread in the thread pane, sent at once, made by
   * `runOf` — the one place that says what a run is — and named for the prompt
   * and the day. With `send` false it is the words in a new thread's composer,
   * unsent, to change first: exactly the palette's NEW THREAD offer.
   *
   * The send goes through the composer's own transport, not a second one. The
   * tab is put on screen BEFORE it leaves — flushed, not left to React's time —
   * so the turn's first event has a tab to land on.
   */
  const runSaved = useCallback(
    /** `about` is a note the thread is attached to, as the navigator's `+` attaches one. */
    (prompt: SavedPrompt, send: boolean, about?: string): string | undefined => {
      const base = stateRef.current
      if (!base) return
      const i = paneFor('chat')
      if (!send) {
        newTabIn(i, undefined, prompt.text)
        return
      }
      const tab = emptyTab()
      const run = runOf(prompt, base, tab.id, Date.now())
      // Its name is its own from the start, and its session is made by the send.
      tab.title = run.title
      tab.provisional = false
      tab.fresh = false
      const { pane, closed } = placeTab(panesRef.current[i], 'chat', tab.id, true, () => tab)
      flushSync(() => {
        setPanes((prev) => {
          const next = prev.slice() as [PaneState, PaneState]
          next[i] = pane
          dropSessions(closed, next)
          return next
        })
        setFocus(i)
      })
      const patched: Partial<AppState> = {
        titleOverrides: { ...base.titleOverrides, [tab.id]: run.title },
        threadSettings: { ...base.threadSettings, [tab.id]: run.settings },
        ...(run.lane ? { laneOverrides: { ...base.laneOverrides, [tab.id]: run.lane } } : {}),
        ...(about ? { attachments: { ...base.attachments, [tab.id]: about } } : {})
      }
      setState((prev) => (prev ? { ...prev, ...patched } : prev))
      void window.lanes.patchState(patched)
      void window.lanes.send(run.options, run.text)
      return tab.id
    },
    [dropSessions, newTabIn]
  )

  /**
   * AN ARTIFACT'S THREAD, IN FRONT — where a comment's *Send* and a page's
   * draft both go. The thread attached to the artifact; else the one that last
   * wrote it, by the touched-paths index; else a new one, attached to it and
   * filed in its lane. It opens on the left, in a tab of its own, read. The
   * pane it is in, or null with no state to go on.
   */
  const artifactThread = useCallback(
    async (path: string): Promise<PaneIndex | null> => {
      const base = stateRef.current
      if (!base) return null
      const i = paneFor('chat')
      const title = artifactCacheRef.current[path]?.title ?? path.slice(path.lastIndexOf('/') + 1)
      const open = new Set(panesRef.current.flatMap((pane) => pane.tabs.filter((t) => t.kind === 'chat').map((t) => t.id)))
      const known = new Set(threads.map((t) => t.id))
      const attached = Object.entries(base.attachments)
        .filter(([id, p]) => p === path && (known.has(id) || open.has(id)))
        .map(([id]) => id)
      let target = attached[attached.length - 1] ?? null
      if (!target) target = (await window.lanes.chatsOfNote(path, true))[0]?.id ?? null
      if (target) {
        await openIn(i, 'chat', target, { newTab: true })
        // A tab restored at launch and not in front since is a title alone,
        // and the read that fills it in once it is — which resets its composer
        // and its chip — lands a moment after this. What goes in them waits
        // for that read, or it is gone as it arrives.
        for (let n = 0; n < 150; n += 1) {
          const front = activeTab(panesRef.current[i])
          if (front?.kind === 'chat' && sameThread(front.id, target) && front.hydrated) break
          await new Promise((r) => setTimeout(r, 20))
        }
      } else {
        const fresh = emptyTab()
        fresh.title = t('New thread · {title}', { title })
        const { pane, closed } = placeTab(panesRef.current[i], 'chat', fresh.id, true, () => fresh)
        flushSync(() =>
          setPanes((prev) => {
            const next = prev.slice() as [PaneState, PaneState]
            next[i] = pane
            dropSessions(closed, next)
            return next
          })
        )
        const lane = laneOfPath(path, lanes)?.id
        const patched: Partial<AppState> = {
          attachments: { ...base.attachments, [fresh.id]: path },
          ...(lane ? { laneOverrides: { ...base.laneOverrides, [fresh.id]: lane } } : {})
        }
        setState((prev) => (prev ? { ...prev, ...patched } : prev))
        void window.lanes.patchState(patched)
      }
      return i
    },
    [threads, openIn, dropSessions, lanes, sameThread]
  )

  /**
   * A COMMENT ON AN ARTIFACT, TO A THREAD — *Send* on its field, or ⇧↵ there.
   *
   * The artifact's thread (`artifactThread`), with the comment in its
   * composer: what it is about as the chip — the page, and the place on it —
   * and its words to send, under any draft already there. ⇧↵ sends it at
   * once. Either way it is marked sent, with the thread and the time, when the
   * message goes.
   */
  const sendComment = useCallback(
    async (path: string, comment: ArtifactComment, now: boolean): Promise<void> => {
      const title = artifactCacheRef.current[path]?.title ?? path.slice(path.lastIndexOf('/') + 1)
      const quote: Quote = {
        label: title,
        text: quoteLine(comment.anchor, 600) || `<${comment.anchor.tag}>`,
        artifact: { path, selector: comment.anchor.selector, comment: comment.id }
      }
      const i = await artifactThread(path)
      if (i === null) return
      flushSync(() =>
        setPanes((prev) => {
          const pane = prev[i]
          const tab = pane.tabs[pane.active]
          if (!tab || tab.kind !== 'chat') return prev
          const next = prev.slice() as [PaneState, PaneState]
          const tabs = pane.tabs.slice()
          const draft = tab.composer.trim()
          tabs[pane.active] = { ...tab, quote, composer: draft ? `${draft}\n\n${comment.text}` : comment.text }
          next[i] = { ...pane, tabs }
          return next
        })
      )
      setFocus(i)
      if (now) send(i)
      else setFreshChat((was) => ({ id: activeTab(panesRef.current[i])?.id ?? '', n: (was?.n ?? 0) + 1 }))
    },
    [artifactThread, send]
  )

  /**
   * WORDS A PAGE HANDED OVER, TO ITS THREAD — `draft`, which the pane takes
   * only while the page has the focus, and once a second at most.
   *
   * The artifact's thread (`artifactThread`), with the page's words as its
   * chip: FROM PAGE, the label the page gave them, the file, and every word,
   * to be read before anything goes. They take the chip's place — a draft
   * from the page before gives way to this one, and so does any quote — and
   * leave what is typed in the composer as it was. Nothing is sent: ↵ there
   * sends them, under whatever was typed.
   *
   * Only from the page the tab opened: a link inside it can take the frame to
   * another artifact while the tab still names the first, and that page's
   * words would be chipped under the first one's name. Main reads which page
   * the frame shows (`artifactShown`); the window cannot.
   */
  const draftFromPage = useCallback(
    async (path: string, label: string, text: string): Promise<void> => {
      if (!(await window.lanes.artifactShown(path))) return
      const title = artifactCacheRef.current[path]?.title ?? path.slice(path.lastIndexOf('/') + 1)
      const quote: Quote = { label: label || title, text, page: { path } }
      const i = await artifactThread(path)
      if (i === null) return
      flushSync(() =>
        setPanes((prev) => {
          const pane = prev[i]
          const tab = pane.tabs[pane.active]
          if (!tab || tab.kind !== 'chat') return prev
          const next = prev.slice() as [PaneState, PaneState]
          const tabs = pane.tabs.slice()
          tabs[pane.active] = { ...tab, quote }
          next[i] = { ...pane, tabs }
          return next
        })
      )
      setFocus(i)
      setFreshChat((was) => ({ id: activeTab(panesRef.current[i])?.id ?? '', n: (was?.n ?? 0) + 1 }))
    },
    [artifactThread]
  )

  /**
   * GO THROUGH AN ARTIFACT'S COMMENTS — the pass. A new thread, attached to the
   * artifact and filed in its lane, named `Comments · <title> · <day>`, sent
   * `reviewArtifactPrompt`: every open comment by its id. Each is marked sent
   * to that thread. Claude's changes come back into the page the way any
   * change to its file does.
   */
  const goThroughArtifact = useCallback(
    async (path: string): Promise<void> => {
      const notes = artifactNotesRef.current[path] ?? (await window.lanes.artifactComments(path))
      if (!notes?.ok) return
      const open = notes.comments.filter((c) => c.status === 'open')
      if (!open.length) return
      const title = artifactCacheRef.current[path]?.title ?? path.slice(path.lastIndexOf('/') + 1)
      const lane = laneOfPath(path, lanes)?.id
      const thread = runSaved(
        { id: `comments:${path}`, name: t('Comments · {title}', { title }), text: reviewArtifactPrompt(path, title, open), ...(lane ? { lane } : {}) },
        true,
        path
      )
      if (!thread) return
      for (const c of open) await artifactComment(path, { kind: 'send', id: c.id, thread })
    },
    [lanes, runSaved, artifactComment]
  )
  /**
   * GO THROUGH A NOTE'S COMMENTS — the pass.
   *
   * The note's words are handed over and written first, every one of them, so
   * Claude reads the note you see. Then a new thread, attached to the note and
   * filed in its lane, named `Comments · <note> · <day>` — one per pass, so each
   * review has its own record and the note's chats list them — sent the prompt
   * `reviewPrompt` makes, listing every open comment. It runs in the app's
   * safety mode: Standard makes the edits, Guarded asks for each one. Claude's
   * edits come back into the open note the way any change from outside does.
   */
  const goThrough = useCallback(
    async (path: string) => {
      window.dispatchEvent(new Event('lanes:settle'))
      await flushSave(path)
      for (let i = 0; i < 100 && writing.current.has(path); i += 1) await new Promise((r) => setTimeout(r, 20))
      const read = await window.lanes.note(path)
      const body = read?.body ?? noteCacheRef.current[path]?.body ?? ''
      const comments = findComments(body)
      if (!comments.length) return
      // Its title as just read: a note made a moment ago is not in the list yet.
      const title = read?.title ?? noteTitles.current.get(path) ?? nameOfPath(path)
      const lane = laneOfPath(path, lanes)?.id
      runSaved(
        { id: `comments:${path}`, name: t('Comments · {title}', { title }), text: reviewPrompt(path, body, comments), ...(lane ? { lane } : {}) },
        true,
        path
      )
    },
    [flushSave, lanes, runSaved]
  )
  const runPrompt = useCallback(
    (promptId: string, send: boolean) => {
      const prompt = stateRef.current?.prompts.find((p) => p.id === promptId)
      if (prompt) runSaved(prompt, send)
    },
    [runSaved]
  )
  /**
   * A vault skill, run the way a person runs one at the terminal: `/morning`,
   * which the CLI expands into the skill itself — verified over stream-json
   * before this row existed. It is a prompt nobody had to keep: its words are
   * the command, its name says so in the thread's title, and it is filed in
   * the lane its own name points at. ⇧↵ leaves `/morning ` in the composer,
   * with room after it for what to tell it.
   */
  const runSkill = useCallback(
    (id: string, send: boolean) => {
      const skill = skills.find((s) => s.id === id)
      if (!skill) return
      runSaved(
        {
          id: `skill:${id}`,
          name: `/${id}`,
          text: send ? `/${id}` : `/${id} `,
          ...(skill.lane ? { lane: skill.lane } : {})
        },
        send
      )
    },
    [skills, runSaved]
  )

  /**
   * A SCHEDULED RUN'S TAB, made behind whatever is in front: the answer is
   * coming in it, and the strip's own glyph says when it lands. `live` is a run
   * starting now, whose stream fills the tab — so it is put there before the
   * turn's first event, flushed rather than left to React's time. Otherwise it
   * ran with no window, and is read from disk when it reaches the front.
   */
  const placeRun = useCallback(
    (promptId: string, run: PromptRun, title: string, live: boolean) => {
      const tab = emptyTab()
      tab.id = run.sessionId
      tab.title = title
      tab.provisional = false
      tab.fresh = false
      if (!live) {
        tab.hydrated = false
        tab.unseen = true
        if (run.outcome === 'asked' && run.ask) tab.ask = run.ask
      }
      flushSync(() => {
        setPanes((prev) => {
          const i = paneFor('chat')
          const { pane, closed } = placeBehind(prev[i], tab)
          if (pane === prev[i]) return prev
          const next = prev.slice() as [PaneState, PaneState]
          next[i] = pane
          dropSessions(closed, next)
          return next
        })
      })
      void window.lanes.runShown(promptId)
    },
    [dropSessions]
  )

  /*
   * Main's runs, told to the window. What main wrote for the run — its name,
   * its thread's model and effort, its lane, its record — is merged in here,
   * key by key, and never written back: main is the one writer of a run.
   */
  /** Runs told before the window had booted: placed once it has, or the restored tabs would replace them. */
  const earlyRuns = useRef<RanNotice[]>([])
  useEffect(
    () =>
      window.lanes.onRan((n) => {
        if (!stateRef.current) {
          earlyRuns.current.push(n)
          return
        }
        setState((prev) =>
          prev
            ? {
                ...prev,
                titleOverrides: { ...prev.titleOverrides, [n.sessionId]: n.title },
                threadSettings: { ...prev.threadSettings, [n.sessionId]: n.settings },
                ...(n.lane ? { laneOverrides: { ...prev.laneOverrides, [n.sessionId]: n.lane } } : {}),
                runs: { ...prev.runs, [n.promptId]: n.run }
              }
            : prev
        )
        placeRun(n.promptId, n.run, n.title, true)
      }),
    [placeRun]
  )
  /*
   * STARTED ON YOUR IPHONE, offered when you are back (components/FromPhone.tsx).
   * Main keeps the threads the phone started until each is opened here, and
   * says when you come back to the Mac (src/main/fromPhone.ts). Coming back
   * with any on the list raises the card; opening the app is coming back too.
   * The card goes once the list is empty — opened, from it or from anywhere,
   * or let go — and comes up again only at the next return with something on
   * the list, so a thread started while you sit here waits for that.
   */
  const [phoneList, setPhoneList] = useState<PhoneStarted[]>([])
  const phoneListRef = useRef<PhoneStarted[]>([])
  const [phonePing, setPhonePing] = useState(false)
  useEffect(() => {
    let alive = true
    const take = (l: PhoneStarted[]): void => {
      phoneListRef.current = l
      setPhoneList(l)
      if (!l.length) setPhonePing(false)
    }
    void window.lanes.fromPhone().then((l) => {
      if (!alive) return
      take(l)
      if (l.length) setPhonePing(true)
    })
    const offList = window.lanes.onFromPhone(take)
    const offBack = window.lanes.onBack(() => {
      if (phoneListRef.current.length) setPhonePing(true)
    })
    return () => {
      alive = false
      offList()
      offBack()
    }
  }, [])
  const phoneOffers = useMemo(
    () => (phonePing ? offersOf(phoneList, named, Date.now()) : []),
    [phonePing, phoneList, named]
  )
  /** Off the card at once, and off main's list: opened from it, or let go. */
  const phoneDone = useCallback((ids: string[]) => {
    const left = phoneListRef.current.filter((x) => !ids.includes(x.id))
    phoneListRef.current = left
    setPhoneList(left)
    if (!left.length) setPhonePing(false)
    void window.lanes.fromPhoneDone(ids)
  }, [])
  /** Each in a tab of its own in the thread pane, the oldest first, so the newest is the one in front. */
  const openFromPhone = useCallback(
    async (ids: string[]) => {
      phoneDone(ids)
      for (const id of [...ids].reverse()) await openIn(0, 'chat', id, { newTab: true })
    },
    [phoneDone, openIn]
  )

  /*
   * A thread the phone started into a lane (src/main/link.ts). Main has kept
   * the lane already; it is merged in here so the next patch from this window,
   * made from what the window holds, does not drop it.
   */
  useEffect(
    () =>
      window.lanes.onFiled(({ sessionId, lane }) =>
        setState((prev) => (prev ? { ...prev, laneOverrides: { ...prev.laneOverrides, [sessionId]: lane } } : prev))
      ),
    []
  )
  /*
   * A thread main named (src/main/index.ts `nameFromPhone`): one the phone
   * started or wrote into, which no tab here was there to name. Merged in as a
   * filing is, so this window's next patch keeps it, and a tab it is open in
   * takes the name; `naming` holds it, so the window does not name it again.
   *
   * Held until this window's state has it, too. A name told while the window
   * is still booting lands on no state, and the state the boot then sets was
   * read before main kept the name — so the next title this window patched
   * would have been made without it, and taken it off the disk again.
   */
  const toldNames = useRef(new Map<string, string>())
  useEffect(
    () =>
      window.lanes.onNamed(({ sessionId, title }) => {
        naming.current.add(sessionId)
        toldNames.current.set(sessionId, title)
        patchThread(sessionId, () => ({ title, provisional: false }))
        setState((prev) =>
          prev ? { ...prev, titleOverrides: { ...prev.titleOverrides, [sessionId]: title } } : prev
        )
      }),
    [patchThread]
  )
  useEffect(() => {
    if (!state || !toldNames.current.size) return
    const missing: Record<string, string> = {}
    for (const [id, title] of toldNames.current) {
      if (state.titleOverrides?.[id] !== title) missing[id] = title
      toldNames.current.delete(id)
    }
    if (Object.keys(missing).length)
      setState((prev) => (prev ? { ...prev, titleOverrides: { ...prev.titleOverrides, ...missing } } : prev))
  }, [state])
  useEffect(
    () =>
      window.lanes.onMarks((marks) => {
        if (Array.isArray(marks)) setState((prev) => (prev ? { ...prev, marks } : prev))
      }),
    []
  )
  useEffect(
    () =>
      window.lanes.onRuns(({ promptId, run }) =>
        setState((prev) => (prev ? { ...prev, runs: { ...prev.runs, [promptId]: run } } : prev))
      ),
    []
  )

  /**
   * A blank tab in the note pane: a note tab with no note in it yet, showing
   * the empty surface. Selecting anything from it REPLACES it — `placeTab` with
   * `newTab: false` keeps the key, so the tab you opened is the tab you read.
   */
  const newBlankTab = useCallback(() => {
    const blank = blankNoteTab()
    const { pane, closed } = placeTab(panesRef.current[1], 'note', blank.id, true, () => blank)
    setPanes((prev) => {
      const next = prev.slice() as [PaneState, PaneState]
      next[1] = pane
      dropSessions(closed, next)
      return next
    })
    setSplit(true)
    setFocus(1)
  }, [dropSessions])

  /**
   * ⌘W. Arrives as an IPC rather than a keydown because it is a menu
   * accelerator (see buildMenu in the main process).
   *
   * It closes the tab, full stop — the same thing the ✕ does and the same thing
   * the tab menu's own row advertises. It used to refuse the last one, back
   * when a pane always had to show something; now a pane may close to empty and
   * its empty state is a real destination, so refusing would make ⌘W the one
   * path that disagrees with the two controls named after it.
   */
  /*
   * READ ALOUD (lib/reader.ts). Edit → Speech's ⌥⌘R pauses and goes on with
   * what is being read, and with nothing being read reads the pane that has
   * the focus: its note, or its thread's latest reply. ⌥⌘. stops. Menu
   * accelerators, like ⌘W, so they reach here with the caret anywhere.
   */
  useEffect(() => installReaderMarks(), [])
  useEffect(() => {
    configureReader({
      voices: state?.speechVoices ?? {},
      rate: speedOf(state?.speechRate),
      prefer: navigator.languages,
      engine: state?.speechEngine === 'elevenlabs' ? 'elevenlabs' : 'mac',
      eleven: {
        voices: Object.fromEntries(Object.entries(state?.elevenVoices ?? {}).map(([l, v]) => [l, v?.id])),
        model: state?.elevenModel ?? 'eleven_multilingual_v2'
      }
    })
  }, [state?.speechVoices, state?.speechRate, state?.speechEngine, state?.elevenVoices, state?.elevenModel])
  useEffect(() => {
    return window.lanes.onReadAloud((what) => {
      if (what === 'stop') stopReading()
      else readOrToggle(focus)
    })
  }, [focus])
  /** The status bar's title: what is being read, brought in front. */
  const goToReading = useCallback(
    (target: ReadTarget) => {
      if (target.kind === 'note') void openIn(1, 'note', target.path)
      else void openIn(0, 'chat', target.id)
    },
    [openIn]
  )
  const readingRate = useCallback(
    (rate: number) => {
      setRate(rate)
      patch({ speechRate: rate })
    },
    [patch]
  )

  useEffect(() => {
    return window.lanes.onCloseTab(() => {
      const i: PaneIndex = focus
      const pane = panesRef.current[i]
      if (pane.tabs.length) {
        closeTabIn(i, pane.active)
        return
      }
      // Already empty: ⌘W on the note pane closes the split rather than
      // doing nothing at all.
      if (split && i === 1) {
        setSplit(false)
        setFocus(0)
      }
    })
  }, [split, focus, closeTabIn])

  /**
   * ⌃⇥ and ⌃⇧⇥ — step through the focused pane's strip, wrapping at both ends.
   * Routed through `selectTab` rather than setting `active` directly, so a tab
   * restored on launch still hydrates when you land on it.
   */
  const cycleTab = useCallback(
    (i: PaneIndex, delta: number) => {
      const { tabs, active } = panesRef.current[i]
      if (tabs.length < 2) return
      selectTab(i, (active + delta + tabs.length) % tabs.length)
    },
    [selectTab]
  )

  const toggleSplit = useCallback(() => {
    setSplit((was) => {
      // Neither direction moves you. Opening the split brings the other pane
      // into view beside the one you are in; closing it keeps the one you are
      // in — the note pane holds notes and nothing else, so a toggle that
      // always landed on the left was a toggle that threw away what you were
      // reading. The exception is an empty pane, which is not a place to be
      // left alone on screen.
      if (was) setFocus((f) => (panesRef.current[f]?.tabs.length ? f : 0))
      return !was
    })
  }, [])

  /* ---------- the graph ---------- */

  /**
   * The graph, on the right, in a tab of its own — or the tab it already has.
   * Opened from a note, it centres on that note, ringed: where you were is
   * where the picture starts.
   */
  const openGraph = useCallback(() => {
    const front = activeTab(panesRef.current[1])
    if (front?.kind === 'note' && front.id) setGraphAim((was) => ({ path: front.id, n: (was?.n ?? 0) + 1 }))
    void openIn(1, 'graph', GRAPH_ID, { newTab: true })
  }, [openIn])

  /**
   * ⌥3, and the top bar's chip: show the graph, or put it away — the same
   * errand ⌥1 and ⌥2 run for the rail and the second pane. Put away is
   * closed, which costs nothing: the pane keeps where every note stood, and
   * the graph comes back as it was. A pinned graph is not closed by a toggle;
   * the tab beside it comes forward instead.
   */
  const toggleGraph = useCallback(() => {
    const right = panesRef.current[1]
    const front = activeTab(right)
    const shown = split || focus === 1
    if (front?.kind !== 'graph' || !shown) {
      openGraph()
      return
    }
    if (!front.pinned) closeTabIn(1, right.active)
    else if (right.tabs.length > 1) selectTab(1, right.active === 0 ? 1 : right.active - 1)
  }, [split, focus, openGraph, closeTabIn, selectTab])

  /* ---------- a plugin's sections ---------- */

  /**
   * A plugin's section, on the right in a tab of its own — or the tab it has.
   * And its key (⌥7 to ⌥9, as its manifest asks): shown, or put away, the
   * errand ⌥5 runs for the graph. A pinned section is not closed by its key;
   * the tab beside it comes forward instead.
   */
  const openSection = useCallback(
    (id: string, here = false) => {
      const at = readSectionTabId(id)
      const inPane = (): void => {
        setFocus(1)
        void openIn(1, 'plugin', id, { newTab: true })
      }
      // In a window of its own already: that window comes forward, and the pane stays as it is.
      if (here || !at || !sectionWindows.includes(id)) return inPane()
      void window.lanes.pluginWindowFocus(at.plugin, at.section).then((there) => {
        if (!there) inPane()
      })
    },
    [openIn, sectionWindows]
  )
  /**
   * A section into a window of its own — its screen's own button, or ⇧ and its
   * key: the window opens (or comes forward), and its tab here closes, so the
   * section has one place at a time. Put back from the window, it opens here again.
   */
  const detachSection = useCallback(
    (id: string) => {
      const at = readSectionTabId(id)
      if (!at) return
      void window.lanes.pluginDetach(at.plugin, at.section).then((ok) => {
        if (!ok) return
        for (const i of [0, 1] as PaneIndex[]) {
          const ti = panesRef.current[i].tabs.findIndex((x) => x.kind === 'plugin' && x.id === id)
          if (ti >= 0) closeTabIn(i, ti)
        }
      })
    },
    [closeTabIn]
  )
  const toggleSection = useCallback(
    (id: string) => {
      const right = panesRef.current[1]
      const front = activeTab(right)
      const shown = split || focus === 1
      if (front?.kind !== 'plugin' || front.id !== id || !shown) {
        openSection(id)
        return
      }
      if (sectionWindows.includes(id)) {
        // In its window too (opened there after this tab): the window is where it lives.
        openSection(id)
        return
      }
      if (!front.pinned) closeTabIn(1, right.active)
      else if (right.tabs.length > 1) selectTab(1, right.active === 0 ? 1 : right.active - 1)
    },
    [split, focus, openSection, closeTabIn, selectTab, sectionWindows]
  )
  /** The section a key opens: the first plugin that is on and asks for it. */
  const sectionForKey = useCallback((key: string): string | null => {
    for (const p of pluginsRef.current) {
      if (!p.enabled) continue
      const sec = p.sections.find((x) => x.key === key)
      if (sec) return sectionTabId(p.id, sec.id)
    }
    return null
  }, [])
  /**
   * Words a section's screen handed over (`ui/message`): put in the thread
   * pane's composer, after what is there, never sent — the person reads them
   * and sends them, or not. With no thread in front, a new one holds them.
   */
  const draftFromPlugin = useCallback(
    (id: string, text: string) => {
      const i = paneFor('chat')
      const title = sectionNamed(pluginsRef.current, id) ?? id
      const front = activeTab(panesRef.current[i])
      if (!front || front.kind !== 'chat' || front.pending) {
        const fresh = emptyTab()
        fresh.title = t('New thread · {title}', { title })
        fresh.composer = text
        const { pane, closed } = placeTab(panesRef.current[i], 'chat', fresh.id, true, () => fresh)
        flushSync(() =>
          setPanes((prev) => {
            const next = prev.slice() as [PaneState, PaneState]
            next[i] = pane
            dropSessions(closed, next)
            return next
          })
        )
      } else {
        flushSync(() =>
          setPanes((prev) => {
            const pane = prev[i]
            const tab = pane.tabs[pane.active]
            if (!tab || tab.kind !== 'chat') return prev
            const next = prev.slice() as [PaneState, PaneState]
            const tabs = pane.tabs.slice()
            tabs[pane.active] = { ...tab, composer: tab.composer.trim() ? `${tab.composer.trimEnd()}\n\n${text}` : text }
            next[i] = { ...pane, tabs }
            return next
          })
        )
      }
      setStage(false)
      setFocus(i)
      setFreshChat((was) => ({ id: activeTab(panesRef.current[i])?.id ?? '', n: (was?.n ?? 0) + 1 }))
    },
    [dropSessions]
  )

  /**
   * A thread a section's screen started (`lanes/thread-new`, its "Work on
   * this with Claude"): a new thread in the threads' pane, named as the
   * screen asked, its words sent as the first message at once — the person
   * pressed for exactly this, on the screen, a moment ago.
   */
  const threadFromPlugin = useCallback(
    (id: string, text: string, title: string) => {
      const i = paneFor('chat')
      const fresh = emptyTab()
      fresh.title = title || t('New thread · {title}', { title: sectionNamed(pluginsRef.current, id) ?? id })
      // the screen's name stands, rather than the opening words; a name Haiku or the CLI gives it later still wins
      if (title) fresh.provisional = false
      fresh.composer = text
      const { pane, closed } = placeTab(panesRef.current[i], 'chat', fresh.id, true, () => fresh)
      flushSync(() =>
        setPanes((prev) => {
          const next = prev.slice() as [PaneState, PaneState]
          next[i] = pane
          dropSessions(closed, next)
          return next
        })
      )
      setStage(false)
      setFocus(i)
      send(i)
    },
    [dropSessions, send]
  )

  /*
   * What a section's own window hands this one: put it back in a pane; words
   * for a thread's composer (its Ask Claude); a ritual's thread in front; a
   * thread it started.
   */
  useEffect(() => {
    const offs = [
      window.lanes.onPluginOpenHere((id) => openSection(id, true)),
      window.lanes.onPluginDraft((d) => draftFromPlugin(d.id, d.text)),
      window.lanes.onPluginThread((sessionId) => openThread(sessionId, paneFor('chat'))),
      window.lanes.onPluginStart((d) => threadFromPlugin(d.id, d.text, d.title))
    ]
    return () => offs.forEach((off) => off())
  }, [openSection, draftFromPlugin, openThread, threadFromPlugin])

  /*
   * THE QUICK PROMPT (shared/quick.ts): the panel its key brings up over any
   * app, and this window, which does the sending.
   *
   * Main is told which thread is open here — the thread pane's tab in front,
   * once it has been sent to — each time that changes, so the panel can name
   * it as it comes up without asking.
   */
  const quickFront = activeTab(panes[paneFor('chat')])
  const quickId = quickFront?.kind === 'chat' && !quickFront.fresh ? quickFront.id : null
  const quickTitle = quickId ? (quickFront?.title ?? '') : ''
  useEffect(() => {
    void window.lanes.quickTarget(quickId, quickTitle)
  }, [quickId, quickTitle])

  /**
   * Words for a thread that is open in a tab, sent as its own composer would
   * send them — but past the composer, which may hold a draft of its own that
   * these words are no part of. A thread running elsewhere (the phone) takes
   * nothing: the words wait in its composer, and the note over it says why.
   */
  const sendWords = useCallback(
    (i: PaneIndex, ti: number, text: string) => {
      const tab = panesRef.current[i].tabs[ti]
      if (!tab || tab.kind !== 'chat') return
      const keep = (): void => {
        const now = panesRef.current[i].tabs.findIndex((x) => x.kind === 'chat' && x.id === tab.id)
        if (now < 0) return
        const was = panesRef.current[i].tabs[now].composer
        patchTabAt(i, now, { composer: was.trim() ? `${was.trimEnd()}\n\n${text}` : text })
        nudgeAway(tab.id)
      }
      if (awayRef.current.has(tab.id)) {
        keep()
        return
      }
      void window.lanes.send(optionsFor(tab.id, { fresh: false }), text).then((id) => {
        if (id === null) keep()
      })
    },
    [patchTabAt, nudgeAway, optionsFor]
  )

  /**
   * The words the panel sent, taken from main once. `new`: a thread of their
   * own in the threads' pane, sent at once — the person pressed ↵ on exactly
   * this a moment ago. `open`: the thread the panel named, wherever its tab
   * now stands; closed meanwhile, it is opened again first.
   */
  const fromQuick = useCallback(async () => {
    const q = await window.lanes.quickTake()
    if (!q) return
    const i = paneFor('chat')
    const tabOf = (): number => panesRef.current[i].tabs.findIndex((x) => x.kind === 'chat' && x.id === q.thread)
    if (q.where === 'open' && q.thread) {
      let ti = tabOf()
      if (ti < 0) {
        await openThread(q.thread, i, { newTab: true })
        ti = tabOf()
      }
      if (ti >= 0 && !panesRef.current[i].tabs[ti].fresh) {
        flushSync(() =>
          setPanes((prev) => {
            const next = prev.slice() as [PaneState, PaneState]
            next[i] = { ...prev[i], active: ti }
            return next
          })
        )
        setStage(false)
        setFocus(i)
        sendWords(i, ti, q.text)
        return
      }
    }
    const fresh = emptyTab()
    fresh.composer = q.text
    const { pane, closed } = placeTab(panesRef.current[i], 'chat', fresh.id, true, () => fresh)
    flushSync(() =>
      setPanes((prev) => {
        const next = prev.slice() as [PaneState, PaneState]
        next[i] = pane
        dropSessions(closed, next)
        return next
      })
    )
    setStage(false)
    setFocus(i)
    send(i)
  }, [openThread, sendWords, dropSessions, send])
  useEffect(() => window.lanes.onQuickPrompt(() => void fromQuick()), [fromQuick])
  // A window made again for the words (it was closed) takes them once its state is in.
  const quickReady = Boolean(state)
  useEffect(() => {
    if (!quickReady) return
    const n = window.setTimeout(() => void fromQuick(), 400)
    return () => window.clearTimeout(n)
  }, [quickReady])

  /** Whether home is what the right pane is showing, on screen. */
  const homeShown = (() => {
    const front = activeTab(panes[1])
    return Boolean(state?.homeArtifact) && front?.kind === 'artifact' && front.id === state?.homeArtifact && (split || focus === 1)
  })()
  /**
   * ⌥4, and the top bar's house: the artifact made home. Not open, it opens
   * on the right in a tab of its own; open behind another tab, its tab comes
   * forward; in front, its page goes back to its overview — scrolled to the
   * top, its kept place forgotten, its `onHome` run. Never closed by it: home
   * is where you go, not a thing you put away. Gone from the vault, its tab
   * says so. `pressed`: asked by the window's own chip or key, rather than
   * by a page passing ⌥4 on.
   */
  const goHome = useCallback(async (pressed = true) => {
    const home = stateRef.current?.homeArtifact
    if (!home) return
    const front = activeTab(panesRef.current[1])
    if (front?.kind === 'artifact' && front.id === home && (split || focus === 1)) {
      setHomeAsked((was) => ({ path: home, n: (was?.n ?? 0) + 1, pressed }))
      return
    }
    // What was known of it may be from before it went.
    if (!(await window.lanes.artifactInfo(home))) {
      setArtifactCache((prev) => {
        const { [home]: _gone, ...rest } = prev
        return rest
      })
    }
    void openIn(1, 'artifact', home, { newTab: true, evenGone: true })
  }, [split, focus, openIn])

  /*
   * ⌥3: THE RIGHT PANE, AND THE WHOLE WINDOW. The pane with the artifact in
   * front is given the window — the rail, the thread pane and the status line
   * put away, its tab row kept, the page's head folded — and ⌥3 again, ⤡ at
   * the end of the tab row, ⌥1, ⌥2, ⌥⇥ or ⌘\ gives it all back as it was.
   * With no artifact in front, home comes forward to take it; with no home,
   * the nearest artifact tab on the right; with none, nothing. It stays while
   * you move about in the pane — another tab, ⌘T, a page opened from ⌘O, the
   * Pages bar or ⌥⌘1–9 — and ends of itself when a thread is opened, which
   * needs the thread pane, or the pane's last tab is closed.
   */
  const stageOn = useCallback(async () => {
    const right = panesRef.current[1]
    const front = activeTab(right)
    let path: string | null = front?.kind === 'artifact' && front.id ? front.id : null
    // A plugin's section in front takes the whole window as a page does.
    if (front?.kind === 'plugin') {
      setFocus(1)
      setStage(true)
      return
    }
    if (!path) {
      const home = stateRef.current?.homeArtifact
      const near = right.tabs
        .map((t, i) => ({ t, i, d: Math.abs(i - right.active) }))
        .filter(({ t }) => t.kind === 'artifact' && t.id)
        .sort((a, b) => a.d - b.d)[0]
      if (home) {
        await goHome()
        path = home
      } else if (near) {
        selectTab(1, near.i)
        path = near.t.id
      }
    }
    if (!path) return
    setFocus(1)
    setStage(true)
  }, [goHome, selectTab])
  const stageRef = useRef(stage)
  stageRef.current = stage
  const toggleStage = useCallback(() => {
    if (stageRef.current) setStage(false)
    else void stageOn()
  }, [stageOn])
  /** ⌥0, and the sign at the end of every tab row: the bars folded away, or brought back. */
  const toggleSlim = useCallback(() => {
    patch({ slimBars: !stateRef.current?.slimBars })
  }, [patch])
  /*
   * BOOKMARKS: THE PAGES STARRED. A page is starred as a note is — ☆ in its
   * head, *Star this page* on its tab, ☆ in the Pages bar — in the one store
   * of stars, and then it is a card in the Pages bar (⌥6) and a tile on its
   * strip when that is kept at the edge, a row in the rail's Starred, first in
   * ⌘O, and ⌥⌘1–9 away, counted in the order the bar gives them — dragged
   * there, or ⌥↑ ⌥↓. Opened, it comes forward on the right in the tab it has,
   * or a tab of its own; with the right pane given the whole window, it stays
   * so. See PagesBar.tsx.
   */
  const pagePaths = useMemo(() => new Set(allArtifacts.map((a) => a.path)), [allArtifacts])
  const starredPages = useMemo(() => starredPagesOf(state?.marks ?? [], pagePaths), [state?.marks, pagePaths])
  const openPage = useCallback(
    (path: string) => {
      setFocus(1)
      void openIn(1, 'artifact', path, { newTab: true })
    },
    [openIn]
  )
  const openStarred = useCallback(
    (n: number) => {
      const path = starredPages[n]
      if (path) openPage(path)
    },
    [starredPages, openPage]
  )
  /** A page starred, or its star taken off: the one store of stars. */
  const starPage = useCallback(
    (path: string) => {
      const marks = stateRef.current?.marks ?? []
      patch({ marks: marks.includes(path) ? marks.filter((m) => m !== path) : [...marks, path] })
    },
    [patch]
  )
  /** A starred page put at place `to` among them: the order ⌥⌘1–9 count in. */
  const movePage = useCallback(
    (path: string, to: number) => {
      const marks = stateRef.current?.marks ?? []
      const next = movePageStar(marks, pagePaths, path, to)
      if (next.some((m, i) => m !== marks[i])) patch({ marks: next })
    },
    [patch, pagePaths]
  )
  const barPageOf = useCallback(
    (path: string): BarPage => {
      const a = allArtifacts.find((x) => x.path === path)
      return {
        path,
        title: artifactCache[path]?.title ?? a?.title ?? path.slice(path.lastIndexOf('/') + 1),
        folder: a?.folder ?? path.split('/').slice(0, -1).join('/'),
        edited: a?.edited ?? artifactCache[path]?.edited ?? 0
      }
    },
    [allArtifacts, artifactCache]
  )
  /** The pages the bar keeps a snapshot of: the starred, and home. */
  const keptPaths = useMemo(() => {
    const home = state?.homeArtifact
    return new Set(home && pagePaths.has(home) ? [home, ...starredPages] : starredPages)
  }, [starredPages, state?.homeArtifact, pagePaths])

  /*
   * THE BAR'S SNAPSHOTS. Each card shows its page as it last looked in front
   * of you. While a page the bar keeps is in front, settled, and nothing is
   * drawn over it — a menu, the palette, the bar itself would be in the
   * picture — main takes the part of the window it is drawn in (pageShots.ts):
   * a moment after it says hello or comes forward, every half minute while it
   * stays, and just before the bar comes out. Kept by main, so a relaunch
   * shows them as they were.
   */
  const [shots, setShots] = useState<Record<string, PageShot>>({})
  const shotAt = useRef<Record<string, number>>({})
  const shotBusy = useRef(false)
  const keptRef = useRef(keptPaths)
  keptRef.current = keptPaths
  const shootFront = useCallback(async (minAge: number): Promise<void> => {
    if (shotBusy.current || !document.hasFocus() || document.visibilityState !== 'visible') return
    const body = document.querySelector<HTMLElement>('[data-pane="1"] [data-artifact]')
    const path = body?.getAttribute('data-artifact')
    if (!body || !path || !keptRef.current.has(path)) return
    if (Date.now() - (shotAt.current[path] ?? 0) < minAge) return
    const frame = body.querySelector<HTMLIFrameElement>('iframe[data-artifact-frame]')
    if (!frame) return
    const r = frame.getBoundingClientRect()
    const x = Math.max(0, Math.ceil(r.left))
    const y = Math.max(0, Math.ceil(r.top))
    const w = Math.min(Math.floor(r.right), window.innerWidth) - x
    const h = Math.min(Math.floor(r.bottom), window.innerHeight) - y
    if (w < 40 || h < 40) return
    const clear = [
      [0.5, 0.5],
      [0.08, 0.08],
      [0.92, 0.08],
      [0.08, 0.92],
      [0.92, 0.92]
    ].every(([fx, fy]) => document.elementFromPoint(x + w * fx, y + h * fy) === frame)
    if (!clear) return
    shotBusy.current = true
    try {
      const got = await window.lanes.pageShot(path, { x, y, w, h })
      if (got) {
        shotAt.current[path] = got.at
        setShots((was) => ({ ...was, [path]: got }))
      }
    } finally {
      shotBusy.current = false
    }
  }, [])
  // Those kept from before, for the pages kept now.
  useEffect(() => {
    const want = [...keptPaths].filter((p) => !shots[p])
    if (!want.length) return
    let live = true
    void window.lanes.pageShots(want).then((got) => {
      if (!live || !Object.keys(got).length) return
      for (const [p, v] of Object.entries(got)) shotAt.current[p] ??= v.at
      setShots((was) => ({ ...got, ...was }))
    })
    return () => {
      live = false
    }
    // Asked again only when the pages kept change.
  }, [keptPaths])
  // A kept page come forward, or said hello: a moment to settle, then taken.
  const frontPage = (() => {
    const tab = activeTab(panes[1])
    return tab?.kind === 'artifact' && tab.id ? tab.id : null
  })()
  useEffect(() => {
    if (!frontPage || !keptPaths.has(frontPage)) return
    const t1 = window.setTimeout(() => void shootFront(8000), 1200)
    const t2 = window.setInterval(() => void shootFront(25000), 30000)
    return () => {
      window.clearTimeout(t1)
      window.clearInterval(t2)
    }
  }, [frontPage, keptPaths, shootFront])
  const shootSoon = useCallback(
    (minAge: number, ms = 1200) => {
      window.setTimeout(() => void shootFront(minAge), ms)
    },
    [shootFront]
  )

  /** The Pages bar out, with the page in front taken first while nothing covers it. */
  const pagesBarRef = useRef(pagesBar)
  pagesBarRef.current = pagesBar
  const togglePagesBar = useCallback(() => {
    if (pagesBarRef.current) {
      setPagesBar(false)
      shootSoon(8000, 500)
      return
    }
    pagesBarRef.current = true
    void Promise.race([shootFront(3000), new Promise((r) => window.setTimeout(r, 250))]).then(() => setPagesBar(true))
  }, [shootFront, shootSoon])
  const closePagesBar = useCallback(() => {
    setPagesBar(false)
    shootSoon(8000, 500)
  }, [shootSoon])

  /** The whole window given to the right pane, on screen now: it has a tab to show. */
  const staged = stage && panes[1].tabs.length > 0
  /*
   * The thread pane folding away beside the note pane, and coming back, slid
   * rather than cut (PaneSlot.tsx). Said as what is on screen, the same way
   * `shown` says it below: a hook, so it is asked before the first render's
   * early return.
   */
  const fold = usePaneSlide(
    staged ? 'page' : split ? '0,1' : String(focus),
    Math.min(0.8, Math.max(0.2, state?.splitRatio ?? 0.5))
  )
  // The right pane's last tab closed: nothing to give the window to.
  useEffect(() => {
    if (stage && panes[1].tabs.length === 0) setStage(false)
  }, [stage, panes])

  /*
   * THE PANE A CLICK ON A PAGE WENT INTO. A click on an artifact's page is a
   * click in its frame, which the window never hears — so the focus stayed on
   * whichever pane was clicked last, and ⌘W, ⌘F and ⌘1–9 went there: closing
   * a thread's tab, say, with the caret on the page beside it. The window
   * does hear its own blur as the frame takes the caret, and the frame is the
   * active element then: its pane is the pane.
   */
  useEffect(() => {
    let t = 0
    const onBlur = (): void => {
      window.clearTimeout(t)
      t = window.setTimeout(() => {
        const el = document.activeElement
        if (!(el instanceof HTMLIFrameElement)) return
        const at = el.closest('[data-pane]')?.getAttribute('data-pane')
        if (at === '0' || at === '1') setFocus(Number(at) as PaneIndex)
      }, 0)
    }
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('blur', onBlur)
      window.clearTimeout(t)
    }
  }, [])

  /**
   * One of the window's keys, typed with the caret in a page that did not
   * take it: run as if typed in the window — the same keydown, to the same
   * handler, so it does exactly what it does there — and in the page's own
   * pane. The caret is in the page, so its pane is the one you are in, even
   * when the window never heard you go there: a click into a page while
   * another app was in front moves the caret into the page with no blur for
   * the window to hear, and ⌘1 or ⌃⇥ then went to the tabs of the pane
   * clicked before — with the page given the whole pane, there is no tab row
   * left to click to put that right.
   */
  const keyPane = useRef<PaneIndex | null>(null)
  const keyFromPage = useCallback((key: WindowKey) => {
    const at = document.activeElement?.closest('[data-pane]')?.getAttribute('data-pane')
    const i = at === '0' || at === '1' ? (Number(at) as PaneIndex) : null
    if (i !== null) setFocus(i)
    keyPane.current = i
    try {
      window.dispatchEvent(new KeyboardEvent('keydown', windowKeyEvent(key)))
    } finally {
      keyPane.current = null
    }
  }, [])
  /**
   * *Hide the header* and *Show the header*, on a page's tab: the page put in
   * the list of those drawn with their head folded, or taken out.
   */
  const headFor = useCallback((path: string, on: boolean) => {
    patch({ fullArtifacts: fullWith(stateRef.current?.fullArtifacts ?? [], path, on) })
  }, [patch])

  /*
   * ⌘R: the page in front loaded again, as ↻ does — the focused pane's, or
   * the right pane's when the focused one shows none. With no page in front
   * it is the window loaded again, as ⌘R always was.
   */
  useEffect(() => {
    return window.lanes.onReloadPage(() => {
      const pick = (i: PaneIndex): string | null => {
        const t = activeTab(panesRef.current[i])
        return t?.kind === 'artifact' && t.id ? t.id : null
      }
      // A plugin's section in front is loaded again as a page is.
      const section = (i: PaneIndex): string | null => {
        const t = activeTab(panesRef.current[i])
        return t?.kind === 'plugin' ? t.id : null
      }
      const path = pick(focus) ?? pick(1)
      const sec = path ? null : (section(focus) ?? section(1))
      if (path) setArtifactReloads((prev) => ({ ...prev, [path]: (prev[path] ?? 0) + 1 }))
      else if (sec) setPluginReloads((prev) => ({ ...prev, [sec]: (prev[sec] ?? 0) + 1 }))
      else window.location.reload()
    })
  }, [focus])

  const graphOpen = panes[1].tabs.some((t) => t.kind === 'graph')
  // Read while a graph tab exists, and again when what it draws has moved.
  // A beat behind the sweep, so a burst of writes is one read, not ten.
  useEffect(() => {
    if (!graphOpen) return
    let live = true
    // A read that says what the last one said keeps the last one: a new
    // object would build the picture and work the keystones out again for
    // nothing, and put out the note lit under the pointer.
    const t = setTimeout(() => void window.lanes.graph().then((g) => live && setVaultGraph((was) => (was && sameGraph(was, g) ? was : g))), 250)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [graphOpen, allNotes, oneEach])


  /* ---------- the trackpad ---------- */

  /**
   * The order the rail and the thread pane were folded in, the latest last,
   * however each was folded — a swipe, ⌥1, ⌥2, a button. A swipe right brings
   * back the top of it, so the window comes back the way it went.
   */
  const foldOrder = useRef<Array<'rail' | 'threads'>>([])
  const railFolded = Boolean(state?.hideLeft)
  const threadsFolded = !split && focus === 1
  useEffect(() => {
    foldOrder.current = [...foldOrder.current.filter((p) => p !== 'rail'), ...(railFolded ? ['rail' as const] : [])]
  }, [railFolded])
  useEffect(() => {
    // A page given the whole window puts everything away at once; that is not
    // a fold of the thread pane, and the order stands as it was.
    if (staged) return
    foldOrder.current = [...foldOrder.current.filter((p) => p !== 'threads'), ...(threadsFolded ? ['threads' as const] : [])]
  }, [threadsFolded, staged])

  /**
   * A two-finger swipe folds the left of the window away and brings it back,
   * one part per swipe. Left folds the part under the pointer — the rail, or
   * the thread pane — and from anywhere else the part next to the note pane:
   * the thread pane first, then the rail. Right brings back the part folded
   * last, so the parts come back in the reverse of the order they went in,
   * and with one of them open, the next swipe opens the other; over the
   * folded rail's strip, it is the rail. On macOS that gesture arrives as a
   * `wheel` with horizontal delta, so the whole job is telling it apart from
   * the scrolling it looks exactly like.
   *
   * The thread pane folds only into the note pane beside it: with both on
   * screen and the note pane holding something, the split closes and the note
   * pane is the one left. A thread pane standing alone, or beside an empty
   * note pane, has nowhere to go, so the swipe folds the rail instead. Folded,
   * the thread pane is the note pane alone (`split` off, `focus` on 1), and it
   * comes back as `⌥2` brings it, beside you rather than in your place. With
   * the page given the whole window (⌥3) everything is folded already, and
   * the swipe right gives the window back, as `⌥1` does there.
   *
   * What makes a run of wheel events a swipe — sideways, far enough, one
   * swipe one step however long its glide, and a second swipe straight after
   * the first a step of its own — is the reader's (lib/swipe.ts, checked by
   * checks/swipe.mjs). Here it is fed: every wheel the window hears, by the
   * event's own time stamp, and every one a page passes on — a page is a frame
   * of its own, and the wheel turned over it never reaches the window
   * otherwise (agent.ts, `wheel`). What takes a wheel for itself keeps it: a
   * surface that scrolls sideways with room to go that way (`scrollsSideways`),
   * the graph, which moves under two fingers, and a page that takes it.
   */
  useEffect(() => {
    // One reader for the window's own wheels and one for the pages': a swipe
    // goes on where it began, so the two never take turns within one, and a
    // page saying wheels of its own spoils only its own.
    const readWindow = swipeReader()
    const readPage = swipeReader()

    /** Which part the pointer is over: the rail (open or its strip), the thread pane, or neither. */
    const under = (from: EventTarget | null): 'rail' | 'threads' | null => {
      const el = from instanceof Element ? from : null
      if (el?.closest('[data-rail-shell]')) return 'rail'
      if (el?.closest('[data-pane-slot], [data-pane="0"], [data-pane-empty="chat"]')) return 'threads'
      return null
    }

    /** One step: `show` brings a part back, otherwise one folds. */
    const step = (show: boolean, at: EventTarget | null): void => {
      const notes = panesRef.current[1].tabs.length > 0
      if (stageRef.current && notes) {
        if (show) setStage(false)
        return
      }
      const railShown = !stateRef.current?.hideLeft
      const threadsShut = !splitRef.current && focusRef.current === 1
      const fold = (part: 'rail' | 'threads'): void => {
        if (part === 'rail') patch({ hideLeft: true })
        else {
          setSplit(false)
          setFocus(1)
        }
      }
      const pointed = under(at)
      if (show) {
        const shut = (part: 'rail' | 'threads'): boolean => (part === 'rail' ? !railShown : threadsShut)
        // Over the rail's strip, the rail; otherwise the part folded last,
        // and with nothing remembered, the outer one first.
        const part =
          pointed === 'rail' && !railShown
            ? 'rail'
            : ([...foldOrder.current].reverse().find(shut) ?? (!railShown ? 'rail' : threadsShut ? 'threads' : null))
        if (part === 'rail') patch({ hideLeft: false })
        else if (part === 'threads') setSplit(true)
        return
      }
      const threadsFold = splitRef.current && notes
      if (pointed === 'rail' && railShown) fold('rail')
      else if (threadsFold) fold('threads')
      else if (railShown) fold('rail')
    }

    /**
     * One wheel, from the window or from a page: told to the reader, and a
     * step taken when it says the swipe is one. Behind a palette, a menu or a
     * settings sheet nothing is folded — the gesture would fold a part of the
     * window nobody can see — though the wheel still counts as heard.
     */
    const hear = (read: typeof readWindow, w: Wheel): ReturnType<typeof readWindow> => {
      const hidden = Boolean(palette || settingsOpen || newMenu || pagesBar || moving)
      return read({ ...w, taken: w.taken || hidden })
    }
    // Natural scrolling: fingers to the right move the content right, which
    // is a negative delta — and pulling the left of the window back in from
    // its edge is what that gesture should mean.
    const take = (swipe: ReturnType<typeof readWindow>, at: EventTarget | null): void => {
      if (swipe) step(swipe === 'show', at)
    }
    const onWheel = (e: WheelEvent): void => {
      const sideways = Math.abs(e.deltaX) > Math.abs(e.deltaY) * SIDEWAYS
      // A wheel over a page that the window hears itself, on the frame — as
      // it does while the page's pane moves under the pointer, a fold sliding
      // it over — is the same swipe the page was passing on: the page's
      // reader's, so the rest of a swipe that fired there is not a new one.
      const swipe = hear(
        e.target instanceof HTMLIFrameElement ? readPage : readWindow,
        {
          dx: e.deltaX,
          dy: e.deltaY,
          at: performance.timeOrigin + e.timeStamp,
          // Only a sideways one is worth the walk up from the pointer.
          taken: sideways && (e.defaultPrevented || scrollsSideways(e.target, e.deltaX))
        }
      )
      take(swipe, e.target)
    }
    /**
     * A page's, handed over by its frame (ArtifactPane, `wheel`): believed
     * only with the pointer over that frame, as main sees it — a page can say
     * whatever it likes, and a wheel is turned where the pointer is.
     */
    const onPage = (e: Event): void => {
      const w = (e as CustomEvent<PageWheel>).detail
      const f = e.target
      if (!w || !(f instanceof Element)) return
      const swipe = hear(readPage, w)
      if (!swipe) return
      void window.lanes.pointer().then((p) => {
        const r = f.getBoundingClientRect()
        if (p && f.isConnected && p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom) take(swipe, f)
      })
    }

    window.addEventListener('wheel', onWheel, { passive: true })
    window.addEventListener(PAGE_WHEEL, onPage)
    return () => {
      window.removeEventListener('wheel', onWheel)
      window.removeEventListener(PAGE_WHEEL, onPage)
    }
  }, [patch, palette, settingsOpen, newMenu, pagesBar, moving])

  /* ---------- keyboard ---------- */

  useEffect(() => {
    const inFocus = focus
    const onKey = (e: KeyboardEvent): void => {
      // A key a page passed on is its own pane's (see `keyFromPage`).
      const focus = keyPane.current ?? inFocus
      if (e.metaKey && e.key === ',') {
        e.preventDefault()
        setSettingsOpen((v) => !v)
        return
      }
      if (e.metaKey && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        // Re-opening on an already-open bar refocuses it, which is what every
        // other find bar does when you hit the shortcut twice.
        setFindPane(focus)
        setFindNonce((n) => n + 1)
        return
      }
      // ⌘G steps the open bar, and the bar itself handles that — it owns the
      // matches. All that is left here is ⌘G with no bar open, which reopens it
      // on what was last looked for rather than doing nothing.
      if (e.metaKey && e.key.toLowerCase() === 'g' && findPane === null) {
        e.preventDefault()
        setFindPane(focus)
        setFindNonce((n) => n + 1)
        return
      }
      /*
       * ⌘Z / ⇧⌘Z on the note you are looking at when no field has the caret —
       * its saved changes, one step each: a task ticked in READ, a save.
       *
       * A field is left alone, as with ⌘A. The composer and the find box have
       * the browser's own undo, and the note's editor has its own history of
       * the whole document — while you are writing, the thing you mean by ⌘Z is
       * your last edit, not the app's record of saves.
       */
      if (e.metaKey && e.key.toLowerCase() === 'z') {
        const el = document.activeElement as HTMLElement | null
        const typing =
          el instanceof HTMLInputElement ||
          el instanceof HTMLTextAreaElement ||
          Boolean(el?.isContentEditable)
        if (typing) return
        if (stepNote(e.shiftKey)) e.preventDefault()
        return
      }
      /*
       * ⌘A selects THE PANE YOU ARE IN. The default is the whole window, which
       * on this layout means the rail, both tab strips, the status bar and both
       * documents at once — a selection nobody could want and, copied, nonsense.
       *
       * A field keeps its own: a composer, the find box, a rename or the note's
       * editor all answer ⌘A themselves, and stealing it there would be worse
       * than the thing this fixes.
       */
      if (e.metaKey && e.key.toLowerCase() === 'a') {
        const el = document.activeElement as HTMLElement | null
        const typing =
          el instanceof HTMLInputElement ||
          el instanceof HTMLTextAreaElement ||
          Boolean(el?.isContentEditable)
        if (typing) return
        const doc = document.querySelector(`[data-pane="${focus}"] [data-find-scope]`)
        if (!doc) return
        e.preventDefault()
        const sel = window.getSelection()
        const r = document.createRange()
        r.selectNodeContents(doc)
        sel?.removeAllRanges()
        sel?.addRange(r)
        return
      }
      if (e.key === 'Escape' && pagesBar) {
        closePagesBar()
        return
      }
      if (e.key === 'Escape' && newMenu) {
        setNewMenu(false)
        return
      }
      if (e.key === 'Escape' && findPane !== null) {
        setFindPane(null)
        return
      }
      if (e.metaKey && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        // ⇧ keeps v2's habit alive: the box is still the way to filter the rail.
        if (e.shiftKey) searchRef.current?.focus()
        else setPalette((was) => (was ? null : { newTab: false }))
        return
      }
      if (e.metaKey && e.key === '\\') {
        e.preventDefault()
        if (stageRef.current) {
          setStage(false)
          return
        }
        toggleSplit()
        return
      }
      /*
       * ⌘E — WRITE or READ, on the note in front of you. Always the NOTE pane's
       * note, whichever pane has focus: with the split open the caret is
       * usually in the composer beside it, and a mode switch that only works
       * when you have first clicked the note is a mode switch you stop reaching
       * for. The note pane is pane B by the role rule, so there is exactly one
       * note it could mean.
       */
      if (e.metaKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'e') {
        const t = activeTab(panesRef.current[1])
        if (!t || t.kind !== 'note' || !t.id) return
        e.preventDefault()
        setWriting(t.id, !writeOn[noteIdOf(t.id)])
        return
      }
      if (e.metaKey && (e.key === '[' || e.key === ']')) {
        e.preventDefault()
        void histGo(focus, e.key === '[' ? -1 : 1)
        return
      }
      if (e.metaKey && (e.key === '+' || e.key === '=' || e.key === '-' || e.key === '_')) {
        e.preventDefault()
        patch({ textScale: stepText(state?.textScale ?? 1, e.key === '-' || e.key === '_' ? -1 : 1) })
        return
      }
      if (e.metaKey && e.key === '0') {
        e.preventDefault()
        patch({ textScale: 1 })
        return
      }
      /*
       * ⌥⇥ and ⇧⌥⇥ — the other pane. There are two of them, so both directions
       * land in the same place, and that is the point: one key, held or not,
       * always takes you across.
       *
       * With the split closed there is one pane on screen and it is the one
       * `focus` names, so this flips WHICH pane that is — threads to notes and
       * back, full width, without opening the split to do it.
       *
       * Matched on `code` as well as `key`: `code` is physical, and ⌥ is the
       * modifier that rewrites `key` on macOS.
       */
      if (e.altKey && (e.key === 'Tab' || e.code === 'Tab')) {
        e.preventDefault()
        // The window back first, with the thread pane in it to cross to.
        if (stageRef.current) setStage(false)
        setFocus((f) => (f === 0 ? 1 : 0))
        return
      }
      // Before the ⌘ block: ⌃⇥, the key every browser cycles tabs with.
      // Matched on `code` as well as `key` — `code` is physical and cannot be
      // remapped by a modifier.
      if (e.ctrlKey && (e.key === 'Tab' || e.code === 'Tab')) {
        e.preventDefault()
        cycleTab(focus, e.shiftKey ? -1 : 1)
        return
      }
      if (e.metaKey && e.key.toLowerCase() === 't') {
        e.preventDefault()
        // ⇧⌘T reopens; plain ⌘T opens a new one. Checked here rather than in a
        // branch above, so the two cannot both fire.
        if (e.shiftKey) {
          const back = reopenable.current.shift()
          if (back) {
            const into = split ? back.pane : 0
            setFocus(into)
            void openIn(into, back.kind, back.id, { newTab: true })
          }
          return
        }
        /*
         * A new tab lands IN THE PANE YOU ARE IN, and the pane's role decides
         * what one is. A thread pane makes a thread, ready to type into. A note
         * pane cannot: a note is a file, and which file is the question — so it
         * opens a BLANK TAB showing the same surface an empty note pane shows,
         * where starting one, opening one and the recent four are all offered.
         * The browser's new-tab page, and it is replaced in place by whatever
         * you pick from it.
         */
        if (focus === 1) newBlankTab()
        else newTabIn(focus)
        return
      }
      if (e.metaKey && !e.shiftKey && e.key.toLowerCase() === 'n') {
        e.preventDefault()
        // ⇧⌘N used to make a new pane with a fresh chat in it. With the panes
        // role-assigned there is no such thing: the second pane holds notes,
        // and "show me the other pane" is ⌘\. And ⌘N no longer asks for a
        // name first — see `makeUntitled`.
        void makeUntitled()
        return
      }
      /*
       * ⌘1–9 IS THE NTH TAB, and ⌥-digit puts a part of the window away: ⌥1 the
       * browser rail, ⌥2 the second pane. The first pair were the other way
       * round.
       *
       * ⌘-digit is the tab shortcut in every browser and every editor, which
       * makes it the one chord nobody has to be told; spending it on a panel
       * meant the thing people reach for by muscle memory did nothing, and the
       * jump it displaced sat on a modifier nobody guesses. The panel is the
       * rarer errand, so it takes the rarer chord.
       *
       * Matched on `code`, never on `key` — for BOTH now. Option is a compose
       * modifier on macOS, so ⌥1 arrives as '¡'; and a ⌘-digit on a non-US
       * layout is not guaranteed to report the digit as `key` either. The
       * physical key is the only stable answer, which is why ⌃⇥ reads `code`
       * too.
       */
      const digit = /^Digit([1-9])$/.exec(e.code)
      if (e.metaKey && !e.altKey && !e.shiftKey && digit) {
        e.preventDefault()
        const i = focus
        const ti = Number(digit[1]) - 1
        if (ti < panesRef.current[i].tabs.length) selectTab(i, ti)
        return
      }
      // ⌥⌘1–9: the Nth page starred, on the right — a bookmark a key away.
      if (e.metaKey && e.altKey && !e.shiftKey && !e.ctrlKey && digit && Number(digit[1]) <= STARRED_KEYS) {
        e.preventDefault()
        setPagesBar(false)
        openStarred(Number(digit[1]) - 1)
        return
      }
      // ⌘O: open a page — the palette on the vault's pages, the starred first.
      if (e.metaKey && !e.altKey && !e.shiftKey && (e.code === 'KeyO' || e.key.toLowerCase() === 'o')) {
        e.preventDefault()
        setPagesBar(false)
        setPalette((was) => (was?.kind === 'artifacts' ? null : { newTab: false, kind: 'artifacts' }))
        return
      }
      // With the page given the whole window, ⌥1 and ⌥2 first give the window
      // back — the rail and the panes as they were — rather than change what
      // is underneath, unseen.
      if (stageRef.current && e.altKey && !e.metaKey && (e.code === 'Digit1' || e.code === 'Digit2')) {
        e.preventDefault()
        setStage(false)
        return
      }
      if (e.altKey && !e.metaKey && e.code === 'Digit1') {
        e.preventDefault()
        patch({ hideLeft: !stateRef.current?.hideLeft })
        return
      }
      // And ⌥2 is the second PANE, which is the same errand one place over:
      // ⌥-digit puts a part of the window away and brings it back.
      if (e.altKey && !e.metaKey && e.code === 'Digit2') {
        e.preventDefault()
        toggleSplit()
        return
      }
      // ⌥3, one place further: the artifact in front, and the whole window
      // for it — or the window given back.
      if (e.altKey && !e.metaKey && e.code === 'Digit3') {
        e.preventDefault()
        toggleStage()
        return
      }
      // ⌥5: the graph, shown or put away.
      if (e.altKey && !e.metaKey && e.code === 'Digit5') {
        e.preventDefault()
        toggleGraph()
        return
      }
      // ⌥6: the Pages bar, out from the right edge, or put back.
      if (e.altKey && !e.metaKey && e.code === 'Digit6') {
        e.preventDefault()
        togglePagesBar()
        return
      }
      // ⌥7 to ⌥9: a plugin's section, as its manifest asks — shown, or put away.
      if (e.altKey && !e.metaKey && !e.ctrlKey && /^Digit[789]$/.test(e.code)) {
        const id = sectionForKey(`⌥${e.code.slice(5)}`)
        if (id) {
          e.preventDefault()
          // ⇧ with it: the section in a window of its own.
          if (e.shiftKey) detachSection(id)
          else toggleSection(id)
          return
        }
      }
      // ⌥0: the bars folded away — the top bar, and every head but a note's
      // title — or brought back. Zero: nothing above the content but its tabs.
      if (e.altKey && !e.metaKey && !e.ctrlKey && e.code === 'Digit0') {
        e.preventDefault()
        toggleSlim()
        return
      }
      // ⌥4: home, the artifact made home — brought forward, never put away.
      if (e.altKey && !e.metaKey && e.code === 'Digit4') {
        e.preventDefault()
        void goHome()
        return
      }
      if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault()
        flip(focus, e.key === 'ArrowDown' ? 1 : -1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [
    state,
    patch,
    flip,
    histGo,
    focus,
    split,
    findPane,
    newMenu,
    pagesBar,
    openStarred,
    togglePagesBar,
    closePagesBar,
    newTabIn,
    newBlankTab,
    stepNote,
    cycleTab,
    openIn,
    selectTab,
    toggleSplit,
    toggleStage,
    toggleGraph,
    toggleSection,
    detachSection,
    sectionForKey,
    toggleSlim,
    goHome,
    writeOn,
    setWriting,
    makeUntitled
  ])

  /* ---------- derived ---------- */

  const laneOf = useCallback(
    (id: string | null): LaneDef | null => {
      if (!id) return null
      const t = threads.find((x) => x.id === id)
      // Keyed by the thread: a lane moved from one path would not be found
      // again from another, and every path of a family sits in one lane.
      // A move naming a lane that is gone is passed over, not dropped: the
      // thread shows the lane its notes put it in, or none, and the move is
      // still on file for when a lane by that id comes back.
      const moved = state?.laneOverrides[rootOf(id)]
      return lanes.find((l) => l.id === moved) ?? lanes.find((l) => l.id === t?.lane) ?? null
    },
    [threads, state, lanes]
  )

  /** The threads the graph can draw, by the names the rail gives them and the lanes it puts them in. */
  const graphThreads = useMemo(
    () => oneEach.map((t) => ({ id: t.id, title: t.title, lane: laneOf(t.id)?.id ?? null })),
    [oneEach, laneOf]
  )
  /**
   * Notes with a tab on the right, which the graph draws in ink. Keyed by the
   * list rather than by `panes`, which moves with every keystroke in a
   * composer: the graph is redrawn when a note tab opens or closes, not when
   * somebody types.
   */
  const inkedKey = panes[1].tabs
    .filter((t) => t.kind === 'note' && t.id)
    .map((t) => t.id)
    .join('\n')
  const inkedNotes = useMemo(() => new Set(inkedKey.split('\n').filter(Boolean)), [inkedKey])
  const graphView = useMemo(() => graphViewIn(state?.graphView), [state?.graphView])
  /** Each note's links, either way, once per graph — the details panel's counts and MOST LINKED. */
  const graphDegrees = useMemo(() => {
    if (!vaultGraph) return null
    const deg = new Array<number>(vaultGraph.notes.length).fill(0)
    const pair = new Set<string>()
    for (const [a, b] of vaultGraph.links) {
      const key = a < b ? `${a}:${b}` : `${b}:${a}`
      if (pair.has(key)) continue
      pair.add(key)
      deg[a] += 1
      deg[b] += 1
    }
    // The five most linked, for MOST LINKED: sorted once a graph, not once a render.
    const top = deg
      .map((d, i) => ({ d, i }))
      .filter((x) => x.d > 0)
      .sort((a, b) => b.d - a.d || vaultGraph.notes[a.i].title.localeCompare(vaultGraph.notes[b.i].title))
      .slice(0, 5)
    return { deg, pairs: pair.size, top }
  }, [vaultGraph])
  /** The vault's shape — its islands and keystones — once per graph, for the graph's panel and its details. */
  const graphShape = useMemo(() => (vaultGraph ? shapeOf(vaultGraph) : null), [vaultGraph])

  /**
   * READ-ONLY FOLDERS CHANGED IN SETTINGS. Main answers every read and write
   * by the new list from the moment the patch lands; a note already open was
   * read under the old one, and says so until it is read again. So the notes
   * held here are re-marked by the same rule at once — the open one loses its
   * WRITE, or gets it back — rather than at the next launch. Not on the first
   * list: that is the one every note held was read under.
   */
  const readOnlyKey = state ? JSON.stringify([state.readOnlyFolders ?? [], openFolders(state)]) : null
  const readOnlyWas = useRef<string | null>(null)
  useEffect(() => {
    if (readOnlyKey === null) return
    const was = readOnlyWas.current
    readOnlyWas.current = readOnlyKey
    if (was === null || was === readOnlyKey) return
    const [folders, open] = JSON.parse(readOnlyKey) as [string[], string[]]
    setNoteCache((prev) => {
      let next: Record<string, Note> | null = null
      for (const [path, n] of Object.entries(prev)) {
        const ro = isReadOnly(path, folders, open)
        if (Boolean(n.readOnly) === ro) continue
        next ??= { ...prev }
        next[path] = { ...n, readOnly: ro }
      }
      return next ?? prev
    })
  }, [readOnlyKey])

  /**
   * What a thread's chip says where it stands — the pane head, the tab's
   * title. Its lane, while there are lanes to be in; with none, the folder of
   * the note it was started on, which is the nearest thing a thread has to a
   * place, or nothing at all.
   */
  const placeOf = useCallback(
    (id: string | null): string => {
      if (!id) return ''
      if (lanes.length) {
        const lane = laneOf(id)
        // Paper writes the lane as it is named, in the head's quiet line.
        if (state?.skin === 'paper') return lane ? lane.name : t('No lane')
        return lane ? laneLabel(lane) : t('UNASSIGNED')
      }
      const home = state?.attachments[rootOf(id)] ?? state?.attachments[id]
      if (!home) return ''
      const cut = home.lastIndexOf('/')
      return folderLabel(cut === -1 ? '' : home.slice(0, cut))
    },
    [lanes, laneOf, state, rootOf]
  )

  /**
   * A CHAT TAB'S NAME, KEPT IN STEP WITH THE THREAD.
   *
   * The rail reads the index and the tab did not, so the two drifted the moment
   * anything named a thread after its tab was made: the CLI writes its own name
   * into the transcript a beat after the first turn lands, the rail row picked
   * it up on the next sweep, and the tab went on wearing the opening line of the
   * message that started it — for the life of the app, since nothing else ever
   * reset a live tab's title. Reopening the thread showed the real name, which
   * is what made it look as if the tab updated for no reason.
   *
   * The order of authority is the same one `tabContent` and a restored tab both
   * use: OUR name first — a rename, or one the namer chose — then the thread's
   * own, under its root and then its own id. A thread with neither keeps
   * whatever stand-in the tab already has, so this cannot swap the opening line
   * you just typed for the same line cut differently.
   */
  useEffect(() => {
    if (!threads.length) return
    const over = state?.titleOverrides ?? {}
    const byId = new Map(threads.map((t) => [t.id, t]))
    setPanes((prev) => {
      let any = false
      const next = prev.map((pane) => {
        let hit = false
        const tabs = pane.tabs.map((t) => {
          if (t.kind !== 'chat') return t
          const rec = byId.get(t.id)
          if (!rec) return t
          const real = over[rec.root] ?? over[t.id] ?? (rec.named ? rec.title : null)
          if (!real || real === t.title) return t
          hit = true
          any = true
          return { ...t, title: real, provisional: false }
        })
        return hit ? { ...pane, tabs } : pane
      }) as [PaneState, PaneState]
      return any ? next : prev
    })
  }, [threads, state?.titleOverrides])

  useEffect(() => {
    if (!allNotes.length) return
    const byPath = new Map(allNotes.map((n) => [n.path, n.title]))
    noteTitles.current = byPath
    setPanes((prev) => {
      let any = false
      const next = prev.map((pane) => {
        let hit = false
        const tabs = pane.tabs.map((t) => {
          if (t.kind !== 'note' || t.hydrated) return t
          const real = byPath.get(t.id)
          if (!real || real === t.title) return t
          hit = true
          any = true
          return { ...t, title: real }
        })
        return hit ? { ...pane, tabs } : pane
      }) as [PaneState, PaneState]
      return any ? next : prev
    })
  }, [allNotes])


  // A restored artifact tab names its file until the list, with its title, lands.
  useEffect(() => {
    if (!allArtifacts.length) return
    const byPath = new Map(allArtifacts.map((a) => [a.path, a.title]))
    setPanes((prev) => {
      let any = false
      const next = prev.map((pane) => {
        let hit = false
        const tabs = pane.tabs.map((t) => {
          if (t.kind !== 'artifact' || t.hydrated) return t
          const real = byPath.get(t.id)
          if (!real || real === t.title) return t
          hit = true
          any = true
          return { ...t, title: real }
        })
        return hit ? { ...pane, tabs } : pane
      }) as [PaneState, PaneState]
      return any ? next : prev
    })
  }, [allArtifacts])

  /** Every path the vault actually holds, for deciding whether one still does. */
  const notePaths = useMemo(() => new Set(allNotes.map((n) => n.path)), [allNotes])

  /**
   * The note both rails are about. A pane showing a chat still has one, which
   * is what keeps the navigator from blanking every time you look at a
   * conversation — and the fallbacks are a ladder from certain to merely
   * likely:
   *
   * the note in the focused pane · the note that chat was started on · the note
   * that chat is most about, as the index ranks it · a note open in the other
   * pane · the vault's most recently edited note.
   *
   * The design's model gives every chat exactly one note, so its own fallback
   * stops at the second rung. Ours touch many and some were started in a
   * terminal with no attachment at all, so the ranking carries the weight the
   * attachment cannot — and the last rung means the rail is never empty on a
   * fresh launch.
   */
  const focusNote = useMemo((): string | null => {
    // Checked against the note list itself, not against `noteTitles` — that is
    // a ref an effect fills, and an effect commits *after* the render whose memo
    // wants it. On the pass where the note list first lands, the ref is still
    // empty, so both of the good rungs below would be skipped and the rail would
    // settle on whatever was edited most recently instead of the note the chat
    // was started on.
    const known = (path: string | undefined | null): string | null =>
      path && notePaths.has(path) ? path : null

    // An empty pane skips the two rungs that need a tab to read, and falls
    // through to the ones that do not. Returning null here instead would blank
    // the whole note side the moment a pane happened to be empty, which is the
    // opposite of what this ladder exists for.
    const here = activeTab(panes[focus])
    if (here?.kind === 'note') return here.id
    if (here) {
      const attached = known(state?.attachments[here.id])
      if (attached) return attached
      const ranked = known(linked.find((n) => noteTitles.current.has(n.path))?.path)
      if (ranked) return ranked
    }

    const beside = panes
      .flatMap((pane) => pane.tabs)
      .filter((t) => t.kind === 'note')
      .map((t) => t.id)
    if (beside.length) return beside[0]

    let newest: NoteEntry | null = null
    for (const n of allNotes) if (!newest || n.edited > newest.edited) newest = n
    return newest?.path ?? null
  }, [panes, split, focus, state?.attachments, linked, allNotes, notePaths])


  /*
   * The note pane's backlinks and its chats, for the details panel's LINKED FROM
   * section. Fetched against the note actually showing in pane 1, because that
   * is the only place a note can be.
   */
  const detailNote = noteTab?.kind === 'note' ? noteTab.id : null
  useEffect(() => {
    if (!detailNote) {
      setNoteBacklinks({ out: [], back: [] })
      setNoteChats([])
      return
    }
    let live = true
    void window.lanes.noteLinks(detailNote).then((l) => live && setNoteBacklinks(l))
    void window.lanes.chatsOfNote(detailNote).then((c) => live && setNoteChats(c))
    return () => {
      live = false
    }
  }, [detailNote, allNotes, indexVersion])


  /**
   * The focused note as the navigator needs it. Synthesised rather than looked
   * up when the note list has not landed: the rail is the first thing on screen
   * and a blank subject for a second reads as a bug, not as loading.
   */

  /**
   * The focused note's chats, with the ones that have not sent folded in. Those
   * have no transcript, so the index cannot summarise them and does not try —
   * but they are on screen as tabs, and the rail is the first place the person
   * who just started one looks.
   */

  /** Every chat with a tab anywhere — the sidebar marks all of them, not just the two on screen. */
  /**
   * Identity only — never contents. Restoring a strip is a handful of transcript
   * reads, and only for what is actually on screen.
   */
  useEffect(() => {
    if (!state) return
    const shape: [SavedTab[], SavedTab[]] = [
      panes[0].tabs.filter((t) => !t.fresh).map((t) => ({ kind: t.kind, id: t.id, pinned: t.pinned })),
      panes[1].tabs.filter((t) => !t.fresh).map((t) => ({ kind: t.kind, id: t.id, pinned: t.pinned }))
    ]
    const active: [number, number] = [
      Math.min(panes[0].active, Math.max(0, shape[0].length - 1)),
      Math.min(panes[1].active, Math.max(0, shape[1].length - 1))
    ]
    if (
      JSON.stringify(shape) === JSON.stringify(state.tabs) &&
      JSON.stringify(active) === JSON.stringify(state.activeTab) &&
      split === state.split
    ) {
      return
    }
    patch({ tabs: shape, activeTab: active, split })
    // `patch` and `state` would re-fire this on every keystroke elsewhere.
  }, [panes, split])


  // Hooks run before the `!state` guard below: a hook placed after an early
  // return is called on some renders and not others, which is exactly the
  // "rendered more hooks than during the previous render" crash.
  const marks = state?.marks ?? EMPTY_MARKS
  /**
   * What an empty pane offers. Computed once for both panes and filtered by
   * role inside each: the note pane offers notes, the thread pane threads, and
   * neither ever offers the other's kind — that is the same rule the panes
   * themselves keep.
   */
  const emptyRows = useMemo(() => {
    const starredNotes: EmptyRow[] = marks
      .filter((p) => notePaths.has(p))
      .slice(0, 4)
      .map((p) => ({
        kind: 'note' as const,
        id: p,
        // Falls back to the filename: a starred note whose title has not been
        // read yet still has to say something on its row.
        label: noteTitles.current.get(p) ?? (p.split('/').pop() ?? p).replace(/\.md$/, ''),
        meta: ''
      }))
    // The empty note pane leads with the note the open thread is actually
    // about — the attachment it was started on, else the one the touched-notes
    // index ranks it most about. Recency is the fallback, not the answer.
    const recentNotes: EmptyRow[] = [...allNotes]
      .sort((a, b) => {
        if (a.path === focusNote) return -1
        if (b.path === focusNote) return 1
        return b.edited - a.edited
      })
      .slice(0, 4)
      .map((n) => ({
        kind: 'note' as const,
        id: n.path,
        label: n.title,
        meta: n.path === focusNote ? t('in context') : ago(n.edited)
      }))
    const starredChats: EmptyRow[] = oneEach
      .filter((t) => marks.includes(t.id))
      .slice(0, 4)
      .map((t) => ({
        kind: 'chat' as const,
        id: t.id,
        label: t.title,
        meta: age(t.touched),
        waiting: t.waiting
      }))
    const recentChats: EmptyRow[] = oneEach
      .slice(0, 4)
      .map((t) => ({
        kind: 'chat' as const,
        id: t.id,
        label: t.title,
        meta: age(t.touched),
        waiting: t.waiting
      }))
    return { starredNotes, starredChats, recentNotes, recentChats }
  }, [marks, allNotes, oneEach, notePaths, focusNote])
  /*
   * A NOTE MADE AND NEVER WRITTEN IN goes, once it is no longer open anywhere.
   * ⌘N is cheap on purpose, and a thought abandoned before its first word
   * should not leave `untitled-7.md` in the vault for somebody to find and
   * wonder about. Only an untitled note, only an empty one — nothing but its
   * title line, with no title typed — and to the system Trash, from where it
   * can be had back.
   */
  const openNotes = useRef(new Set<string>())
  useEffect(() => {
    const now = new Set<string>()
    for (const pane of panes) for (const t of pane.tabs) if (t.kind === 'note' && t.id) now.add(t.id)
    const was = openNotes.current
    openNotes.current = now
    for (const path of was) {
      if (now.has(path) || !UNTITLED.test(path) || saves.current.has(path)) continue
      const body = noteCacheRef.current[path]?.body
      if (body === undefined || body.replace(/^#[^\S\n]*$/m, '').trim()) continue
      void window.lanes.noteTrash(path).then((r) => {
        if (r.ok) setAllNotes((prev) => prev.filter((n) => n.path !== path))
      })
    }
  }, [panes])

  /*
   * The rail's callbacks, made STABLE — each one a wrapper that calls whatever
   * the latest render handed it. The rail is memoised on its data; if it were
   * handed these closures directly it would either redraw on every render
   * (fresh closures never compare equal) or, skipped, keep calling closures from
   * the render it last drew in. The tree view's rows learned the second the hard
   * way once already (see checks/target-pane.js). With the wrappers neither can
   * happen: a skipped redraw still acts on the present.
   */
  const railLatest = useRef<Record<string, unknown>>({})
  const railStable = useRef<Record<string, (...a: never[]) => unknown>>({})
  const rf = <F extends (...a: never[]) => unknown>(key: string, fn: F): F => {
    railLatest.current[key] = fn
    return (railStable.current[key] ??= ((...a: never[]) =>
      (railLatest.current[key] as F)(...a)) as F) as F
  }

  /*
   * What the rail draws, deferred. The rail is the most expensive thing in the
   * window to render, and none of it has to be on screen in the same frame as
   * a note opening or a keystroke landing — so it takes these values a render
   * later when the window is busy, and React draws it in the gap.
   */
  const railThreads = useDeferredValue(oneEach)
  const railNotes = useDeferredValue(allNotes)
  const railShowing = useDeferredValue(
    panes
      .map((pane) => {
        const t = activeTab(pane)
        return t ? `${t.kind}:${t.id}` : ''
      })
      .join('\n')
  )
  const railShown = useMemo(
    () =>
      railShowing
        .split('\n')
        .filter(Boolean)
        .map((s) => ({ kind: s.slice(0, s.indexOf(':')), id: s.slice(s.indexOf(':') + 1) })),
    [railShowing]
  )

  /*
   * THE QUICK MENU AT THE RIGHT EDGE (EdgeMenu.tsx): everything a shortcut
   * can be, each list in its order — the plugins' sections and rituals; the
   * pages, the starred first in their order (⌥⌘1–9), home, then the newest;
   * the notes, the starred first, then the newest; and the things to do. And
   * what a shortcut opens, which is the app's: the same doors ⌥7, ⌥⌘1, ⌘K
   * and the rest go through.
   */
  const edgeStarredNotes = useMemo(() => (state?.marks ?? []).filter((m) => notePaths.has(m)), [state?.marks, notePaths])
  const edgeHome = state?.homeArtifact && pagePaths.has(state.homeArtifact) ? state.homeArtifact : null
  const edgeItems = useMemo((): EdgeItem[] => {
    const out: EdgeItem[] = []
    for (const pl of plugins) {
      if (!pl.enabled) continue
      for (const sec of pl.sections) {
        out.push({ id: `plugin:${pl.id}/${sec.id}`, kind: 'plugin', group: 'plugin', title: sec.title, sub: pl.name, lanesKey: sec.key ?? undefined })
      }
      for (const r of pl.rituals) {
        out.push({ id: `ritual:${pl.id}/${r.id}`, kind: 'ritual', group: 'plugin', title: r.title, sub: t('{plugin} · runs in a thread of its own', { plugin: pl.name }) })
      }
    }
    const byPath = new Map(allArtifacts.map((a) => [a.path, a]))
    const order = [
      ...starredPages,
      ...(edgeHome && !starredPages.includes(edgeHome) ? [edgeHome] : []),
      ...[...allArtifacts]
        .sort((a, b) => b.edited - a.edited)
        .map((a) => a.path)
        .filter((path) => !starredPages.includes(path) && path !== edgeHome)
    ]
    const titles = order.map((path) => artifactCache[path]?.title ?? byPath.get(path)?.title ?? path.slice(path.lastIndexOf('/') + 1))
    const monos = apartOf(monogramsOf(titles), titles)
    order.forEach((path, i) => {
      const n = starredPages.indexOf(path)
      const folder = byPath.get(path)?.folder ?? path.split('/').slice(0, -1).join('/')
      out.push({
        id: `page:${path}`,
        kind: 'page',
        group: 'page',
        title: titles[i],
        sub: !folder || folder === '.' ? t('Vault') : folder,
        mono: monos[i],
        ink: inkIndexOf(path),
        lanesKey: n >= 0 && n < STARRED_KEYS ? `⌥⌘${n + 1}` : path === edgeHome ? '⌥4' : undefined
      })
    })
    const notes = new Map(allNotes.map((x) => [x.path, x]))
    const noteOrder = [
      ...edgeStarredNotes.map((path) => notes.get(path)).filter((x): x is NoteEntry => Boolean(x)),
      ...[...allNotes].sort((a, b) => b.edited - a.edited).filter((x) => !edgeStarredNotes.includes(x.path))
    ]
    for (const n of noteOrder) {
      out.push({ id: `note:${n.path}`, kind: 'note', group: 'note', title: n.title, sub: !n.folder || n.folder === '.' ? t('Vault') : n.folder, mono: noteMonoOf(n) })
    }
    const act = (name: string, title: string, sub: string, lanesKey?: string): void => {
      out.push({ id: `action:${name}`, kind: 'action', group: 'action', title, sub, lanesKey })
    }
    act('thread', t('New thread'), t('In the thread pane, ready to type into'))
    act('note', t('New note'), t('Untitled, with the caret in its title'), '⌘N')
    act('search', t('Search'), t('Threads, notes, tasks and comments'), '⌘K')
    act('open-page', t('Open a page'), t('Any page of the vault, by name'), '⌘O')
    act('pages', t('Pages bar'), t('The pages you keep, with their snapshots'), '⌥6')
    act('graph', t('Graph'), t('Your notes and how they link'), '⌥5')
    if (edgeHome) act('home', t('Home'), artifactCache[edgeHome]?.title ?? byPath.get(edgeHome)?.title ?? edgeHome, '⌥4')
    act('read', t('Read aloud'), t('The note or the reply in front'), '⌥⌘R')
    return out
  }, [plugins, allArtifacts, artifactCache, starredPages, edgeHome, allNotes, edgeStarredNotes])
  const edgeDefaults = useMemo(
    () =>
      defaultPins({
        sections: plugins.filter((pl) => pl.enabled).flatMap((pl) => pl.sections.map((sec) => sectionTabId(pl.id, sec.id))),
        home: edgeHome,
        pages: starredPages,
        notes: edgeStarredNotes
      }),
    [plugins, edgeHome, starredPages, edgeStarredNotes]
  )
  /** The plugins' section keys, which a shortcut's key would take from them. */
  const edgeExtraKeys = useMemo((): KnownKey[] => {
    const out: KnownKey[] = []
    for (const pl of plugins) {
      if (!pl.enabled) continue
      for (const sec of pl.sections) {
        if (!sec.key) continue
        out.push({ combo: sec.key, what: k('opens a plugin’s section') }, { combo: `⇧${sec.key}`, what: k('opens a plugin’s section in a window of its own') })
      }
    }
    return out
  }, [plugins])
  const [edgeEditAsk, setEdgeEditAsk] = useState(0)
  const openEdge = useCallback(
    (it: EdgeItem): string | void => {
      const what = targetOf(it.id)
      if (it.kind === 'plugin') {
        openSection(what)
        return
      }
      if (it.kind === 'ritual') {
        const at = readSectionTabId(what)
        if (!at) return
        void window.lanes.pluginRitualRun(at.plugin, at.section)
        return t('{name} started. It runs in a thread of its own.', { name: it.title })
      }
      if (it.kind === 'page') {
        openPage(what)
        return
      }
      if (it.kind === 'note') {
        setFocus(1)
        void openIn(1, 'note', what, { newTab: true })
        return
      }
      if (what === 'thread') newTabIn(paneFor('chat'))
      else if (what === 'note') void makeUntitled()
      else if (what === 'search') setPalette({ newTab: false })
      else if (what === 'open-page') setPalette({ newTab: false, kind: 'artifacts' })
      else if (what === 'pages') togglePagesBar()
      else if (what === 'graph') openGraph()
      else if (what === 'home') void goHome()
      else if (what === 'read') readOrToggle(focus)
    },
    [openSection, openPage, openIn, newTabIn, makeUntitled, togglePagesBar, openGraph, goHome, focus]
  )
  /** What the right pane shows in front, as a shortcut's address: its tile's dot. */
  const edgeShowing = (() => {
    const front = activeTab(panes[1])
    if (!front?.id || !(split || focus === 1 || stage)) return null
    return front.kind === 'artifact' ? `page:${front.id}` : front.kind === 'note' ? `note:${front.id}` : front.kind === 'plugin' ? `plugin:${front.id}` : null
  })()

  if (!state) return <div style={{ height: '100vh', background: 'var(--desk)' }} />

  /**
   * Where a new note lands when its name carries no folder of its own: one
   * place, set once. It used to be "beside the note you are reading", which
   * meant a note made in a hurry landed wherever you happened to be — and the
   * hurried notes are exactly the ones you later have to go looking for. A
   * folder kept read only is never it. See `newNoteHome`.
   */
  const noteInto = newNoteHome(state)

  /**
   * Whether a turn is running anywhere — a tab in front or behind it, a path
   * left answering, a scheduled run. What switching the vault would stop, so
   * Settings asks first.
   */
  const turnRunning =
    panes.some((pane) => pane.tabs.some((t) => Boolean(t.pending))) ||
    Object.values(awayNow).includes('answering') ||
    Object.values(state.runs ?? {}).some((r) => r.outcome === 'running')

  /*
   * The details panel's contents.
   *
   * This is the surface the touched-notes index has been waiting for. A thread
   * lists NOTES IN CONTEXT — what it actually read, wrote and mentioned, ranked
   * by the index rather than asserted by hand. A note lists LINKED FROM: the
   * notes that wikilink to it, and the threads that touched it.
   */
  const chatLinkRows: LinkRow[] = linked.slice(0, 6).map((n) => ({
    kind: k('NOTE'),
    title: noteTitles.current.get(n.path) ?? nameOfPath(n.path),
    meta: n.why,
    onOpen: (newTab: boolean) => void openIn(1, 'note', n.path, { newTab }),
    onMenu: (e: React.MouseEvent) => openCtx(e, 'note', n.path, noteTitles.current.get(n.path) ?? nameOfPath(n.path))
  }))

  const noteLinkRows: LinkRow[] = [
    ...noteBacklinks.back.slice(0, 5).map((n) => ({
      kind: k('NOTE'),
      title: n.title,
      meta: folderLabel(n.folder),
      onOpen: (newTab: boolean) => void openIn(1, 'note', n.path, { newTab }),
      onMenu: (e: React.MouseEvent) => openCtx(e, 'note', n.path, n.title)
    })),
    ...noteChats.slice(0, 5).map((t) => {
      const lane = laneOf(t.id)
      return {
        kind: lane ? laneLabel(lane) : k('THREAD'),
        title: t.title,
        meta: age(t.touched),
        onOpen: (newTab: boolean) => void openIn(0, 'chat', t.id, { newTab }),
        onMenu: (e: React.MouseEvent) => openCtx(e, 'chat', t.id, t.title)
      }
    })
  ]

  /**
   * The graph's facts — how many notes, how many links, how many islands and
   * loose notes, how many keystones, and how the ground is cut — and its MOST
   * LINKED: the hubs, which are the notes the picture is drawn round, one
   * click from being read.
   */
  /** A plugin section's facts, for the details panel: whose it is, its version, its engine. */
  const pluginFacts = (id: string): Fact[] => {
    const at = sectionOf(plugins, id)
    if (!at) return []
    return [
      { label: k('Plugin'), value: at.plugin.name },
      ...(at.plugin.version ? [{ label: k('Version'), value: at.plugin.version }] : []),
      { label: k('Engine'), value: at.plugin.status },
      ...(at.section.key ? [{ label: k('Key'), value: at.section.key }] : [])
    ]
  }
  const graphFacts: Fact[] =
    vaultGraph && graphDegrees
      ? [
          { label: k('Notes'), value: String(vaultGraph.notes.length) },
          { label: k('Links'), value: String(graphDegrees.pairs) },
          { label: k('Islands'), value: String(graphShape?.islands.length ?? 0) },
          { label: k('Loose'), value: String(graphDegrees.deg.filter((d) => d === 0).length) },
          { label: k('Keystones'), value: String(graphShape?.keystones.length ?? 0) },
          {
            label: k('Ground'),
            value:
              graphView.group === 'lanes' && lanes.length
                ? t('lanes')
                : graphView.group === 'folders'
                  ? t('top-level folders')
                  : graphView.group === 'clusters'
                    ? t('clusters')
                    : t('none')
          }
        ]
      : []
  const graphLinkRows: LinkRow[] =
    vaultGraph && graphDegrees && activeTab(panes[1])?.kind === 'graph'
      ? graphDegrees.top
          .map(({ d, i }) => ({ n: vaultGraph.notes[i], d }))
          .map(({ n, d }) => ({
            kind: k('NOTE'),
            title: n.title,
            meta: tn(d, '{n} link', '{n} links'),
            onOpen: (newTab: boolean) => void openIn(1, 'note', n.path, { newTab }),
            onMenu: (e: React.MouseEvent) => openCtx(e, 'note', n.path, n.title)
          }))
      : []
  /** Whether the graph is what the right pane is showing, on screen. */
  const graphShown = activeTab(panes[1])?.kind === 'graph' && (split || focus === 1)

  /** An artifact's facts: where it lives, its file, when it was made and written, its comments, and its acts. */
  const artifactFacts = (a: ArtifactInfo | null): Fact[] => {
    if (!a) return []
    const notes = artifactNotes[a.path]
    const anchors = artifactAnchors[a.path] ?? {}
    const loose = notes?.ok ? notes.comments.filter((c) => anchors[c.id] === 'loose').length : 0
    const acts = artifactActs[a.path]
    const kept = artifactKept[a.path]
    return [
      { label: k('Folder'), value: folderLabel(a.folder) },
      { label: k('File'), value: a.path.slice(a.path.lastIndexOf('/') + 1), whole: true },
      { label: k('Created'), value: new Date(a.created).toLocaleDateString(locale()) },
      { label: k('Edited'), value: ago(a.edited) },
      ...(notes?.ok === false
        ? [{ label: k('Comments'), value: t('unreadable') }]
        : notes?.ok && notes.comments.length
          ? [
              {
                label: k('Comments'),
                value: loose
                  ? t('{n} · {loose} loose', { n: notes.comments.length, loose })
                  : String(notes.comments.length),
                // The pass, while any has yet to go to a thread.
                ...(notes.comments.some((c) => c.status === 'open')
                  ? { action: { label: k('go through'), run: () => void goThroughArtifact(a.path) } }
                  : {})
              }
            ]
          : []),
      // What its page asked done, as its log holds it: how many, and how many
      // its reader has yet to settle; the log itself, as text.
      ...(acts && (acts.total || acts.unreadable)
        ? [
            {
              label: k('Actions'),
              value: [
                String(acts.total),
                acts.unreadable ? t('status unreadable') : acts.waiting ? t('{n} waiting', { n: acts.waiting }) : ''
              ]
                .filter(Boolean)
                .join(' · '),
              action: { label: k('open as text'), run: () => void window.lanes.artifactActsSource(a.path) }
            }
          ]
        : []),
      // What its page keeps for itself, and a way to start it over — asked
      // first, the answer that keeps it the default. A file that does not read
      // is said, and left as it is: reset takes only one that reads.
      ...(kept === 'unreadable'
        ? [{ label: k('State'), value: t('unreadable') }]
        : kept
          ? [
              {
                label: k('State'),
                value: sizeLabel(kept.bytes),
                action: {
                  label: k('reset'),
                  ask: { question: t('Reset what this page keeps?'), yes: t('Reset') },
                  run: () => void resetKept(a.path)
                }
              }
            ]
          : [])
    ]
  }
  /** Throws away what a page keeps, once a person said so, and loads the page again to start from nothing. */
  const resetKept = async (path: string): Promise<void> => {
    if (!(await window.lanes.artifactStateReset(path))) return
    setArtifactKept((prev) => ({ ...prev, [path]: null }))
    setArtifactResets((prev) => ({ ...prev, [path]: (prev[path] ?? 0) + 1 }))
  }
  /**
   * An artifact's comments, listed: each one's words, and what it is about —
   * LOOSE where the page no longer has it, SENT once it has gone to a thread.
   * A row brings it into view on the page and opens it.
   */
  const artifactCommentRows = (path: string): LinkRow[] => {
    const notes = artifactNotes[path]
    if (!notes?.ok) return []
    const anchors = artifactAnchors[path] ?? {}
    const edited = artifactCache[path]?.edited ?? 0
    return notes.comments.map((c) => ({
      kind: anchors[c.id] === 'loose' ? k('LOOSE') : c.status === 'sent' ? k('SENT') : k('OPEN'),
      title: c.text,
      // A comment sent, whose page has been written since: said, so it can be
      // checked and resolved.
      meta:
        c.sent && edited > c.sent.at
          ? t('changed since you sent this · on “{what}”', { what: quoteLine(c.anchor, 60) || c.anchor.tag })
          : t('on “{what}”', { what: quoteLine(c.anchor, 60) || c.anchor.tag }),
      onOpen: () => {
        void openIn(1, 'artifact', path)
        setArtifactReveal((was) => ({ path, id: c.id, n: (was?.n ?? 0) + 1 }))
      }
    }))
  }

  const noteFacts: Fact[] = note
    ? [
        { label: k('Folder'), value: folderLabel(note.folder) },
        // The name on disk, which the title only usually matches. The folder is
        // the row above, so this is the last segment alone.
        { label: k('File'), value: note.path.slice(note.path.lastIndexOf('/') + 1), whole: true },
        { label: k('Created'), value: new Date(note.created).toLocaleDateString(locale()) },
        { label: k('Edited'), value: ago(note.edited) },
        // How long it is: what a writer is held to, whatever it is for.
        ...(noteCounts
          ? [
              { label: k('Words'), value: countSaid(noteCounts.words) },
              { label: k('Characters'), value: countSaid(noteCounts.chars) },
              { label: k('Without spaces'), value: countSaid(noteCounts.solid) },
              ...(noteCounts.minutes ? [{ label: k('Reading time'), value: t('{n} min', { n: noteCounts.minutes }) }] : [])
            ]
          : []),
        { label: k('Backlinks'), value: String(noteBacklinks.back.length) },
        ...(() => {
          // Tasks as a proportion: how much of this note is actually done.
          const lines = note.body.split('\n')
          const all = lines.filter((l) => /^\s*[-*+]\s+\[[ xX]\]/.test(l)).length
          if (!all) return []
          const done = lines.filter((l) => /^\s*[-*+]\s+\[[xX]\]/.test(l)).length
          return [{ label: k('Tasks'), value: `${done} / ${all}`, bar: done / all }]
        })(),
        // The comments still open in it — said only when there are some — and
        // the pass that goes through them.
        ...(() => {
          const n = findComments(note.body).length
          if (!n) return []
          const fact: Fact = { label: k('Comments'), value: String(n) }
          if (!note.readOnly) fact.action = { label: k('go through'), run: () => void goThrough(note.path) }
          return [fact]
        })()
      ]
    : []

  /**
   * One pane shows THE PANE YOU ARE IN, not always the left one. The roles are
   * unchanged — threads left, notes right — but collapsing the split while
   * reading a note used to drop you back on the thread you had left, which is
   * not what "one pane" was asked for. Everything that opens something sets
   * `focus` to that thing's own pane, so a chat still brings the chat pane back
   * with it.
   */
  /**
   * The empty surface for a pane, in one place: the pane that holds nothing
   * draws it, and so does a blank tab inside a pane that holds something. Two
   * descriptions would be two answers to the same question.
   */
  const emptyFor = (i: PaneIndex): EmptySurface => ({
    role: roleOf(i),
    starred: i === 1 ? emptyRows.starredNotes : emptyRows.starredChats,
    recent: i === 1 ? emptyRows.recentNotes : emptyRows.recentChats,
    pending:
      i === 1 ? openTasks : oneEach.filter((t) => t.waiting).length,
    onOpen: (kind, id) => void openIn(i, kind, id),
    onSearch: () => setPalette({ newTab: false }),
    onPending: () => setPalette({ newTab: false, kind: i === 1 ? 'tasks' : 'waiting' }),
    // Notes only: a new thread is ⌘T, which is the press that got you here.
    onNew: i === 1 ? () => void makeUntitled() : undefined
  })

  // With the whole window given to a page, its pane is the one shown.
  const shown: PaneIndex[] = staged ? [1] : split ? [0, 1] : [focus]
  /** What is drawn: what is shown, and the thread pane while it slides away. */
  const drawn: PaneIndex[] = fold.drawn && !shown.includes(0) ? [0, ...shown] : shown
  /*
   * THE BARS FOLDED AWAY (⌥0). No top bar — the search, the session clock,
   * the layout chips: each has its key — and in each pane only its tab row
   * above what it shows. The window's own buttons (close, minimise, zoom)
   * float over its top left whatever is drawn there, so what is leftmost
   * keeps clear of them: the rail sits a strip lower, with the buttons on
   * that strip; a pane that is leftmost starts its tab row past them (the
   * thread pane while it slides away still counts: it is still leftmost).
   */
  const slim = Boolean(state.slimBars)
  const railOut = !state.hideLeft && !staged
  const lightsFor = (i: PaneIndex): number =>
    slim && !railOut && i === drawn[0] ? LIGHTS_END - APP_PAD - (staged ? 0 : RAIL_STRIP + GUTTER) : 0
  /** The page in front on the right, while the right pane is on screen: the bar's and the strip's ring. */
  const pageInFront = frontPage && shown.includes(1) ? frontPage : null



  // Back/forward live in the top bar now and act on the focused pane's active
  // tab — one pair for the window, not one per pane.
  const ratio = Math.min(0.8, Math.max(0.2, state.splitRatio))
  /** Each pane measures its own width: the seam can be anywhere between them. */
  /**
   * Whether a pane is drawn as one of two. The thread pane on its way out is,
   * though the split has already closed: it leaves as it stood, at its width,
   * seated beside the note pane that now has the focus.
   */
  const paired = (i: PaneIndex): boolean => (split && !staged) || (i === 0 && !shown.includes(0))
  const paneWof = (i: PaneIndex): number =>
    paneWidth(vw, {
      hideLeft: state.hideLeft || staged,
      split: paired(i),
      share: i === 0 ? ratio : 1 - ratio
    })
  /*
   * The row's grow factors. Beside each other the note pane grows 1 and the
   * thread pane r/(1−r) — the same r : (1−r) as the seam's, but adding up to
   * at least one, which is what lets the thread pane's share slide all the way
   * down to nothing and back without the note pane falling short of the edge.
   */
  const growOf = (i: PaneIndex): number => (i === 0 && paired(0) ? ratio / (1 - ratio) : 1)
  /** The thread pane goes in its slot, which is the part of the row that slides. */
  const slotted = (i: PaneIndex, el: React.JSX.Element): React.JSX.Element =>
    i === 0 ? (
      <PaneSlot key={0} slot={fold.slot} slide={fold.slide} grow={growOf(0)} estimate={paneWof(0)}>
        {el}
      </PaneSlot>
    ) : (
      el
    )
  // Back and forward are keyboard-only between S1 and S5: they left the top
  // bar with the v2 chrome and their designed home is a pair of carets in the
  // pane head, which S5 builds. ⌘[ and ⌘] are unchanged throughout.
  const navPane: PaneIndex = focus

  return (
    // Provided once at the root: a wikilink's menu is reachable from the
    // transcript and the note reader alike.
    <WikiMenuContext.Provider value={wikiCtx}>
    <ArtifactOpenContext.Provider value={openArtifactLink}>
    <FileMenuContext.Provider value={fileMenu}>
    <VaultNamesContext.Provider value={vaultNames}>
    <div
      style={{
        height: '100vh',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        padding: 10,
        gap: 10,
        background: 'var(--desk)'
      }}
    >
      {/*
        38px, sitting on the desk with no surface of its own. The left padding
        clears the traffic lights: the window is `hiddenInset`, so they float
        over our own chrome from x=14 and would otherwise land on the wordmark.

        Not drawn at all with the bars folded away (⌥0). What the window is
        dragged by then is the desk's edge above the panes, the strip above
        the rail, and each tab row where it is empty.
      */}
      {slim ? (
        <>
          <div aria-hidden style={{ position: 'fixed', top: 0, left: 0, right: 0, height: APP_PAD, WebkitAppRegion: 'drag' } as React.CSSProperties} />
          {railOut ? (
            <div
              aria-hidden
              style={{ position: 'fixed', top: 0, left: 0, width: APP_PAD + LEFT_RAIL + GUTTER, height: SLIM_RAIL_TOP + APP_PAD, WebkitAppRegion: 'drag' } as React.CSSProperties}
            />
          ) : null}
        </>
      ) : (
      <div
        data-topbar="1"
        style={{
          height: 38,
          flex: 'none',
          display: 'flex',
          alignItems: 'center',
          padding: '0 6px 0 68px',
          WebkitAppRegion: 'drag'
        } as React.CSSProperties}
      >
        <Wordmark />

        {/* Two spacers, so the pill centres against the whole bar rather than
            against whatever the wordmark left of it. */}
        <div style={{ flex: 1, minWidth: 8 }} />
        <SearchPill onClick={() => setPalette({ newTab: false })} />
        <div style={{ flex: 1, minWidth: 8 }} />

        <div
          style={
            {
              display: 'flex',
              alignItems: 'center',
              gap: 2,
              flex: 'none',
              WebkitAppRegion: 'no-drag'
            } as React.CSSProperties
          }
        >
          <SessionClock
            endsAt={state.sessionEndsAt}
            usage={state.usage}
            onSet={(sessionEndsAt) => patch({ sessionEndsAt })}
          />
          {/* Ours: the original design has no creation story at all, and
              ⌘T / ⌘N need a button to be the place the decision is offered. */}
          <TopChip
            title={t('New thread or note')}
            testId="new-button"
            onClick={() => setNewMenu((v) => !v)}
          >
            <PlusGlyph />
          </TopChip>
          <TopChip
            title={state.hideLeft ? t('Show the browser (⌥1)') : t('Hide the browser (⌥1)')}
            on={!state.hideLeft}
            onClick={() => patch({ hideLeft: !state.hideLeft })}
          >
            <BrowseGlyph />
          </TopChip>
          <TopChip
            title={split ? t('One pane (⌘\\)') : t('Two panes side by side (⌘\\)')}
            on={split}
            onClick={toggleSplit}
          >
            <SplitGlyph />
          </TopChip>
          <TopChip
            title={graphShown ? t('Put the graph away (⌥5)') : t('The graph of your notes (⌥5)')}
            testId="graph-button"
            on={graphShown}
            onClick={toggleGraph}
          >
            <GraphGlyph />
          </TopChip>
          <TopChip
            title={t('Pages (⌥6): the ones you keep (⌥⌘1–9), the ones changed lately, and all of them (⌘O)')}
            testId="pages-button"
            on={pagesBar}
            onClick={togglePagesBar}
          >
            <PagesGlyph />
          </TopChip>
          {state.homeArtifact ? (
            <TopChip
              title={t('Home: {page} (⌥4)', {
                page:
                  artifactCache[state.homeArtifact]?.title ??
                  allArtifacts.find((a) => a.path === state.homeArtifact)?.title ??
                  state.homeArtifact.slice(state.homeArtifact.lastIndexOf('/') + 1)
              })}
              testId="home-button"
              on={homeShown}
              onClick={() => void goHome()}
            >
              <HomeGlyph />
            </TopChip>
          ) : null}
          <TopChip
            title={t('Appearance: {now} — click for {next}', {
              now: t(THEME_WORDS[state.theme] ?? state.theme),
              next: t(THEME_WORDS[cycleTheme(state.theme)] ?? cycleTheme(state.theme))
            })}
            on={state.theme === 'auto'}
            onClick={() => patch({ theme: cycleTheme(state.theme) })}
          >
            <AppearanceGlyph theme={state.theme} />
          </TopChip>
          <TopChip title={t('Settings (⌘,)')} onClick={() => setSettingsOpen(true)}>
            <CogGlyph />
          </TopChip>
        </div>
      </div>
      )}

      {/* One gutter value everywhere: rail↔pane, pane↔pane, row↔status bar. */}
      <div
        style={{ flex: 1, display: 'flex', minHeight: 0, position: 'relative', gap: 10 }}
        data-ws="1"
      >
        {/*
          One box that slides between 250px and 11px, rather than two
          components swapped by a ternary. The pane beside it is carried by the
          same easing instead of snapping to its new size.
        */}
        {/* Put away whole while a page has the window — not slid shut, so
            the page has the window at once — and kept, so the rail comes back
            as it was left. */}
        <div style={{ display: staged ? 'none' : 'contents' }}>
        <RailShell hidden={state.hideLeft} onShow={() => patch({ hideLeft: false })} top={slim ? SLIM_RAIL_TOP : 0}>
          <RailMemo
            // What the rail shows lags the rest of the window by a render when
            // the window is busy: opening a note is drawn first, the row that
            // bolds for it a moment later. See RailMemo.
            threads={railThreads}
            notes={railNotes}
            pages={allArtifacts}
            sig={state}
            showingSig={railShowing}
            lanes={lanes}
            mode={state.railMode}
            // Leaving a mode folds it back up. An expansion is a thing you did
            // to answer a question — "what else is in here" — not a shape you
            // chose for the rail, and coming back to RECENT to find yesterday's
            // 150 threads still unfolded is the rail having remembered the
            // wrong thing. The fold is per-visit; the mode is the setting.
            onMode={rf('onMode', (m) => patch({ railMode: m, moreDirs: [] }))}
            marks={state.marks}
            onToggleMark={rf('onToggleMark', (id) =>
              patch({
                marks: state.marks.includes(id)
                  ? state.marks.filter((m) => m !== id)
                  : [...state.marks, id]
              })
            )}
            starredOpen={state.starredOpen}
            onToggleStarred={rf('onToggleStarred', () => patch({ starredOpen: !state.starredOpen }))}
            openDirs={state.openDirs}
            onOpenDirs={rf('onOpenDirs', (dirs) => patch({ openDirs: dirs }))}
            collapsedLanes={state.collapsedFolders}
            onCollapsedLanes={rf('onCollapsedLanes', (l) => patch({ collapsedFolders: l }))}
            moreDirs={state.moreDirs}
            onMoreDirs={rf('onMoreDirs', (dirs) => patch({ moreDirs: dirs }))}
            perBand={Math.max(1, state.perLane)}
            sort={state.notesSort}
            onSort={rf('onSort', (next) => patch({ notesSort: next }))}
            query={query}
            onQuery={rf('onQuery', setQuery)}
            searchRef={searchRef}
            loading={notesLoading}
            laneOfChat={rf('laneOfChat', (id) => laneOf(id))}
            showing={rf('showing', (kind, id) =>
              railShown.some(
                (t) =>
                  // The row is the thread, so any path of it showing is the row
                  // showing — otherwise a thread you are reading loses its bold
                  // the moment you step to another of its paths.
                  t.kind === kind && (kind === 'chat' ? sameThread(t.id, id) : t.id === id)
              )
            )}
            titleOfNote={rf('titleOfNote', (path) => noteTitles.current.get(path) ?? path)}
            onOpen={rf('onOpen', (kind, id, newTab) => {
              void openIn(0, kind, id, { newTab })
              // "Keep the browser open", off: the rail hides again once it has
              // done its job, which is what makes it a browser rather than a
              // permanent column.
              if (!state.flags.railSticky) patch({ hideLeft: true })
            })}
            onContext={rf('onContext', (e, kind, id, title) => openCtx(e, kind, id, title))}
            onDrag={rf('onDrag', (kind, id) => setDrag({ kind, id }))}
            onDragEnd={rf('onDragEnd', () => {
              setDrag(null)
              setDropPane(null)
            })}
            onHide={rf('onHide', () => patch({ hideLeft: true }))}
            onVisibleOrder={rf('onVisibleOrder', setVisibleOrder)}
            elsewhere={liveMap}
          />
        </RailShell>
        </div>

        {drawn.map((i) => {
          const pane = panes[i]
          const tab = activeTab(pane)
          // An empty pane is a destination, not a failure. It names the kind it
          // holds and offers somewhere to go, so it renders instead of a Pane
          // rather than forcing the strip to keep a last tab hostage.
          if (!tab)
            return slotted(i,
              <EmptyPane
                key={i}
                focused={paired(i) ? focus === i : true}
                split={paired(i)}
                grow={i === 0 ? 1 : growOf(i)}
                lift={state.flags.paneLift}
                {...emptyFor(i)}
                dropping={dropPane === i}
                onFocus={() => setFocus(i)}
                onDragOver={(e) => {
                  if (!drag) return
                  e.preventDefault()
                  e.dataTransfer.dropEffect = 'move'
                  if (dropPane !== i) setDropPane(i)
                }}
                onDragLeave={(e) => {
                  if (e.currentTarget.contains(e.relatedTarget as Node)) return
                  if (dropPane === i) setDropPane(null)
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  onPaneDrop(i)
                }}
                seam={
                  split && i === 1 ? (
                    <SplitSeam onRatio={setRatio} />
                  ) : null
                }
              />
            )
          const chatId = tab.kind === 'chat' ? tab.id : null
          const cfg = settingsFor(chatId)
          const at = visibleOrder.findIndex((e) => e.kind === tab.kind && e.id === tab.id)
          return slotted(i,
            <Pane
              key={i}
              pane={pane}
              keepPages={i === 1 ? keptPaths : undefined}
              tab={tab}
              index={i}
              split={paired(i)}
              // Not `focus === i`: with the split closed there is one pane and
              // it is by definition the focused one — it is the one `focus`
              // names, and a lone pane draws no focus ring either way.
              focused={paired(i) ? focus === i : true}
              vw={vw}
              lift={state.flags.paneLift}
              empty={emptyFor(i)}
              paneW={paneWof(i)}
              // Inside its slot the thread pane fills it; the slot has the share.
              grow={i === 0 ? 1 : growOf(i)}
              onRatio={setRatio}
              textScale={state.textScale}
              composerH={state.composerH}
              onComposerH={(px) => patch({ composerH: px })}
              // Only when the *other* pane is on a note: referencing the note
              // you are looking at from the chat beside it is the whole point.
              refNote={(() => {
                if (!split || tab.kind !== 'chat') return null
                const other = activeTab(panes[(1 - i) as PaneIndex])
                if (!other || other.kind !== 'note') return null
                return { title: noteCache[other.id]?.title ?? other.title, path: other.id }
              })()}
              onReference={() => {
                const other = activeTab(panes[(1 - i) as PaneIndex])
                if (!other || other.kind !== 'note') return
                // A wikilink, not the body: the CLI runs in the vault and can
                // open the path itself, and pasting a whole note into the
                // prompt spends the context window on something already on disk.
                const link = `[[${other.id.replace(/\.md$/, '')}]]`
                const cur = tab.composer
                patchTab(i, {
                  composer: cur ? `${cur.replace(/\s*$/, '')} ${link} ` : `${link} `
                })
              }}
              showCtx={state.flags.showCtx}
              showTools={state.flags.logTools}
              threadPlace={placeOf(chatId)}
              navPosition={
                visibleOrder.length ? (at < 0 ? '–' : `${at + 1}/${visibleOrder.length}`) : ''
              }
              // Starring is about the THREAD, and the rail lists it under its
              // root — so a star set from a row and a star read on a path have
              // to be the same star, or the head shows hollow on a thread the
              // rail shows filled.
              starred={state.marks.includes(rootOf(tab.id))}
              /*
               * What the picker offers: everything, less whatever Settings has
               * put away — plus this thread's OWN model, always, even when it
               * is one of the hidden ones. A picker that cannot show what the
               * thread is set to is a picker that lies about it.
               */
              models={allModels.filter(
                (m) => !state.modelsOff.includes(m.id) || m.id === cfg.model
              )}
              model={cfg.model}
              effort={cfg.effort}
              safety={state.safety}
              elapsed={
                tab.pending
                  ? `${Math.max(0, Math.round((now - tab.pending.started) / 1000))}s`
                  : ''
              }
              measure={state.measure}
              showPlace={state.flags.showLane}
              detailsOpen={details[i]}
              onToggleDetails={() =>
                setDetails((prev) => {
                  const next = prev.slice() as [boolean, boolean]
                  next[i] = !next[i]
                  return next
                })
              }
              facts={
                tab.kind === 'plugin'
                  ? pluginFacts(tab.id)
                  : tab.kind === 'graph'
                  ? graphFacts
                  : tab.kind === 'artifact'
                  ? artifactFacts(artifactCache[tab.id] ?? null)
                  : tab.kind === 'chat'
                  ? [
                      // No lanes, no row for one.
                      ...(lanes.length ? [{ label: k('Lane'), value: placeOf(tab.id) }] : []),
                      { label: k('Model'), value: allModels.find((m) => m.id === cfg.model)?.name ?? cfg.model },
                      { label: k('Effort'), value: cfg.effort.toUpperCase() },
                      { label: k('Turns'), value: String(tab.messages.length) },
                      ...(tab.context
                        ? [
                            {
                              label: k('Context'),
                              value: `${tokens(tab.context.used)} / ${tokens(tab.context.window)}`,
                              bar: tab.context.used / tab.context.window
                            }
                          ]
                        : [])
                    ]
                  : noteFacts
              }
              linksLabel={
                tab.kind === 'chat'
                  ? t('NOTES IN CONTEXT')
                  : tab.kind === 'artifact'
                    ? t('COMMENTS')
                    : tab.kind === 'graph'
                      ? t('MOST LINKED')
                      : tab.kind === 'plugin'
                        ? ''
                        : t('LINKED FROM')
              }
              links={
                tab.kind === 'chat'
                  ? chatLinkRows
                  : tab.kind === 'note'
                    ? noteLinkRows
                    : tab.kind === 'graph'
                      ? graphLinkRows
                      : tab.kind === 'plugin'
                        ? []
                        : artifactCommentRows(tab.id)
              }
              canBack={canGo(tab.hist, -1)}
              canForward={canGo(tab.hist, 1)}
              onBack={() => void histGo(i, -1)}
              onForward={() => void histGo(i, 1)}
              starredOf={(t) => state.marks.includes(rootOf(t.id))}
              onCloseOthers={(at) => {
                const { gone } = closeOthersAt(panesRef.current[i], at)
                // Everything closed by hand is reopenable, however many went at
                // once — ⇧⌘T is the undo for this too, not only for one ✕.
                for (const t of (gone ?? []).slice().reverse()) {
                  if (isBlank(t) || (t.kind === 'chat' && t.fresh && !t.messages.length)) continue
                  reopenable.current = [
                    { kind: t.kind, id: t.id, title: t.title, pane: i },
                    ...reopenable.current.filter((r) => !(r.kind === t.kind && r.id === t.id))
                  ].slice(0, 12)
                }
                setPanes((prev) => {
                  const next = prev.slice() as [PaneState, PaneState]
                  const { pane: trimmed, closed } = closeOthersAt(next[i], at)
                  next[i] = trimmed
                  dropSessions(closed, next)
                  return next
                })
              }}
              onToggleStarTab={(at) => {
                // Stars belong to the OBJECT, so this writes the same store the
                // rail's Starred card reads — not the tab's own pin.
                const t = panesRef.current[i].tabs[at]
                if (!t) return
                const star = t.kind === 'chat' ? rootOf(t.id) : t.id
                patch({
                  marks: state.marks.includes(star)
                    ? state.marks.filter((m) => m !== star)
                    : [...state.marks, star]
                })
              }}
              onRevealTab={(at) => {
                const t = panesRef.current[i].tabs[at]
                if (t?.kind === 'note' || t?.kind === 'artifact') void window.lanes.reveal(t.id)
              }}
              onCopyTab={(at, as) => {
                // A page is a file too, and its path is how a thread is
                // pointed at one; it has no [[link]] of its own to copy.
                const t = panesRef.current[i].tabs[at]
                if (t?.kind === 'note') return copyNote(t.id, as)
                if (t?.kind === 'artifact' && as === 'path') return copyNote(t.id, 'path')
                return Promise.resolve(false)
              }}
              homeOf={(t) => t.kind === 'artifact' && t.id === state.homeArtifact}
              onToggleHomeTab={(at) => {
                const t = panesRef.current[i].tabs[at]
                if (t?.kind !== 'artifact') return
                patch({ homeArtifact: t.id === stateRef.current?.homeArtifact ? null : t.id })
              }}
              onRenameTab={(at) => {
                // The field lives in the pane head, which shows the ACTIVE tab
                // — so a right-click on a tab you are not in selects it first,
                // the same way the rail's Rename… opens the thread before it
                // renames it. Notes do not offer the item at all.
                const t = panesRef.current[i].tabs[at]
                if (!t || t.kind === 'artifact' || t.kind === 'graph') return
                selectTab(i, at)
                setFocus(i)
                setRenaming(t.id)
              }}
              onSelectTab={(ti) => selectTab(i, ti)}
              onCloseTab={(ti) => closeTabIn(i, ti)}
              /* One field, two things underneath: a thread's name is an
                 override the app keeps, a note's is its heading and its
                 filename. The head does not have to know which. */
              renaming={renaming === tab.id}
              onStartRename={() => {
                if (tab.kind !== 'artifact' && tab.kind !== 'graph') setRenaming(tab.id)
              }}
              onRename={(next) => {
                setRenaming(null)
                if (tab.kind === 'chat') renameChat(tab.id, next)
                else if (tab.kind === 'note' && next.trim()) void renameNoteTo(tab.id, next)
              }}
              onCancelRename={() => setRenaming(null)}
              onMoveNote={() => setMoving(tab.kind === 'note' ? tab.id : null)}
              onReorderTab={(a, b) =>
                setPanes((prev) => {
                  const next = prev.slice() as [PaneState, PaneState]
                  next[i] = moveTab(next[i], a, b)
                  return next
                })
              }
              onTogglePinTab={(ti) =>
                setPanes((prev) => {
                  const next = prev.slice() as [PaneState, PaneState]
                  next[i] = togglePin(next[i], ti)
                  return next
                })
              }
              // The strip's + opens the palette in new-tab mode, which is
              // what its tooltip has always said. ⌘T is the instant new chat;
              // the + is "open something else", and on the note strip a chat
              // is not something it could open anyway.
              onPlus={() => setPalette({ newTab: true })}
              finding={findPane === i}
              findNonce={findNonce}
              findQuery={findQuery.current}
              onFindQuery={(q) => {
                findQuery.current = q
              }}
              onCloseFind={() => setFindPane(null)}
              dropping={dropPane === i}
              onDragOver={(e) => {
                if (!drag) return
                e.preventDefault()
                e.dataTransfer.dropEffect = 'move'
                if (dropPane !== i) setDropPane(i)
              }}
              onDragLeave={(e) => {
                if (e.currentTarget.contains(e.relatedTarget as Node)) return
                if (dropPane === i) setDropPane(null)
              }}
              onDrop={(e) => {
                e.preventDefault()
                e.stopPropagation()
                onPaneDrop(i)
              }}
              onFocus={() => setFocus(i)}
              onPrev={() => flip(i, -1)}
              onNext={() => flip(i, 1)}
              onToggleStar={() => {
                // Threads are starrable too — the Starred card holds both
                // kinds, so a head that refused for one of them was writing to
                // half the store it reads from.
                const star = tab.kind === 'chat' ? rootOf(tab.id) : tab.id
                patch({
                  marks: state.marks.includes(star)
                    ? state.marks.filter((x) => x !== star)
                    : [...state.marks, star]
                })
              }}
              onAction={() => {
                setSplit(false)
                setFocus(0)
              }}
              note={tab.kind === 'note' ? (noteCache[tab.id] ?? null) : null}
              artifact={tab.kind === 'artifact' ? (artifactCache[tab.id] ?? null) : null}
              graph={
                tab.kind === 'graph'
                  ? {
                      graph: vaultGraph,
                      shape: graphShape,
                      view: graphView,
                      lanes,
                      threads: graphThreads,
                      open: inkedNotes,
                      aim: graphAim,
                      onView: (next) => patch({ graphView: next }),
                      onOpen: (kind, id, newTab) => void openIn(paneFor(kind), kind, id, { newTab }),
                      onMenu: (e, kind, id, title) => openCtx(e, kind, id, title)
                    }
                  : null
              }
              artifactComments={tab.kind === 'artifact' ? (artifactNotes[tab.id] ?? null) : null}
              // The head folded, for the page in front: the way its tab's menu
              // left it, or — the whole window being given to its pane — anyway.
              artifactFull={tab.kind === 'artifact' && ((i === 1 && staged) || state.fullArtifacts.includes(tab.id))}
              artifactStaged={i === 1 && staged}
              onArtifactStage={toggleStage}
              slim={slim}
              onToggleSlim={toggleSlim}
              lightsInset={lightsFor(i)}
              headHiddenOf={(t) => t.kind === 'artifact' && state.fullArtifacts.includes(t.id)}
              onToggleHeadTab={(at) => {
                const t = panesRef.current[i].tabs[at]
                if (t?.kind === 'artifact' && t.id) headFor(t.id, !state.fullArtifacts.includes(t.id))
              }}
              // Each section's own, by its tab id: the one in front, and those standing behind their tabs.
              pluginFor={(id) => {
                const at = sectionOf(plugins, id)
                const [plugin, section] = id.split('/')
                return {
                  plugin: at?.plugin.id ?? plugin ?? '',
                  section: at?.section.id ?? section ?? '',
                  title: at?.section.title ?? section ?? id,
                  status: at ? at.plugin.status : null,
                  error: at ? at.plugin.error : t('no plugin has this section — see Settings → Plugins'),
                  staged: i === 1 && staged,
                  reloadAsked: pluginReloads[id] ?? 0,
                  onKey: keyFromPage,
                  onMessage: (text: string) => draftFromPlugin(id, text),
                  onNewThread: (text: string, title: string) => threadFromPlugin(id, text, title),
                  onOpenPage: (path: string) => openArtifactLink(path),
                  onStage: toggleStage,
                  onOpenThread: (sessionId: string) => openThread(sessionId, paneFor('chat')),
                  onWindow: (to: 'own' | 'back') => {
                    if (to === 'own') detachSection(id)
                  },
                  meta: at ? [at.plugin.name, at.plugin.version].filter(Boolean).join(' ') : ''
                }
              }}
              // Each page's own, by its path: the one in front, and those kept
              // standing behind their tabs.
              artifactFor={(path) => ({
                info: artifactCache[path] ?? null,
                comments: artifactNotes[path] ?? null,
                reveal: artifactReveal?.path === path ? artifactReveal : null,
                full: (i === 1 && staged) || state.fullArtifacts.includes(path),
                onKey: keyFromPage,
                reloadAsked: artifactReloads[path] ?? 0,
                poke: artifactPoke,
                onTitle: (title) => {
                  artifactTitled(path, title)
                  if (keptRef.current.has(path)) shootSoon(8000)
                },
                onReread: () => artifactReread(path),
                onComment: (op) => artifactComment(path, op),
                onAnchored: (states) => setArtifactAnchors((prev) => ({ ...prev, [path]: states })),
                onSendComment: (comment, now) => void sendComment(path, comment, now),
                onDraft: (label, text) => void draftFromPage(path, label, text),
                onActs: (acts) => setArtifactActs((prev) => ({ ...prev, [path]: acts })),
                onKept: (kept) => setArtifactKept((prev) => ({ ...prev, [path]: kept })),
                resetAsked: artifactResets[path] ?? 0,
                homeAsked: homeAsked?.path === path ? homeAsked : NO_HOME_ASKED,
                onHomeKey: () => void goHome(false)
              })}
              onQuote={(text) =>
                quoteInto(
                  split ? ((1 - i) as PaneIndex) : i,
                  (tab.kind === 'note' ? noteCache[tab.id]?.title : null) ?? 'note',
                  text
                )
              }
              signedOut={signedOut}
              cliMissing={cliMissing}
              away={(() => {
                const away = chatId && !tab.fresh ? awayMap.get(chatId) : undefined
                if (!away || !chatId) return undefined
                const th = threadById.get(chatId)
                return { busy: away.busy, remote: th?.remote ?? null, via: th?.via ?? null, nudge: awayNudge[chatId] ?? 0 }
              })()}
              onCopyAway={() => void copyAway(i)}
              phone={chatId && !tab.fresh ? (phones[chatId] ?? null) : null}
              onPhone={chatId && !tab.fresh && !awayMap.has(chatId) ? (on) => togglePhone(i, on) : undefined}
              onCheckCli={askAuth}
              onWiki={(target, newTab, how) =>
                followWiki(target, tab.kind === 'chat' ? i : undefined, newTab, how?.address)
              }
              onBranch={(at, mode) => void branchFrom(i, at, mode)}
              onGoPath={(id) => void goPath(i, id)}
              busyPath={(id) => awayNow[id] ?? null}
              onSeamMenu={(e, id, label) => {
                e.preventDefault()
                e.stopPropagation()
                const host = document.querySelector('[data-ws]')
                const r = host?.getBoundingClientRect()
                const w = r?.width ?? 1200
                const h = r?.height ?? 800
                setPathCtx({
                  id,
                  label,
                  // A thread's root is the conversation itself, not one of the
                  // ways it went, so it is not something to let go of here.
                  removable: Boolean(state.pathways[id]),
                  x: Math.max(6, Math.min(e.clientX - (r?.left ?? 0), Math.max(6, w - 202))),
                  y: Math.max(6, Math.min(e.clientY - (r?.top ?? 0), Math.max(6, h - 160)))
                })
              }}
              threadOf={rootOf}
              pathNote={(() => {
                if (tab.kind !== 'chat') return ''
                const order = pathOrder(tab.id)
                const at = order.indexOf(tab.id)
                return at < 0 ? '' : t('path {n} of {all}', { n: at + 1, all: order.length })
              })()}
              onSaveNote={(body) => {
                if (tab.kind === 'note') saveNote(tab.id, body)
              }}
              noteId={tab.kind === 'note' ? noteIdOf(tab.id) : tab.key}
              onCommitTitle={(title) => {
                if (tab.kind === 'note') void commitNoteTitle(tab.id, title)
              }}
              // Its own conflict, not whichever note conflicted last: any number
              // of notes can be held, each until its own person chooses.
              conflict={tab.kind === 'note' && conflicts.has(tab.id)}
              onKeepMine={() => {
                if (tab.kind === 'note') keepMine(tab.id)
              }}
              saveTrouble={tab.kind === 'note' ? saveTrouble[tab.id] : undefined}
              onEditing={(open) => {
                editingNote.current = open
              }}
              onReloadNote={() => {
                if (tab.kind === 'note') reloadNote(tab.id)
              }}
              writing={tab.kind === 'note' ? Boolean(writeOn[noteIdOf(tab.id)]) : false}
              writeSession={tab.kind === 'note' ? (writeOn[noteIdOf(tab.id)] ?? 0) : 0}
              onWriting={(on) => {
                if (tab.kind === 'note') setWriting(tab.id, on)
              }}
              write={{ focus: state.writeFocus, typewriter: state.writeTypewriter }}
              onWrite={(next) => patch({ writeFocus: next.focus, writeTypewriter: next.typewriter })}
              tocPref={tocOff[tab.key]}
              onToc={(shut) => setTocOff((was) => ({ ...was, [tab.key]: shut }))}
              freshNote={freshNote}
              commentLand={commentLand}
              freshChat={freshChat}
              onClearQuote={() => patchTab(i, { quote: null })}
              onImages={(next) => patchTab(i, { images: next })}
              onComposer={(v) => patchTab(i, { composer: v })}
              onSend={() => send(i)}
              onAnswer={(approved, always) => {
                const ask = tab.ask
                if (!ask) return
                patchTab(i, { ask: null })
                void window.lanes.answer(ask, approved, always === true)
                if (approved) patchTab(i, { pending: { verb: t('Steeping'), started: Date.now() } })
              }}
              onStop={() => {
                if (chatId) void window.lanes.interrupt(chatId)
                patchTab(i, { pending: null })
              }}
              onModel={(model) => {
                if (!chatId) return
                patch({
                  threadSettings: { ...state.threadSettings, [chatId]: { ...cfg, model } }
                })
                void window.lanes.configure(optionsFor(chatId, { model, fresh: tab.fresh }))
              }}
              onEffort={(effort) => {
                if (!chatId) return
                patch({
                  threadSettings: { ...state.threadSettings, [chatId]: { ...cfg, effort } }
                })
                void window.lanes.configure(optionsFor(chatId, { effort, fresh: tab.fresh }))
              }}
            />
          )
        })}


        {/*
          The note navigator is gone. It was the whole vault of notes in a
          column of its own, and everything it did now has a better home: the
          rail's Folders mode is the tree, its Starred card is what STARRED was,
          the details panel under the pane title carries the identity block and
          its counters, and ⌘K reaches anything none of those surface.
        */}

        {ctx ? (
          <ContextMenu
            ctx={ctx}
            split={split}
            lanes={lanes}
            currentLane={ctx.kind === 'chat' ? (laneOf(ctx.id)?.id ?? null) : null}
            onRename={
              ctx.kind === 'chat'
                ? () => {
                    const id = ctx.id
                    setCtx(null)
                    // Renaming happens in the pane header, so the chat has to be
                    // in a pane first. Already open somewhere counts.
                    const pane = targetPane()
                    const here = panesRef.current[pane].tabs.some(
                      (t) => t.kind === 'chat' && t.id === id
                    )
                    if (!here) void openIn(pane, 'chat', id, { newTab: true })
                    setFocus(pane)
                    setRenaming(id)
                  }
                : null
            }
            marked={state.marks.includes(ctx.id)}
            onRenameNote={() => {
              const id = ctx.id
              setCtx(null)
              if (ctx.kind !== 'note') return
              // The field is in the head, so the note has to be in the pane
              // first — the same move the thread's own Rename… makes.
              const here = panesRef.current[1].tabs.some((t) => t.kind === 'note' && t.id === id)
              if (!here) void openIn(1, 'note', id, { newTab: true })
              setFocus(1)
              setRenaming(id)
            }}
            onMoveNote={() => {
              const id = ctx.id
              setCtx(null)
              if (ctx.kind === 'note') setMoving(id)
            }}
            onTrashNote={() => {
              const id = ctx.id
              setCtx(null)
              if (ctx.kind === 'note') void trashNoteAt(id)
            }}
            onExportPdf={() => {
              const id = ctx.id
              setCtx(null)
              // The note need not be open anywhere — main reads it itself — so
              // there is nothing here to fetch and nothing to repair after.
              if (ctx.kind === 'note') void window.lanes.notePdf(id)
            }}
            onReveal={() => {
              const id = ctx.id
              setCtx(null)
              if (ctx.kind === 'note') void window.lanes.reveal(id)
            }}
            // The menu says Copied and closes itself, so it is not closed here.
            onCopy={(as) => (ctx.kind === 'note' ? copyNote(ctx.id, as) : Promise.resolve(false))}
            onNewChat={() => {
              const id = ctx.id
              setCtx(null)
              newTabIn(targetPane(), id)
            }}
            onOpen={() => {
              setCtx(null)
              void openIn(0, ctx.kind === 'chat' ? 'chat' : 'note', ctx.id)
            }}
            onOpenNewTab={() =>
              openInPane(0, ctx.kind === 'chat' ? 'chat' : 'note', ctx.id)
            }
            onMoveLane={(lane) => {
              // Under the thread's own id, which is where `laneOf` looks for
              // it: a tab's menu can carry a path, and a lane filed under one
              // would not be found again from any other.
              patch({
                laneOverrides: {
                  ...state.laneOverrides,
                  [ctx.kind === 'chat' ? rootOf(ctx.id) : ctx.id]: lane
                }
              })
              setCtx(null)
            }}
            onToggleMark={() => {
              patch({
                marks: state.marks.includes(ctx.id)
                  ? state.marks.filter((m) => m !== ctx.id)
                  : [...state.marks, ctx.id]
              })
              setCtx(null)
            }}
            onClose={() => setCtx(null)}
          />
        ) : null}

        {pathCtx ? (
          <PathMenu
            target={pathCtx}
            onRead={() => {
              void goPath(0, pathCtx.id)
              setPathCtx(null)
            }}
            onRename={(label) => void namePath(pathCtx.id, label)}
            onTrash={() => {
              void trashPath(pathCtx.id)
              setPathCtx(null)
            }}
            onClose={() => setPathCtx(null)}
          />
        ) : null}

        {fileCtx ? (
          <FileMenu
            target={fileCtx}
            onOpen={(f) => {
              setFileCtx(null)
              void window.lanes.openFound(f.path)
            }}
            onReveal={(f) => {
              setFileCtx(null)
              void window.lanes.revealFound(f.path)
            }}
            // Where main found it, whole — the path it handed out.
            onCopy={(f) =>
              navigator.clipboard.writeText(f.path).then(
                () => true,
                () => false
              )
            }
            onClose={() => setFileCtx(null)}
          />
        ) : null}
      </div>

      {staged ? null : (
        // While something is read aloud, the bar is its player.
        <StatusLine
          onGo={goToReading}
          onRate={readingRate}
          bar={
            <StatusBar
              threads={oneEach.length}
              notes={allNotes.length}
              lanes={lanes.length}
              sweptAt={sweptAt}
              right={
                update || updateLanded ? (
                  <UpdateStatus update={update} landed={updateLanded} onRestart={restartUpdate} onCancel={cancelUpdate} />
                ) : null
              }
            />
          }
        />
      )}

      {pagesBar ? (
        <PagesBar
          pages={starredPages.map(barPageOf)}
          home={state.homeArtifact && pagePaths.has(state.homeArtifact) && !starredPages.includes(state.homeArtifact) ? barPageOf(state.homeArtifact) : null}
          homePath={state.homeArtifact}
          recent={[...allArtifacts]
            .filter((a) => !starredPages.includes(a.path) && a.path !== state.homeArtifact)
            .sort((a, b) => b.edited - a.edited)
            .slice(0, 5)
            .map((a) => barPageOf(a.path))}
          shots={shots}
          showing={pageInFront}
          onOpen={(path) => {
            closePagesBar()
            if (path !== pageInFront) openPage(path)
          }}
          onHome={() => {
            closePagesBar()
            if (state.homeArtifact !== pageInFront) void goHome()
          }}
          onStar={starPage}
          onMove={movePage}
          onFind={() => {
            setPagesBar(false)
            setPalette({ newTab: false, kind: 'artifacts' })
          }}
          onClose={closePagesBar}
        />
      ) : null}

      {/* The quick menu at the right edge, over everything but the sheets. */}
      <EdgeMenu
        prefs={state.edgeMenu}
        onPrefs={(edgeMenu) => patch({ edgeMenu })}
        items={edgeItems}
        defaults={edgeDefaults}
        showing={edgeShowing}
        extraKeys={edgeExtraKeys}
        blocked={settingsOpen || moreSettings || palette !== null || pagesBar || moving !== null}
        slim={slim}
        editAsk={edgeEditAsk}
        onOpen={openEdge}
      />

      {newMenu ? (
        <NewMenu
          onChat={() => {
            setNewMenu(false)
            newTabIn(navPane)
          }}
          onNote={() => {
            setNewMenu(false)
            void makeUntitled()
          }}
          onClose={() => setNewMenu(false)}
        />
      ) : null}

      {moving ? (
        <MoveNote
          title={noteCache[moving]?.title ?? moving}
          from={noteCache[moving]?.folder ?? moving.split('/').slice(0, -1).join('/')}
          folders={[...new Set(allNotes.map((n) => (n.folder === '.' ? '' : n.folder)))]
            .filter((f) => !isReadOnly(f, state.readOnlyFolders, openFolders(state)))
            .sort()}
          onMove={(folder) => {
            const id = moving
            setMoving(null)
            void moveNoteTo(id, folder)
          }}
          onClose={() => setMoving(null)}
        />
      ) : null}

      {peek ? (
        <NotePeek
          path={peek}
          onClose={() => setPeek(null)}
          onOpen={(path) => {
            setPeek(null)
            void followWiki(path, undefined, true, true)
          }}
          onWiki={(target, newTab, how) => followWiki(target, undefined, newTab, how?.address)}
        />
      ) : null}

      <FromPhone
        offers={phoneOffers}
        low={staged}
        onOpen={(id) => void openFromPhone([id])}
        onOpenAll={() => void openFromPhone(phoneOffers.map((o) => o.id))}
        onLetGo={() => {
          phoneDone(phoneOffers.map((o) => o.id))
          setPhonePing(false)
        }}
      />

      {palette ? (
        <Palette
          // Asked for again on another list (⌘O over ⌘K): opened anew on it.
          key={palette.kind ?? 'all'}
          threads={oneEach}
          notes={allNotes}
          artifacts={allArtifacts}
          starredPages={starredPages}
          laneOf={laneOf}
          hasLanes={lanes.length > 0}
          targetFor={(kind) =>
            kind === 'chat' || kind === 'newChat'
              ? t('opens in the thread pane')
              : kind === 'prompt' || kind === 'skill' || kind === 'review'
                ? t('runs in a new thread')
                : kind === 'comment'
                  ? t('opens in the note pane, at it')
                  : kind === 'artifact' || kind === 'graph' || kind === 'plugin'
                    ? t('opens on the right')
                    : t('opens in the note pane')
          }
          prompts={state.prompts}
          review={(() => {
            const front = activeTab(panes[1])
            if (front?.kind === 'artifact') {
              const notes = artifactNotes[front.id]
              const n = notes?.ok ? notes.comments.filter((c) => c.status === 'open').length : 0
              return n ? { path: front.id, title: artifactCache[front.id]?.title ?? front.title, count: n, artifact: true } : null
            }
            if (!note || note.readOnly) return null
            const n = findComments(note.body).length
            return n ? { path: note.path, title: note.title, count: n } : null
          })()}
          onReview={(path) => {
            setPalette(null)
            if (isArtifactPath(path)) void goThroughArtifact(path)
            else void goThrough(path)
          }}
          frontArtifact={(() => {
            const front = activeTab(panes[1])
            return front?.kind === 'artifact'
              ? { path: front.id, title: artifactCache[front.id]?.title ?? front.title, kept: Boolean(artifactKept[front.id]) }
              : null
          })()}
          onRunPrompt={(id, send) => {
            setPalette(null)
            runPrompt(id, send)
          }}
          skills={skills.filter((s) => !state.skillsOff.includes(s.id))}
          onRunSkill={(id, send) => {
            setPalette(null)
            runSkill(id, send)
          }}
          defaultNewTab={palette.newTab}
          openOf={(kind, id) => openMarks.get(`${kind}:${id}`) ?? null}
          sections={plugins
            .filter((x) => x.enabled)
            .flatMap((x) => x.sections.map((sec) => ({ id: sectionTabId(x.id, sec.id), title: sec.title, plugin: x.name, key: sec.key })))}
          initialKind={palette.kind}
          contentHits={palContent}
          taskHits={palTasks}
          commentHits={palComments}
          onOpenComment={(hit) => {
            setPalette(null)
            // An artifact's comment: its page, at it — or, its page gone, its
            // comments attached to the artifact in front.
            if (hit.artifact) {
              const front = activeTab(panesRef.current[1])
              if (hit.artifact.orphan) {
                if (front?.kind !== 'artifact') return
                const to = front.id
                void window.lanes.artifactReattach(hit.path, to).then(async (r) => {
                  if (!r.ok) return
                  setArtifactNotes((prev) => ({ ...prev, [to]: r }))
                  // What the gone page kept may have come with them.
                  const kept = await window.lanes.artifactStateInfo(to)
                  setArtifactKept((prev) => ({ ...prev, [to]: kept }))
                })
                return
              }
              const id = hit.artifact.id
              void openIn(1, 'artifact', hit.path).then(() =>
                setArtifactReveal((was) => ({ path: hit.path, id, n: (was?.n ?? 0) + 1 }))
              )
              return
            }
            void openIn(1, 'note', hit.path, {})
            setCommentLand((was) => ({ path: hit.path, from: hit.from, text: hit.text, n: (was?.n ?? 0) + 1 }))
          }}
          threadHits={palThreads}
          onQueryChange={setPalQuery}
          onClose={() => setPalette(null)}
          newInto={noteInto}
          onCreateNote={(name) => {
            setPalette(null)
            // Nothing typed: a note with no name yet, exactly what ⌘N makes.
            // The name is the first thing asked for once it is open, in its
            // own title — not a question standing between you and the page.
            if (!name.trim()) {
              void makeUntitled()
              return Promise.resolve(null)
            }
            return createNote(name, noteInto)
          }}
          onCreateChat={(seed) => {
            setPalette(null)
            // The pane argument is advisory everywhere else and advisory here:
            // a thread belongs in the thread pane whichever one you were in.
            newTabIn(targetPane(), undefined, seed)
          }}
          onPick={(kind, id, newTab) => {
            setPalette(null)
            // The graph opens as ⌥3 opens it, centred on the note in front.
            if (kind === 'graph') openGraph()
            else if (kind === 'plugin') openSection(id)
            else void openIn(targetPane(), kind, id, { newTab })
          }}
        />
      ) : null}

      {/* ⌘, opens the panel. The full surface is one row further in — those are
          settings you set once, these are the ones you reach for. */}
      {settingsOpen ? (
        <SettingsPanel
          state={state}
          systemLang={systemLang}
          patch={patch}
          setFlag={(k) => patch({ flags: { ...state.flags, [k]: !state.flags[k] } })}
          onMore={() => {
            setSettingsOpen(false)
            setMoreSettings(true)
          }}
          onClose={() => setSettingsOpen(false)}
        />
      ) : null}

      {moreSettings ? (
        <Settings
          state={state}
          systemLang={systemLang}
          models={models}
          lanes={lanes}
          vault={vault}
          turnRunning={turnRunning}
          folders={laneFolders}
          // Counted as the rail counts a lane's band: one row per family, in
          // the lane it was moved to or the one its notes put it in.
          threadsIn={(id) => oneEach.filter((t) => laneOf(t.id)?.id === id).length}
          skills={skills}
          patch={patch}
          onSkillsChanged={() => void window.lanes.skills().then(setSkills)}
          onRunPrompt={(id) => {
            setMoreSettings(false)
            runPrompt(id, true)
          }}
          onOpenThread={(sessionId) => {
            setMoreSettings(false)
            void openIn(paneFor('chat'), 'chat', sessionId)
          }}
          onEdgeKeys={() => {
            setMoreSettings(false)
            setEdgeEditAsk((n) => n + 1)
          }}
          onClose={() => setMoreSettings(false)}
        />
      ) : null}

    </div>
    </VaultNamesContext.Provider>
    </FileMenuContext.Provider>
    </ArtifactOpenContext.Provider>
    </WikiMenuContext.Provider>
  )
}

/**
 * Rebuilds both strips from the state file. Tabs come back as identity with a
 * title and nothing else — `hydrated: false` — so the strip is fully labelled
 * on the first frame while only the two visible tabs cost a read.
 *
 * A chat whose transcript has gone is dropped rather than restored onto an id
 * nothing answers to; the same guard the last-visited thread has always had.
 */
function restoreTabs(
  state: AppState,
  threads: ThreadSummary[]
): [PaneState, PaneState] | null {
  const live = new Set(threads.map((t) => t.id))
  // Our own name wins here too, or a restored tab reverts to the transcript's
  // first-sixty-characters fallback until something else renames it.
  const over = state.titleOverrides ?? {}
  // Keyed through the family: a SavedTab persists whichever PATH was on screen,
  // and a thread's name is kept under its root — so a tab restored onto a path
  // came back wearing the CLI's own opening-line fallback instead of its name.
  const titles = new Map(threads.map((t) => [t.id, over[t.root] ?? over[t.id] ?? t.title]))
  const make = (st: SavedTab): TabState => ({
    ...emptyTab(),
    key: tabUid(),
    kind: st.kind,
    id: st.id,
    fresh: false,
    hydrated: false,
    // Restored from a transcript that has a title of its own, so there is
    // nothing here for the namer to improve.
    provisional: false,
    pinned: Boolean(st.pinned),
    // A note's real title needs the note list, which is still loading; the
    // filename stands in for the second or so until it lands.
    title:
      st.kind === 'chat'
        ? (titles.get(st.id) ?? t('New thread'))
        : st.kind === 'artifact'
          ? (st.id.split('/').pop() ?? st.id)
          : st.kind === 'graph'
            ? t('Graph')
            : st.kind === 'plugin'
              ? (st.id.split('/').pop() ?? st.id)
              : (st.id.split('/').pop() ?? st.id).replace(/\.md$/, ''),
    hist: { stack: [{ kind: st.kind, id: st.id, title: titles.get(st.id) ?? st.id }], i: 0 }
  })

  // Sorted by KIND, not by the pane the tab was saved under. Panes are
  // role-assigned now, so a v2 state file — where either strip could hold
  // either kind — has to be re-filed rather than restored verbatim, or the
  // first frame would already break the rule every open keeps.
  const saved = [...(state.tabs?.[0] ?? []), ...(state.tabs?.[1] ?? [])]
  const seen = new Set<string>()
  const kept = saved.filter((t) => {
    if (t.kind === 'chat' && !live.has(t.id)) return false
    const key = `${t.kind}:${t.id}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  if (!kept.length) return null

  // Which tab was in front in each of the saved strips. Kept so a restore lands
  // where you left it rather than always on the first tab.
  const wasActive = new Set<string>()
  for (const pane of [0, 1] as const) {
    const strip = state.tabs?.[pane] ?? []
    const at = strip[state.activeTab?.[pane] ?? 0]
    if (at) wasActive.add(`${at.kind}:${at.id}`)
  }

  const build = (pane: PaneIndex): PaneState => {
    // Pinned FIRST, then cap. Capping first would let six loose tabs crowd out
    // a pinned one — the exact tab the reader asked the app to keep.
    const mine = kept
      .filter((t) => paneFor(t.kind) === pane)
      .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)))
      .slice(0, MAX_TABS)
    const tabs = mine.map(make)
    const at = mine.findIndex((t) => wasActive.has(`${t.kind}:${t.id}`))
    return { tabs, active: at < 0 ? 0 : at }
  }

  const chats = build(0)
  // The chat pane is never empty at rest: with nothing to restore it opens on
  // a new chat, which is what ⌘T would have given you anyway.
  return [chats.tabs.length ? chats : emptyPane(), build(1)]
}

/** A page's tile colour on the edge, 0–7: the same page, the same colour, every time. */
function inkIndexOf(path: string): number {
  let h = 0
  for (let i = 0; i < path.length; i++) h = (h * 31 + path.charCodeAt(i)) >>> 0
  return h % 8
}

/** A note's letters on its tile: a daily note's day, else its title's first letter. */
function noteMonoOf(n: NoteEntry): string {
  const day = /(\d{4})-(\d{2})-(\d{2})/.exec(n.path.slice(n.path.lastIndexOf('/') + 1))
  if (day) return String(Number(day[3]))
  return (/[\p{L}\p{N}]/u.exec(n.title)?.[0] ?? '·').toUpperCase()
}

/**
 * Letters that tell tiles apart: where two titles gave the same letters
 * (Page one, Page two: PO, PT, but Page two, Page three: PT, PT), the later
 * ones take their last word's first two instead (Tw, Th), when that helps.
 */
function apartOf(monos: string[], titles: string[]): string[] {
  const seen = new Map<string, number>()
  for (const m of monos) seen.set(m, (seen.get(m) ?? 0) + 1)
  return monos.map((m, i) => {
    if ((seen.get(m) ?? 0) < 2) return m
    const words = titles[i].replace(/\.html?$/i, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean)
    const last = words[words.length - 1] ?? ''
    return last.length > 1 && words.length > 1 ? last[0].toUpperCase() + last[1].toLowerCase() : m
  })
}
