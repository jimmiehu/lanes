import { contextBridge, ipcRenderer } from 'electron'
import type { VaultGraph } from '../shared/graph'
import type { LinkStatus } from '../shared/link'
import type {
  AppState,
  ArtifactEntry,
  ArtifactInfo,
  Attachment,
  ForkExpect,
  ForkResult,
  LaneDef,
  LinkedNote,
  Located,
  ModelDef,
  Note,
  NoteEntry,
  NoteHit,
  NoteLinks,
  TaskHit,
  CommentHit,
  NoteRef,
  PermissionRequest,
  PromptRun,
  Quote,
  RanNotice,
  RelatedThread,
  SessionSnapshot,
  SkillDef,
  StartOptions,
  StreamEvent,
  ThreadHit,
  ThreadSummary
} from '../shared/types'
import type { UpdateCheck, UpdateLanded, UpdateState } from '../shared/update'
import type { Lang, LanguageId } from '../shared/i18n'
import type { AuthLook, FolderLook, SetupAnswers, SetupInfo, SetupPlan } from '../shared/setup'
import type { Acted, ActsAnswer, ArtifactComments, CommentOp, StateGot, StateSet } from '../shared/artifacts'
import type { Elsewhere, Phone } from '../shared/elsewhere'

/** The renderer's only route to anything with side effects. */
const api = {
  /**
   * The setup window's questions to main (src/main/setup.ts). Nothing is
   * written before `finish`: `plan` only says what would be.
   */
  setup: {
    info: (): Promise<SetupInfo | null> => ipcRenderer.invoke('lanes:setup:info'),
    auth: (): Promise<AuthLook> => ipcRenderer.invoke('lanes:setup:auth'),
    language: (id: LanguageId): Promise<boolean | null> => ipcRenderer.invoke('lanes:setup:language', id),
    pick: (): Promise<FolderLook | null> => ipcRenderer.invoke('lanes:setup:pick'),
    sample: (): Promise<boolean> => ipcRenderer.invoke('lanes:setup:sample'),
    plan: (answers: SetupAnswers): Promise<SetupPlan | null> => ipcRenderer.invoke('lanes:setup:plan', answers),
    finish: (answers: SetupAnswers): Promise<{ ok: boolean; wrote?: string[] }> =>
      ipcRenderer.invoke('lanes:setup:finish', answers),
    quit: (): Promise<boolean> => ipcRenderer.invoke('lanes:setup:quit')
  },
  /** What a first setup left for the main window to open on, once. */
  setupWelcome: (): Promise<{ open: string | null; interview: boolean } | null> =>
    ipcRenderer.invoke('lanes:setup:welcome'),
  /** Setup again on this folder, from Settings; it has asked about a running turn already. */
  setUpAgain: (): Promise<{ ok: boolean; reason?: string }> => ipcRenderer.invoke('lanes:setUpAgain'),
  bootstrap: (): Promise<{
    vault: string
    models: ModelDef[]
    lanes: LaneDef[]
    state: AppState
    /** The Mac's language, when Lanes speaks it — what the `system` setting comes to. */
    systemLang: Lang
  }> => ipcRenderer.invoke('lanes:bootstrap'),
  patchState: (patch: Partial<AppState>): Promise<AppState> =>
    ipcRenderer.invoke('lanes:patchState', patch),
  threads: (): Promise<ThreadSummary[]> => ipcRenderer.invoke('lanes:threads'),
  /** An update build/follow.sh has ready for this app, or null — and restarting into it, or not. */
  update: (): Promise<UpdateState | null> => ipcRenderer.invoke('lanes:update'),
  updateRestart: (): Promise<UpdateState | null> => ipcRenderer.invoke('lanes:updateRestart'),
  updateCancel: (): Promise<UpdateState | null> => ipcRenderer.invoke('lanes:updateCancel'),
  /** Settings' Check for updates: follow.sh fetches the branch's upstream, and builds it if newer. */
  updateCheck: (): Promise<UpdateCheck> => ipcRenderer.invoke('lanes:updateCheck'),
  /** What the last quit with an update did — it went in, or why not — said once, at the launch after. */
  updateLanded: (): Promise<UpdateLanded | null> => ipcRenderer.invoke('lanes:updateLanded'),
  thread: (id: string): Promise<SessionSnapshot | null> => ipcRenderer.invoke('lanes:thread', id),
  /**
   * Copies a transcript into a session of its own, cut at a message — `keep`
   * decides whether that message survives the cut. `expect` is what the caller
   * believed sat at that index, so a cut cannot land on a different turn than
   * the one that was clicked. Comes back with the split point, or with a reason
   * the caller can say out loud.
   */
  fork: (
    id: string,
    atMessage: number,
    keep: boolean,
    expect?: ForkExpect
  ): Promise<ForkResult> => ipcRenderer.invoke('lanes:fork', id, atMessage, keep, expect),
  /**
   * Sends one path of a thread to the Trash, promoting anything cut from it to
   * a thread of its own. Refuses a thread's root: that is the conversation
   * itself, not one of the ways it went.
   */
  pathTrash: (id: string): Promise<{ ok: boolean; state?: AppState }> =>
    ipcRenderer.invoke('lanes:pathTrash', id),
  send: (
    opts: StartOptions,
    text: string,
    quote?: Quote,
    images?: Attachment[]
    /**
     * The session the message went to — or null when it did not go, because
     * another process (the Claude app, for the phone) is running that thread.
     */
  ): Promise<string | null> => ipcRenderer.invoke('lanes:send', opts, text, quote, images),
  /**
   * The threads another process is running right now, the Claude app for a
   * phone session most often. `fresh` asks the CLI again instead of taking
   * the last answer.
   */
  elsewhere: (fresh?: boolean): Promise<Elsewhere[]> => ipcRenderer.invoke('lanes:elsewhere', fresh),
  /** How far a thread's transcript has got — changes whenever anything writes to it. */
  threadStamp: (id: string): Promise<string | null> => ipcRenderer.invoke('lanes:threadStamp', id),
  /**
   * Continue on phone: opens the thread's own process to the phone (`on`), or
   * lets the phone go. Answers with where it stands — `starting`, most often —
   * and the rest comes as `phone` events. Null when it is off, or when another
   * process holds the thread (and `onElsewhere` says so).
   */
  phone: (opts: StartOptions, on: boolean): Promise<Phone | null> => ipcRenderer.invoke('lanes:phone', opts, on),
  /** Every thread on the phone now. */
  phones: (): Promise<Phone[]> => ipcRenderer.invoke('lanes:phones'),
  configure: (opts: StartOptions): Promise<boolean> => ipcRenderer.invoke('lanes:configure', opts),
  interrupt: (sessionId: string): Promise<boolean> =>
    ipcRenderer.invoke('lanes:interrupt', sessionId),
  /** Drops a chat's process when its tab closes; the transcript is untouched. */
  close: (sessionId: string): Promise<boolean> => ipcRenderer.invoke('lanes:close', sessionId),
  /** Guarded: carries the reader's yes or no back to the refused tool call. */
  answer: (request: PermissionRequest, approved: boolean): Promise<boolean> =>
    ipcRenderer.invoke('lanes:answer', request, approved),
  note: (path: string): Promise<Note | null> => ipcRenderer.invoke('lanes:note', path),
  /**
   * `base` is the mtime the app last read or wrote the note at. Given, a file
   * that has changed since is not overwritten: the reply is `reason: 'conflict'`
   * with the file's new mtime, and nothing is written.
   */
  noteWrite: (
    path: string,
    body: string,
    base?: number
  ): Promise<{ ok: boolean; reason?: string; edited?: number; path?: string; merged?: string }> =>
    ipcRenderer.invoke('lanes:noteWrite', path, body, base),
  noteMtime: (path: string): Promise<number | null> =>
    ipcRenderer.invoke('lanes:noteMtime', path),
  /** The note changed under the app by main's own hand — a rename's rewrite — not somebody else's. */
  noteOwnChange: (path: string): Promise<boolean> => ipcRenderer.invoke('lanes:noteOwnChange', path),
  /** Reveal a note in the Finder. False when the path is not a note in the vault. */
  reveal: (path: string): Promise<boolean> => ipcRenderer.invoke('lanes:reveal', path),
  /**
   * Where a path written in a note or a thread is on this Mac: the vault, the
   * note's folder, then Spotlight. `note` is the note it was written in, or ''.
   * `link`: it is a link's address, so a space in it is part of a name.
   */
  locate: (text: string, note: string, link = false): Promise<Located> =>
    ipcRenderer.invoke('lanes:locate', text, note, link),
  /** Open or show a place `locate` found. False for any other path. */
  openFound: (path: string): Promise<boolean> => ipcRenderer.invoke('lanes:openFound', path),
  revealFound: (path: string): Promise<boolean> => ipcRenderer.invoke('lanes:revealFound', path),
  /** System Settings → Accessibility → Read & Speak, where better voices are downloaded. False off a Mac. */
  openSpokenContent: (): Promise<boolean> => ipcRenderer.invoke('lanes:openSpokenContent'),
  /**
   * The three that move a note on disk. Each returns where it ended up, and how
   * many other notes had their `[[wikilinks]]` rewritten to follow it. For a
   * rename, `free` takes the next free filename when the name's own is taken —
   * what naming an untitled note wants; a rename from the tab does not.
   */
  noteRename: (
    path: string,
    name: string,
    free?: boolean
  ): Promise<{ ok: boolean; path?: string; reason?: string; relinked?: number; relinkedPaths?: string[]; edited?: number }> =>
    ipcRenderer.invoke('lanes:noteRename', path, name, free),
  noteMove: (
    path: string,
    folder: string
  ): Promise<{ ok: boolean; path?: string; reason?: string; relinked?: number; relinkedPaths?: string[]; edited?: number }> =>
    ipcRenderer.invoke('lanes:noteMove', path, folder),
  /** To the system Trash, so it is recoverable in the Finder. */
  noteTrash: (path: string): Promise<{ ok: boolean; reason?: string }> =>
    ipcRenderer.invoke('lanes:noteTrash', path),
  resolveLink: (target: string): Promise<string | null> =>
    ipcRenderer.invoke('lanes:resolveLink', target),
  /** A picture or a sound a note embeds, found beside the note `from` too: its type and bytes as base64. */
  noteMedia: (target: string, from: string | null): Promise<{ type: string; base64: string } | null> =>
    ipcRenderer.invoke('lanes:noteMedia', target, from),
  /** Names a thread from its opening exchange. Null when it could not. */
  title: (ask: string, reply: string): Promise<string | null> =>
    ipcRenderer.invoke('lanes:title', ask, reply),
  /** Asks the CLI whether it knows a model id, before one is added. */
  modelCheck: (cliId: string): Promise<{ ok: boolean; reason?: string }> =>
    ipcRenderer.invoke('lanes:modelCheck', cliId),
  /**
   * A note, as a PDF, drawn the way READ draws it. Resolves once the file is
   * written — or with a reason, including the one that is not a failure: the
   * reader closed the save panel.
   */
  notePdf: (path: string): Promise<{ ok: boolean; path?: string; reason?: string }> =>
    ipcRenderer.invoke('lanes:notePdf', path),
  /**
   * The print window saying it has finished drawing. Not a request — main is
   * waiting on this before it prints, because `did-finish-load` fires long
   * before React has mounted. `reason` is set when the page could not draw the
   * note at all, so main aborts rather than printing an error page.
   */
  printReady: (reason: string | null): void => ipcRenderer.send('lanes:printReady', reason),
  /** Every note, for the browser's ALL and TREE views. */
  notesList: (): Promise<NoteEntry[]> => ipcRenderer.invoke('lanes:notesList'),
  /**
   * An artifact — an `.html` in the vault — as its tab opens on it: its title
   * and when it was written. Null for any path that is not one.
   */
  artifactInfo: (path: string): Promise<ArtifactInfo | null> => ipcRenderer.invoke('lanes:artifactInfo', path),
  /** The newest mtime of an artifact's page and of every file main served for it: the reload's one number. */
  artifactMtime: (path: string): Promise<number | null> => ipcRenderer.invoke('lanes:artifactMtime', path),
  /** Every artifact in the vault, for ⌘K. */
  artifactsList: (): Promise<ArtifactEntry[]> => ipcRenderer.invoke('lanes:artifactsList'),
  /** An artifact's page, opened as text in the Mac's text editor — read, never run. */
  artifactSource: (path: string): Promise<boolean> => ipcRenderer.invoke('lanes:artifactSource', path),
  /**
   * Whether the window's frame shows that artifact's own page, and not another
   * a link in it led to — asked before anything the page handed over is taken.
   */
  artifactShown: (path: string): Promise<boolean> => ipcRenderer.invoke('lanes:artifactShown', path),
  /**
   * One act of the page the frame shows, as the agent made it a string of
   * JSON: written down in the artifact's action log by main, or refused.
   */
  artifactAct: (path: string, intent: string): Promise<Acted> => ipcRenderer.invoke('lanes:artifactAct', path, intent),
  /**
   * How the acts of the page the frame shows stand: nothing new since
   * `stamp`, or each with what its reader says. Null for any other page.
   */
  artifactActs: (path: string, stamp: string): Promise<ActsAnswer | null> => ipcRenderer.invoke('lanes:artifactActs', path, stamp),
  /** An artifact's action log, opened as text in the Mac's text editor. */
  artifactActsSource: (path: string): Promise<boolean> => ipcRenderer.invoke('lanes:artifactActsSource', path),
  /** What the page the frame shows keeps — none, or that its file does not read. */
  artifactState: (path: string): Promise<StateGot> => ipcRenderer.invoke('lanes:artifactState', path),
  /** Keep this, a string of JSON the agent made, for the page the frame shows. */
  artifactStateSet: (path: string, value: string): Promise<StateSet> => ipcRenderer.invoke('lanes:artifactStateSet', path, value),
  /** How much an artifact's page keeps, for its details. */
  artifactStateInfo: (path: string): Promise<{ bytes: number } | 'unreadable' | null> => ipcRenderer.invoke('lanes:artifactStateInfo', path),
  /** What an artifact's page keeps, forgotten: a person's reset. */
  artifactStateReset: (path: string): Promise<boolean> => ipcRenderer.invoke('lanes:artifactStateReset', path),
  /**
   * The part of the window a starred page is drawn in, kept by main as that
   * page's snapshot for the Pages bar — or null, nothing taken (see
   * src/main/pageShots.ts). `rect` is in the window's own pixels.
   */
  pageShot: (path: string, rect: { x: number; y: number; w: number; h: number }): Promise<{ url: string; at: number } | null> =>
    ipcRenderer.invoke('lanes:pageShot', path, rect),
  /** The snapshots kept of these pages, by path: those that have one. */
  pageShots: (paths: string[]): Promise<Record<string, { url: string; at: number }>> => ipcRenderer.invoke('lanes:pageShots', paths),
  /** An artifact's comments, as main keeps them — or that their file could not be read. Null for no artifact. */
  artifactComments: (path: string): Promise<ArtifactComments | null> => ipcRenderer.invoke('lanes:artifactComments', path),
  /** The comments left at a path no artifact has now, attached to the artifact at `to`. */
  artifactReattach: (from: string, to: string): Promise<ArtifactComments> => ipcRenderer.invoke('lanes:artifactReattach', from, to),
  /** One change to them — add, edit, send, resolve — and what they are after it. */
  artifactComment: (path: string, op: CommentOp): Promise<ArtifactComments> => ipcRenderer.invoke('lanes:artifactComment', path, op),
  /**
   * A note written before this returns — only for the window closing, when an
   * async write would be torn down with the renderer that sent it. Given a
   * `base` mtime, a file that has moved on since is kept, and the body goes to
   * a `(conflicted copy)` beside it; `path` says where it went.
   */
  noteWriteSync: (
    path: string,
    body: string,
    base?: number,
    pending?: boolean
  ): { ok: boolean; reason?: string; path?: string } => ipcRenderer.sendSync('lanes:noteWriteSync', path, body, base, pending),
  /** Creates a note and returns its path. Refuses to write over an existing one. */
  noteCreate: (
    name: string,
    into: string
  ): Promise<{ ok: boolean; path?: string; reason?: string }> =>
    ipcRenderer.invoke('lanes:noteCreate', name, into),
  /**
   * A note with no name yet, in `into` ('' or '.' for the vault root):
   * `untitled.md`, or the first free `untitled-N.md`. Named later by a rename,
   * once the reader has typed a title.
   */
  noteCreateUntitled: (into: string): Promise<{ ok: boolean; path?: string; reason?: string }> =>
    ipcRenderer.invoke('lanes:noteCreateUntitled', into),
  /** Notes whose *text* contains the query, with the line each matched on. */
  searchContent: (query: string): Promise<NoteHit[]> =>
    ipcRenderer.invoke('lanes:searchContent', query),
  /**
   * Whether the `claude` CLI is signed in — or `'missing'` when there is no CLI
   * to ask. Null when the answer is unreadable.
   */
  authStatus: (): Promise<{ loggedIn: boolean; method: string } | 'missing' | null> =>
    ipcRenderer.invoke('lanes:authStatus'),
  /**
   * Another folder to work in: main asks for it with the system's folder
   * picker, writes it to state and relaunches. Resolves only when nothing was
   * chosen (`reason: 'cancelled'`) or it could not be used.
   */
  chooseVault: (): Promise<{ ok: boolean; reason?: string }> => ipcRenderer.invoke('lanes:chooseVault'),
  /** Threads whose TEXT holds the query — what was said, not what it is called. */
  searchThreads: (query: string): Promise<ThreadHit[]> =>
    ipcRenderer.invoke('lanes:searchThreads', query),
  /** Notes whose title or path matches — what the search box reaches beyond threads. */
  searchNotes: (query: string): Promise<NoteRef[]> =>
    ipcRenderer.invoke('lanes:searchNotes', query),
  /** The notes this thread is about, best first — the touched-notes index. */
  linked: (threadId: string): Promise<LinkedNote[]> =>
    ipcRenderer.invoke('lanes:linked', threadId),
  /** Threads next to this one, each with a line saying what they share. */
  related: (threadId: string): Promise<RelatedThread[]> =>
    ipcRenderer.invoke('lanes:related', threadId),
  /**
   * The same edge as `linked`, read from the note's end: its chats, newest
   * first. Any vault path will do — an artifact's too — and `wrote` keeps, of
   * those that touched it, the ones that wrote or edited it.
   */
  chatsOfNote: (path: string, wrote?: boolean): Promise<ThreadSummary[]> =>
    ipcRenderer.invoke('lanes:chatsOfNote', path, wrote),
  /** Where a note points, and what points back at it. */
  /** Open tasks across the vault, matched by their own words. */
  searchTasks: (q: string): Promise<TaskHit[]> => ipcRenderer.invoke('lanes:searchTasks', q),
  /** Open review comments matching a query — all of them, the newest notes first, with none. */
  searchComments: (q: string): Promise<CommentHit[]> => ipcRenderer.invoke('lanes:searchComments', q),
  /** Unchecked tasks across every note — the empty note pane's counted chip. */
  openTasks: (): Promise<number> => ipcRenderer.invoke('lanes:openTasks'),
  noteLinks: (path: string): Promise<NoteLinks> => ipcRenderer.invoke('lanes:noteLinks', path),
  /** The vault as a graph: every note, the links between them, and each thread's notes. */
  graph: (): Promise<VaultGraph> => ipcRenderer.invoke('lanes:graph'),
  /** The vault's own `.claude/skills/` folders, read fresh. */
  skills: (): Promise<SkillDef[]> => ipcRenderer.invoke('lanes:skills'),
  writeSkill: (
    id: string,
    name: string,
    description: string
  ): Promise<{ ok: boolean; reason?: string }> =>
    ipcRenderer.invoke('lanes:writeSkill', id, name, description),
  deleteSkill: (id: string): Promise<{ ok: boolean; reason?: string }> =>
    ipcRenderer.invoke('lanes:deleteSkill', id),
  onEvent: (fn: (e: StreamEvent) => void): (() => void) => {
    const handler = (_e: unknown, payload: StreamEvent): void => fn(payload)
    ipcRenderer.on('lanes:event', handler)
    return () => ipcRenderer.off('lanes:event', handler)
  },
  /** Settings → iPhone: where the phone link stands (src/main/link.ts). */
  linkStatus: (): Promise<LinkStatus> => ipcRenderer.invoke('lanes:linkStatus'),
  linkSwitch: (on: boolean): Promise<LinkStatus> => ipcRenderer.invoke('lanes:linkSwitch', on),
  linkPairAgain: (): Promise<LinkStatus> => ipcRenderer.invoke('lanes:linkPairAgain'),
  linkForget: (): Promise<LinkStatus> => ipcRenderer.invoke('lanes:linkForget'),
  onLink: (fn: (s: LinkStatus) => void): (() => void) => {
    const handler = (_e: unknown, payload: LinkStatus): void => fn(payload)
    ipcRenderer.on('lanes:link', handler)
    return () => ipcRenderer.off('lanes:link', handler)
  },
  /** A thread the phone started, filed into a lane: the window's state takes it too. */
  onFiled: (fn: (n: { sessionId: string; lane: string }) => void): (() => void) => {
    const handler = (_e: unknown, payload: { sessionId: string; lane: string }): void => fn(payload)
    ipcRenderer.on('lanes:filed', handler)
    return () => ipcRenderer.off('lanes:filed', handler)
  },
  /** The stars, changed from the phone: the window's state takes them too. */
  onMarks: (fn: (marks: string[]) => void): (() => void) => {
    const handler = (_e: unknown, payload: string[]): void => fn(payload)
    ipcRenderer.on('lanes:marks', handler)
    return () => ipcRenderer.off('lanes:marks', handler)
  },
  /** A scheduled prompt has started a run — make its tab before its first event lands. */
  onRan: (fn: (n: RanNotice) => void): (() => void) => {
    const handler = (_e: unknown, payload: RanNotice): void => fn(payload)
    ipcRenderer.on('lanes:ran', handler)
    return () => ipcRenderer.off('lanes:ran', handler)
  },
  /** A scheduled run's record moved: it finished, stopped on a refusal, hit a limit. */
  onRuns: (fn: (u: { promptId: string; run: PromptRun }) => void): (() => void) => {
    const handler = (_e: unknown, payload: { promptId: string; run: PromptRun }): void => fn(payload)
    ipcRenderer.on('lanes:runs', handler)
    return () => ipcRenderer.off('lanes:runs', handler)
  },
  /** The run's tab is made; main notes it so the next window does not make another. */
  runShown: (promptId: string): Promise<PromptRun | null> => ipcRenderer.invoke('lanes:runShown', promptId),
  /** ⌘W, which is a menu accelerator and so never reaches the page itself. */
  onCloseTab: (fn: () => void): (() => void) => {
    const handler = (): void => fn()
    ipcRenderer.on('lanes:closeTab', handler)
    return () => ipcRenderer.off('lanes:closeTab', handler)
  },
  /**
   * Read aloud in an ElevenLabs voice (src/main/voice.ts): the key — kept,
   * forgotten, or only whether one is kept, never the key itself back — the
   * voices on the account, a line's audio, and the cache of lines heard.
   */
  voiceKey: (key: string | null): Promise<{ kept: boolean; tail: string; safe: boolean }> =>
    ipcRenderer.invoke('lanes:voiceKey', key),
  voiceKeyState: (): Promise<{ kept: boolean; tail: string; safe: boolean }> => ipcRenderer.invoke('lanes:voiceKeyState'),
  voiceList: (): Promise<
    | { voices: { id: string; name: string; langs: string[]; category: string; about: string }[] }
    | { trouble: string; detail?: string }
  > => ipcRenderer.invoke('lanes:voiceList'),
  voiceSay: (req: {
    text: string
    lang: 'en' | 'de'
    voiceId: string
    model: string
    before?: string
    after?: string
  }): Promise<{ audio: Uint8Array } | { trouble: string; detail?: string }> => ipcRenderer.invoke('lanes:voiceSay', req),
  voiceForget: (): Promise<void> => ipcRenderer.invoke('lanes:voiceForget'),
  /** ⌥⌘R and ⌥⌘., Edit → Speech: read aloud, pause, go on — or stop. */
  onReadAloud: (fn: (what: 'toggle' | 'stop') => void): (() => void) => {
    const handler = (_e: unknown, what: unknown): void => fn(what === 'stop' ? 'stop' : 'toggle')
    ipcRenderer.on('lanes:readAloud', handler)
    return () => ipcRenderer.off('lanes:readAloud', handler)
  },
  /** ⌘R, a menu accelerator too: the artifact in front loaded again, or the window. */
  onReloadPage: (fn: () => void): (() => void) => {
    const handler = (): void => fn()
    ipcRenderer.on('lanes:reloadPage', handler)
    return () => ipcRenderer.off('lanes:reloadPage', handler)
  },
  /**
   * A `file:` link into the vault that reached main rather than one of the
   * page's own link handlers: the note it names, vault-relative, to be opened
   * the way a link inside the app opens one. See main's open.ts.
   */
  onOpenNote: (fn: (path: string) => void): (() => void) => {
    const handler = (_e: unknown, path: string): void => fn(path)
    ipcRenderer.on('lanes:openNote', handler)
    return () => ipcRenderer.off('lanes:openNote', handler)
  },
  /** A page's link to a note, clicked: the note shown over the page first (NotePeek), not yet opened. */
  onPeekNote: (fn: (path: string) => void): (() => void) => {
    const handler = (_e: unknown, payload: string): void => fn(payload)
    ipcRenderer.on('lanes:peekNote', handler)
    return () => ipcRenderer.off('lanes:peekNote', handler)
  },
  /**
   * A `file:` link to an `.html` in the vault that reached main's door out:
   * the artifact it names, vault-relative, to be opened on the right.
   */
  onOpenArtifact: (fn: (path: string) => void): (() => void) => {
    const handler = (_e: unknown, path: string): void => fn(path)
    ipcRenderer.on('lanes:openArtifact', handler)
    return () => ipcRenderer.off('lanes:openArtifact', handler)
  },
  /** Pushed with the sweep when the vault's artifacts moved. */
  onArtifacts: (fn: (list: ArtifactEntry[]) => void): (() => void) => {
    const handler = (_e: unknown, payload: ArtifactEntry[]): void => fn(payload)
    ipcRenderer.on('lanes:artifacts', handler)
    return () => ipcRenderer.off('lanes:artifacts', handler)
  },
  /** Pushed when a note is created, edited or removed in the vault. */
  onNotes:(fn: (notes: NoteEntry[]) => void): (() => void) => {
    const handler = (_e: unknown, payload: NoteEntry[]): void => fn(payload)
    ipcRenderer.on('lanes:notes', handler)
    return () => ipcRenderer.off('lanes:notes', handler)
  },
  /** Pushed when the index notices a transcript changed on disk. */
  /** Pushed when the lanes in state change — whoever patched them. */
  onLanes: (fn: (lanes: LaneDef[]) => void): (() => void) => {
    const handler = (_e: unknown, payload: LaneDef[]): void => fn(payload)
    ipcRenderer.on('lanes:lanes', handler)
    return () => ipcRenderer.off('lanes:lanes', handler)
  },
  /** Pushed when the threads another process is running change: one came up there, or went. */
  onElsewhere: (fn: (list: Elsewhere[]) => void): (() => void) => {
    const handler = (_e: unknown, payload: Elsewhere[]): void => fn(payload)
    ipcRenderer.on('lanes:elsewhere', handler)
    return () => ipcRenderer.off('lanes:elsewhere', handler)
  },
  onThreads: (fn: (threads: ThreadSummary[]) => void): (() => void) => {
    const handler = (_e: unknown, payload: ThreadSummary[]): void => fn(payload)
    ipcRenderer.on('lanes:threads', handler)
    return () => ipcRenderer.off('lanes:threads', handler)
  },
  /**
   * Pushed on every sweep, whether or not anything moved. This is what the
   * status bar's "synced" figure means — when we last looked, not when
   * something last changed.
   */
  /** Pushed when what is ready changes: a new build, one installed, a restart waiting or going. */
  onUpdate: (fn: (update: UpdateState | null) => void): (() => void) => {
    const handler = (_e: unknown, payload: UpdateState | null): void => fn(payload)
    ipcRenderer.on('lanes:update', handler)
    return () => ipcRenderer.off('lanes:update', handler)
  },
  onSwept: (fn: (at: number) => void): (() => void) => {
    const handler = (_e: unknown, at: number): void => fn(at)
    ipcRenderer.on('lanes:swept', handler)
    return () => ipcRenderer.off('lanes:swept', handler)
  }
}

contextBridge.exposeInMainWorld('lanes', api)

export type LanesApi = typeof api
