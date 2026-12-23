import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type {
  ArtifactEntry,
  CommentHit,
  LaneDef,
  NoteEntry,
  NoteHit,
  SavedPrompt,
  SkillDef,
  TaskHit,
  ThreadHit,
  ThreadSummary
} from '@shared/types'
import { fold, parseQuery, rank, PHRASE } from '@shared/find'
import { firstLine } from '@shared/prompts'
import { describe } from '@shared/schedule'
import { age } from '../lib/format'
import { laneLabel } from '@shared/lanes'
import { k, t, tn } from '@shared/i18n'
import { CommentGlyph } from './Comments'
import GraphGlyph from './GraphGlyph'
import { usePaper } from '../lib/skin'
import { PIcon, TTIcon } from './PaperIcon'

/**
 * What a tab holding this thing is doing — the same three facts its glyph in
 * the strip draws. Null for something no tab holds.
 */
export interface OpenMark {
  answering: boolean
  unseen: boolean
}

export type PalKind = 'all' | 'chats' | 'notes' | 'artifacts' | 'tasks' | 'comments' | 'waiting' | 'prompts'
export type PalSort = 'recent' | 'az' | 'folder'

export interface PalRow {
  /**
   * `new` and `newChat` are not things to open — they are the offers to MAKE
   * one, which is the other half of what a launcher is for. `task` is an open
   * `- [ ]` line inside a note, which opens the note that holds it. `prompt`
   * is a saved prompt and `skill` one of the vault's skills, and ↵ RUNS either.
   * `review` is the pass over the comments of the note in front, run the same way.
   * `comment` is an open comment in a note, which opens the note at it.
   * `artifact` is an `.html` page in the vault, which opens on the right.
   * `graph` is the graph of the vault's notes, which opens on the right too.
   */
  kind: 'chat' | 'note' | 'artifact' | 'graph' | 'plugin' | 'new' | 'newChat' | 'task' | 'prompt' | 'skill' | 'review' | 'comment'
  id: string
  title: string
  sub: string
  /** What FOLDER sorts on: a note's folder, or the folder of the lane a chat is in. */
  group: string | null
  /** Sort key for RECENT — touched for a chat, mtime for a note. */
  at: number
  /**
   * When it last changed, where that is KNOWN — what the row prints. Not `at`:
   * `at` is only a sort key, and for a note newer than the list it is a
   * stand-in (`now`) that would print as `1s` about a note nobody has dated.
   */
  changed?: number
  /** A scheduled prompt's schedule, `WEEKDAYS 06:00` — when it next runs by itself. */
  when?: string
  /** A thread whose last word was yours — what WAITING keeps. */
  waiting?: boolean
  /** Matched on its text rather than its name; `sub` is the matching line. */
  byText?: boolean
  /**
   * How well the NAME answered: the phrase itself, or its words scattered
   * through. Sorted on before anything else, so typing a title in order still
   * puts that title first.
   */
  hit?: number
  /** A page starred: where it stands among them (0 the first, ⌥⌘1), and so where it sits in PAGES. */
  star?: number
}

interface Props {
  /**
   * The filter the palette opens on. The empty pane's counted chip says
   * "3 waiting on you" — the palette then has to open showing those three, not
   * everything.
   */
  initialKind?: PalKind
  threads: ThreadSummary[]
  notes: NoteEntry[]
  /** The vault's artifacts — its `.html` pages — by the titles they give themselves. */
  artifacts: ArtifactEntry[]
  /** The pages starred, in the order starred: first in ARTIFACTS with nothing typed, and marked ★. */
  starredPages?: string[]
  laneOf: (id: string) => LaneDef | null
  /** Whether there are lanes at all. With none, a thread's row names none — not even UNATTACHED. */
  hasLanes: boolean
  /** "opens in pane B" — the footer always says where ↵ lands. */
  /**
   * Where ↵ will land the CURRENT selection. It depends on the row's kind, not
   * on which pane has focus: panes are role-assigned, so a thread and a note
   * picked from the same list go to different places.
   */
  targetFor: (kind: PalRow['kind']) => string
  /** Opened from a tab strip's `+`, where a new tab is the point. */
  defaultNewTab: boolean
  /**
   * Whether a tab holds this already, and what it is doing. A thread is asked
   * by the id the palette lists it under — its family's root — so a path of it
   * open in a tab answers for the row.
   */
  openOf: (kind: 'chat' | 'note' | 'artifact' | 'graph' | 'plugin', id: string) => OpenMark | null
  /** Notes matching on their text, fetched by App as the query settles. */
  contentHits: NoteHit[]
  /** Open tasks matching the query, from the same index pass. */
  taskHits: TaskHit[]
  /** Open comments: matching the query, or every one with nothing typed. */
  commentHits: CommentHit[]
  /** A comment, opened: its note, at it. */
  onOpenComment: (hit: CommentHit) => void
  /** Threads matching on what was SAID in them, fetched alongside the rest. */
  threadHits: ThreadHit[]
  onQueryChange: (q: string) => void
  onClose: () => void
  /** A task opens as the note that holds it — that is where its line lives. */
  onPick: (kind: 'chat' | 'note' | 'artifact' | 'graph' | 'plugin', id: string, newTab: boolean) => void
  /** The plugins' sections, found by name: each opens on the right, as its key does. */
  sections?: { id: string; title: string; plugin: string; key: string | null }[]
  /** The prompts kept in Settings — found by their names after a `/`. */
  prompts: SavedPrompt[]
  /** Runs one: sent at once, or — `send` false — left in a new thread's composer. */
  onRunPrompt: (id: string, send: boolean) => void
  /** The vault's skills that are switched on — each one `/id`, with no setup. */
  skills: SkillDef[]
  onRunSkill: (id: string, send: boolean) => void
  /** The note in front, while it has comments open: its pass is offered here. */
  review: { path: string; title: string; count: number; artifact?: boolean } | null
  /**
   * The artifact in front, if one is: where a comment whose page is gone can be
   * attached — and whether its page keeps anything of its own, which a gone
   * page's state does not displace.
   */
  frontArtifact: { path: string; title: string; kept: boolean } | null
  onReview: (path: string) => void
  /**
   * Makes a note from what was typed and opens it. Resolves with a reason when
   * it refused — a name already taken, the inbox — and null when it made one.
   */
  onCreateNote: (name: string) => Promise<string | null>
  /**
   * Starts a thread with what was typed already in the composer, unsent. A
   * thread has no name until its first message earns one, so this is the only
   * thing "a new thread called X" can mean.
   */
  onCreateChat: (seed: string) => void
  /** Where a name with no folder of its own lands, so the row can say. */
  newInto: string
}

const LIMIT = 40
/** A comment's row: a note's by where it is in the note, an artifact's by its id. */
const commentRow = (c: CommentHit): string => (c.artifact ? `${c.path}#${c.artifact.id}` : `${c.path}#${c.from}`)
/**
 * A note's file, said where its folder used to be: `garden/compost-bays.md`.
 * The title is often prose the note gave itself, and the name on disk is what
 * the CLI, Finder and every other app call it — so the row carries both.
 */
const fileOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1)
/**
 * Held back for text matches when there are any, so names cannot crowd them
 * out. Three sources share it now — a note's text, a thread's, and open tasks —
 * so it is wider than the eight it was when only the vault had one.
 */
const TEXT_SLOTS = 12

/**
 * Folded haystacks, remembered.
 *
 * Folding is `normalize('NFD')` plus a unicode regex, and this runs over every
 * note and every thread on every keystroke — thousands, in a vault in use. A
 * given string always folds to the same thing, so the answer is worth keeping;
 * dropped whole rather than evicted one at a time, since the cost of being
 * wrong about which entries to keep is a rebuild nobody notices.
 */
const FOLD_MAX = 20_000
let foldCache = new Map<string, string>()
function foldOnce(raw: string): string {
  const had = foldCache.get(raw)
  if (had !== undefined) return had
  const made = fold(raw)
  if (foldCache.size >= FOLD_MAX) foldCache = new Map()
  foldCache.set(raw, made)
  return made
}

/** Paper says the kinds and sorts in sentence case, not tracked capitals. */
const PAPER_WORD: Record<string, string> = {
  ALL: k('All'),
  THREADS: k('Threads'),
  NOTES: k('Notes'),
  ARTIFACTS: k('Pages'),
  TASKS: k('Tasks'),
  COMMENTS: k('Comments'),
  WAITING: k('Waiting'),
  PROMPTS: k('Prompts'),
  RECENT: k('Recent'),
  FOLDER: k('Folder')
}

export default function Palette(p: Props): React.JSX.Element {
  const paper = usePaper()
  const [q, setQ] = useState('')
  const [kind, setKind] = useState<PalKind>(p.initialKind ?? 'all')
  const [sort, setSort] = useState<PalSort>('recent')
  const [sel, setSel] = useState(0)
  /** Why the last create was refused — a name already taken, or the inbox. */
  const [createErr, setCreateErr] = useState<string | null>(null)
  const listRef = useRef<HTMLDivElement>(null)

  /*
   * A LEADING `/` ASKS FOR PROMPTS, and only for prompts — Claude Code's own
   * convention for a command. What follows the slash is the name. The PROMPTS
   * filter is the same list for browsing, with nothing typed.
   */
  const slash = q.trimStart().startsWith('/')
  const promptsOnly = slash || kind === 'prompts'

  const rows = useMemo(() => {
    const asked = slash ? q.trimStart().slice(1) : q
    const query = asked.trim().toLowerCase()
    const qq = parseQuery(asked)

    /** Saved prompts matching on their NAME — never on their words, which would match everything. */
    const promptRows = (): PalRow[] => {
      const found: PalRow[] = []
      for (const pr of p.prompts) {
        const row: PalRow = {
          kind: 'prompt',
          id: pr.id,
          title: pr.name,
          sub: firstLine(pr.text),
          group: null,
          at: 0,
          ...(pr.schedule?.on ? { when: describe(pr.schedule) } : {})
        }
        if (query) {
          const got = rank(qq, foldOnce(pr.name))
          if (!got) continue
          row.hit = got
        }
        found.push(row)
      }
      return found.sort(
        (a, b) => (b.hit ?? PHRASE) - (a.hit ?? PHRASE) || a.title.localeCompare(b.title)
      )
    }
    /**
     * The vault's skills, each a row with no setup: `/morning`, its description
     * under it. Matched on the id and the name the skill gives itself. After the
     * kept prompts, which somebody chose to keep.
     */
    const skillRows = (): PalRow[] => {
      const found: PalRow[] = []
      for (const sk of p.skills) {
        const row: PalRow = {
          kind: 'skill',
          id: sk.id,
          title: `/${sk.id}`,
          sub: sk.description,
          group: null,
          at: 0
        }
        if (query) {
          const got = rank(qq, foldOnce(`${sk.id} ${sk.name}`))
          if (!got) continue
          row.hit = got
        }
        found.push(row)
      }
      return found.sort(
        (a, b) => (b.hit ?? PHRASE) - (a.hit ?? PHRASE) || a.title.localeCompare(b.title)
      )
    }
    if (promptsOnly) return promptRows().concat(skillRows()).slice(0, LIMIT)

    let out: PalRow[] = []
    if (kind === 'all' || kind === 'chats' || kind === 'waiting') {
      out = out.concat(
        p.threads.map((th) => {
          const lane = p.laneOf(th.id)
          return {
            kind: 'chat' as const,
            id: th.id,
            title: th.title,
            sub: p.hasLanes ? `${lane ? laneLabel(lane) : t('UNATTACHED')} · ${th.state}` : th.state,
            group: lane ? lane.folder : null,
            at: th.touched,
            changed: th.touched,
            waiting: th.waiting
          }
        })
      )
    }
    if (kind === 'all' || kind === 'notes') {
      out = out.concat(
        p.notes.map((n) => ({
          kind: 'note' as const,
          id: n.path,
          title: n.title,
          sub: n.path,
          group: n.folder === '.' ? '' : n.folder,
          at: n.edited,
          changed: n.edited,
          // Matched on the full path, so a filename finds its note even when the
          // title is prose: `spring-beds-plan` and "Spring beds plan" both work.
          hay: `${n.title} ${n.path}`
        }))
      )
      /*
       * A NOTE NEWER THAN THE LIST is still found by its name. The list is
       * refreshed when the app makes a note and when the sweep sees the vault
       * move — every thirty seconds — so a note Claude has just written is on
       * disk and in main's index, and not in here. The text search already
       * finds it, with its title; without this it could only ever rank as a
       * text hit, under every note whose name happens to share a word with
       * what you typed, and typing a note's exact title would not bring it up.
       * Newer than the list, so newer than anything in it.
       */
      if (query) {
        const listed = new Set(p.notes.map((n) => n.path))
        const now = Date.now()
        for (const h of p.contentHits) {
          if (listed.has(h.path)) continue
          const row: PalRow & { hay: string } = {
            kind: 'note',
            id: h.path,
            title: h.title,
            sub: h.path,
            group: h.folder === '.' ? '' : h.folder,
            at: now,
            hay: `${h.title} ${h.path}`
          }
          out.push(row)
        }
      }
    }
    // ARTIFACTS: the vault's pages, by the title each gives itself and its path.
    if (kind === 'all' || kind === 'artifacts') {
      out = out.concat(
        p.artifacts.map((a) => {
          const star = p.starredPages?.indexOf(a.path) ?? -1
          return {
            kind: 'artifact' as const,
            id: a.path,
            title: a.title,
            sub: a.path,
            group: a.folder === '.' ? '' : a.folder,
            at: a.edited,
            changed: a.edited,
            hay: `${a.title} ${a.path}`,
            ...(star >= 0 ? { star } : {})
          }
        })
      )
    }
    // THE GRAPH: one row, found by asking for it — `graph`, `map`, `links` —
    // and never in the list with nothing typed, where it would be one more
    // row between you and what you came for. ⌥3 and the top bar's chip are
    // the ways in that need no asking.
    if (kind === 'all' && query) {
      out.push({
        kind: 'graph',
        id: 'vault',
        title: t('Graph'),
        sub: t('every note, and the links between them · ⌥3'),
        group: null,
        at: 0,
        // English always, and the language's own words besides.
        hay: `graph map links network web of notes vault ${t('graph map links network web of notes vault')}`
      } as PalRow)
      // A plugin's sections, found the same way: by their names and their plugin's.
      for (const sec of p.sections ?? []) {
        out.push({
          kind: 'plugin',
          id: sec.id,
          title: sec.title,
          sub: sec.key ? `${sec.plugin} · ${sec.key}` : sec.plugin,
          group: null,
          at: 0,
          hay: `${sec.title} ${sec.plugin} plugin section`
        } as PalRow)
      }
    }
    /*
     * Names, on the one rule the whole app now uses: the phrase if it is there,
     * otherwise every word of it somewhere, in any order. `river notes` was
     * one `includes` of the whole string away from finding nothing at all —
     * including the note actually called "River walks — notes for the essay".
     * Folded too, so `cafe` finds Café in a TITLE and not only in a body, which
     * is where it already worked.
     */
    if (query) {
      const scored: PalRow[] = []
      for (const r of out) {
        const raw = (r as { hay?: string }).hay ?? `${r.title} ${r.sub}`
        const got = rank(qq, foldOnce(raw))
        if (got) scored.push({ ...r, hit: got })
      }
      out = scored
    }
    // WAITING is a filter on state, not a kind of thing: the threads whose last
    // word was yours. Derived, never authored — who spoke last is the only
    // thing an app can honestly know.
    if (kind === 'waiting') out = out.filter((r) => r.kind === 'chat' && !!r.waiting)
    /*
     * COMMENTS: every open one in the vault, a row each — what it says, and
     * under it its note and what it is about. With nothing typed, all of them,
     * the notes touched last first; typed, the ones whose words, anchor or note
     * match. In ALL, only once something is typed, as text found.
     */
    if (kind === 'comments' || (kind === 'all' && query)) {
      for (const c of p.commentHits) {
        out.push({
          kind: 'comment',
          id: commentRow(c),
          title: c.text || t('(no words)'),
          // A comment whose artifact is gone says so, and where it can go —
          // with what its page kept, unless the one in front keeps its own.
          sub: c.artifact?.orphan
            ? `${t('{path} is gone', { path: c.path })} · ${
                p.frontArtifact
                  ? c.artifact.kept && p.frontArtifact.kept
                    ? t('↵ attaches it to “{title}”, whose page keeps its own state', { title: p.frontArtifact.title })
                    : c.artifact.kept
                      ? t('↵ attaches it and what its page kept to “{title}”', { title: p.frontArtifact.title })
                      : t('↵ attaches it to “{title}”', { title: p.frontArtifact.title })
                  : t('open the artifact it belongs to, then ↵')
              }`
            : `${c.title} · ${c.anchor ? t('on “{anchor}”', { anchor: c.anchor }) : t('at a point')}`,
          group: c.folder,
          at: c.edited,
          changed: c.edited,
          // A text match among the others in ALL; the list itself under COMMENTS.
          ...(kind === 'all' ? { byText: true } : {})
        })
      }
    }
    // TASKS indexes the lines inside notes, not the notes themselves.
    if (kind === 'all' || kind === 'tasks') {
      for (const hit of p.taskHits) {
        out.push({
          kind: 'task',
          id: hit.path,
          title: hit.text,
          sub: hit.title,
          group: hit.folder,
          at: 0,
          byText: true
        })
      }
    }
    /*
     * A THREAD FOUND BY WHAT IT SAYS. The vault's text has been searchable for
     * a while; a thread's was not, and it is the half you more often go back
     * for — the answer about the site visit, the paragraph you wrote in a chat
     * and never moved into a note. `title` comes from the list this palette
     * already holds rather than from the hit, so a thread renamed here is not
     * called something else two rows down.
     */
    if (query && (kind === 'all' || kind === 'chats')) {
      const already = new Set(out.filter((r) => r.kind === 'chat').map((r) => r.id))
      const known = new Map(p.threads.map((t) => [t.id, t]))
      for (const h of p.threadHits) {
        if (already.has(h.id)) continue
        const th = known.get(h.id)
        const lane = p.laneOf(h.id)
        out.push({
          kind: 'chat',
          id: h.id,
          title: th?.title ?? t('thread'),
          sub: h.snippet,
          group: lane ? lane.folder : null,
          at: th?.touched ?? 0,
          changed: th?.touched,
          byText: true
        })
      }
    }
    // Text matches come from the main process a moment later and fill in behind
    // the name matches, which are instant.
    if (query && (kind === 'all' || kind === 'notes')) {
      const already = new Set(out.filter((r) => r.kind === 'note').map((r) => r.id))
      const edited = new Map(p.notes.map((n) => [n.path, n.edited]))
      const now = Date.now()
      for (const h of p.contentHits) {
        if (already.has(h.path)) continue
        out.push({
          kind: 'note',
          id: h.path,
          title: h.title,
          sub: `${fileOf(h.path)} · ${h.snippet}`,
          group: null,
          // Not in the list is newer than the list — not the oldest thing here.
          at: edited.get(h.path) ?? now,
          // …but how much newer is not known, so nothing is printed for it.
          changed: edited.get(h.path),
          byText: true
        })
      }
    }
    // Name matches always outrank text matches, whatever the sort: typing a
    // filename must not bury its note under whichever note merely mentions it
    // and happens to have been edited more recently.
    const within =
      sort === 'az'
        ? (a: PalRow, b: PalRow) => a.title.localeCompare(b.title)
        : sort === 'folder'
          ? // Sorted by where a thing lives: a note's folder, and for a chat the
            // project folder its lane names. A row with neither sorts last.
            (a: PalRow, b: PalRow) =>
              (a.group ?? '~~').localeCompare(b.group ?? '~~') || a.title.localeCompare(b.title)
          : (a: PalRow, b: PalRow) => b.at - a.at
    // Name matches first, but text matches keep a few slots of their own: a
    // query like "spring beds" can match dozens of notes by title alone and
    // would otherwise push every text hit past the cap and out of sight.
    // A phrase beats scattered words, then the chosen sort decides. Typing a
    // title in order has to put that title first, whatever RECENT thinks.
    // The pages starred first, in the order starred, when ARTIFACTS is asked
    // for with nothing typed (⌘O): the bookmarks, then the rest.
    const starFirst =
      kind === 'artifacts' && !query
        ? (a: PalRow, b: PalRow) => (a.star ?? Infinity) - (b.star ?? Infinity) || 0
        : () => 0
    const named = out
      .filter((r) => !r.byText)
      .sort((a, b) => (b.hit ?? PHRASE) - (a.hit ?? PHRASE) || starFirst(a, b) || within(a, b))
    const texts = out.filter((r) => r.byText).sort(within)
    /*
     * THREADS and WAITING are whole lists, not a page of one. There are a few
     * hundred threads, not thousands of notes, and "every thread, most recent
     * first" that stops at forty is a list where the forty-first looks
     * missing rather than cut.
     */
    const cap = kind === 'chats' || kind === 'waiting' ? Infinity : LIMIT
    const reserved = Math.min(TEXT_SLOTS, texts.length)
    const found: PalRow[] =
      cap === Infinity
        ? named.concat(texts)
        : named.slice(0, cap - reserved).concat(texts.slice(0, reserved))

    /*
     * THE OFFERS, AND WHERE THEY SIT.
     *
     * They are here whether or not anything has been typed. ⌘K is the one
     * gesture that reaches everything this app holds, and a launcher that can
     * only MAKE something once you have typed a name is a launcher you have to
     * know a trick to use — the two things you reach for most often, a fresh
     * thread and a fresh note, were behind an arbitrary first keystroke.
     *
     * With a QUERY they go last: the found rows are the answer, ↵ belongs to
     * them, and a row that makes a file must not be what a stray return key
     * hits. (When nothing matched they are all there is, so ↵ finds them
     * anyway — which is the case they were written for.)
     *
     * With NOTHING TYPED they go first, because there is no answer for ↵ to
     * belong to: the list below is only "everything, most recent first", and an
     * offer buried under forty of those is an offer nobody meets. The selection
     * still rests on the first real row (see `firstPick`), so ⌘K ↵ opens what
     * it always opened and nothing is made by accident.
     *
     * And a nameless offer is a different offer. "New note" with no name is what
     * ⌘N makes — an untitled note, open at once, named in its own title; "New
     * thread" with no name is exactly what ⌘T makes. Typed, they mean what they
     * have always meant.
     */
    const offers: PalRow[] = []
    if (kind === 'all' || kind === 'chats') {
      offers.push({
        kind: 'newChat',
        id: q.trim(),
        title: q.trim(),
        sub: query ? t('ready to send, not sent') : t('empty, with the caret in it'),
        group: null,
        at: 0
      })
    }
    if (kind === 'all' || kind === 'notes') {
      offers.push({
        kind: 'new',
        id: q.trim(),
        title: q.trim(),
        sub: query ? p.newInto || t('the vault root') : t('untitled — name it in its title'),
        group: null,
        at: 0
      })
    }
    /*
     * THE PASS over the note in front, while it has comments: with the other
     * offers, standing above the list with nothing typed — and, typed, when the
     * words ask for it or name the note. It spends a turn and edits the note,
     * so it is never where ↵ rests.
     */
    if (p.review && (kind === 'all' || kind === 'notes')) {
      const r = p.review
      if (!query || rank(qq, foldOnce(`go through comments review ${t('go through comments review')} ${r.title}`)))
        offers.push({
          kind: 'review',
          id: r.path,
          title: tn(r.count, 'Go through the comment in “{title}”', 'Go through {n} comments in “{title}”', { title: r.title }),
          sub: r.artifact
            ? t('a new thread: Claude changes the page, and says what it did with each')
            : t('a new thread: Claude answers, edits the note, and clears what it handled'),
          group: null,
          at: 0
        })
    }
    /*
     * A prompt whose name was typed in ALL comes after the offers, at the very
     * foot. A run spends a turn and may write to the vault, so it is never the
     * row a stray ↵ lands on, and typing a note's name still opens the note.
     */
    const runs = query && kind === 'all' ? promptRows().concat(skillRows()) : []
    return query ? found.concat(offers, runs) : offers.concat(found)
  }, [q, kind, sort, p, slash, promptsOnly])

  /**
   * The rows that are offers rather than answers: never where ↵ rests, and not
   * counted as results. A prompt is an offer in ALL, and the answer after `/`.
   */
  const isRun = (r: PalRow | undefined): boolean => r?.kind === 'prompt' || r?.kind === 'skill' || r?.kind === 'review'
  const isOffer = (r: PalRow): boolean =>
    r.kind === 'new' || r.kind === 'newChat' || r.kind === 'review' || (isRun(r) && !promptsOnly)
  /**
   * Where ↵ rests when the list is rebuilt: the first row that is a FOUND
   * thing rather than an offer. With a query that is row 0 and nothing changes.
   * With nothing typed it steps past the offers standing above the list, so
   * they are in plain sight without being what the return key does.
   */
  const firstPick = Math.max(
    0,
    rows.findIndex((r) => !isOffer(r))
  )

  useEffect(() => setSel(firstPick), [q, kind, sort, firstPick])

  /*
   * HOVER ONLY COUNTS ONCE THE POINTER HAS MOVED.
   *
   * A row highlights on `mouseenter`, and `mouseenter` fires when the ROW moves
   * under a stationary cursor just as readily as when the cursor moves onto the
   * row. So opening ⌘K with the pointer anywhere over the middle of the screen
   * put the selection on whatever row happened to land under it, and typing did
   * it again on every keystroke — the answer to "what does ↵ do" became "wherever
   * you left the mouse". Disarmed whenever the list is rebuilt, armed by a real
   * pointer movement, which is the rule every menu uses.
   */
  const moved = useRef(false)
  useEffect(() => {
    moved.current = false
    const arm = (): void => {
      moved.current = true
    }
    window.addEventListener('mousemove', arm)
    return () => window.removeEventListener('mousemove', arm)
  }, [q, kind, sort])
  useEffect(() => setCreateErr(null), [q])

  const matches = rows.filter((r) => !isOffer(r)).length
  const selRow = rows[sel]
  const selOpen =
    selRow && (selRow.kind === 'chat' || selRow.kind === 'note' || selRow.kind === 'artifact' || selRow.kind === 'graph' || selRow.kind === 'plugin')
      ? p.openOf(selRow.kind, selRow.id)
      : null
  // A name after `/` is looked for among the prompts alone; nothing in the
  // vault's text or the threads' is worth a search for it.
  useEffect(() => p.onQueryChange(promptsOnly ? '' : q), [q, p, promptsOnly])

  useEffect(() => {
    const el = listRef.current?.children[sel] as HTMLElement | undefined
    el?.scrollIntoView({ block: 'nearest' })
  }, [sel])

  /*
   * ↵ ACTS ON THE LIST THAT IS DRAWN. A layout effect, so the keys are rebound
   * in the same commit that draws new rows. As a passive effect the binding
   * trailed the drawing — by more than a tenth of a second when the list
   * changed under an open palette, a sweep's push rather than a keystroke —
   * and ↵ in that gap read the rows before: nothing, or the wrong row.
   */
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        p.onClose()
        return
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        if (!rows.length) return
        const d = e.key === 'ArrowDown' ? 1 : -1
        setSel((i) => (i + d + rows.length) % rows.length)
        return
      }
      if (e.key === 'Enter') {
        e.preventDefault()
        const r = rows[sel]
        if (!r) return
        // ↵ runs it; ⇧↵ puts its words in a new thread to change first.
        if (r.kind === 'prompt') {
          p.onRunPrompt(r.id, !e.shiftKey)
          return
        }
        if (r.kind === 'skill') {
          p.onRunSkill(r.id, !e.shiftKey)
          return
        }
        if (r.kind === 'review') {
          p.onReview(r.id)
          return
        }
        if (r.kind === 'comment') {
          const hit = p.commentHits.find((c) => commentRow(c) === r.id)
          // ⇧↵ is the note's pass; ↵ the note, at the comment.
          if (hit && e.shiftKey) p.onReview(hit.path)
          else if (hit) p.onOpenComment(hit)
          return
        }
        if (r.kind === 'new') {
          void p.onCreateNote(r.id).then((reason) => setCreateErr(reason))
          return
        }
        if (r.kind === 'newChat') {
          p.onCreateChat(r.id)
          return
        }
        p.onPick(r.kind === 'chat' || r.kind === 'artifact' || r.kind === 'graph' || r.kind === 'plugin' ? r.kind : 'note', r.id, e.metaKey || e.ctrlKey || p.defaultNewTab)
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [rows, sel, p])

  const seg = <T extends string>(
    items: [T, string][],
    now: T,
    set: (v: T) => void
  ): React.JSX.Element =>
    paper ? (
      // Paper: one sunk track, the chosen word raised off it.
      <div style={{ display: 'flex', alignItems: 'center', flex: 'none', gap: 1, padding: 2, borderRadius: 9, background: 'var(--chip)' }}>
        {items.map(([id, label]) => {
          const on = now === id
          return (
            <div
              key={id}
              data-pal-seg={id}
              data-pal-seg-on={on ? '1' : '0'}
              onClick={() => set(id)}
              style={{
                height: 22,
                padding: '0 9px',
                display: 'flex',
                alignItems: 'center',
                borderRadius: 7,
                background: on ? 'var(--raise)' : 'transparent',
                boxShadow: on ? '0 0 0 1px var(--edge), 0 1px 2px rgba(0,0,0,.05)' : 'none',
                color: on ? 'var(--ink)' : 'var(--ink3)',
                cursor: 'pointer',
                font: '500 12px var(--sans)'
              }}
            >
              {t(PAPER_WORD[label] ?? label)}
            </div>
          )
        })}
      </div>
    ) : (
    <div style={{ display: 'flex', alignItems: 'center', flex: 'none' }}>
      {items.map(([id, label], i) => {
        const on = now === id
        return (
          <div
            key={id}
            data-pal-seg={id}
            data-pal-seg-on={on ? '1' : '0'}
            onClick={() => set(id)}
            style={{
              height: 20,
              padding: '0 8px',
              display: 'flex',
              alignItems: 'center',
              border: `1px solid ${on ? 'var(--ink)' : 'var(--edge)'}`,
              borderRightWidth: i === items.length - 1 ? 1 : 0,
              borderRadius: i === 0 ? '4px 0 0 4px' : i === items.length - 1 ? '0 4px 4px 0' : 0,
              background: on ? 'var(--ink)' : 'transparent',
              color: on ? 'var(--onInk)' : 'var(--ink3)',
              cursor: 'pointer',
              font: '500 8.5px var(--mono)',
              letterSpacing: '.08em'
            }}
          >
            {t(label)}
          </div>
        )
      })}
    </div>
    )

  return (
    <div
      onClick={p.onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 50,
        background: 'var(--veil)',
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        padding: '74px 34px 34px'
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: paper ? 690 : 620,
          maxWidth: '100%',
          maxHeight: '100%',
          background: 'var(--sheet)',
          borderRadius: paper ? 14 : 6,
          overflow: 'hidden',
          boxShadow: paper ? '0 0 0 1px var(--edge), var(--sh2)' : 'var(--sh2)',
          display: 'flex',
          flexDirection: 'column'
        }}
      >
        <div
          style={{
            flex: 'none',
            display: 'flex',
            alignItems: 'center',
            gap: 11,
            padding: '13px 15px',
            borderBottom: '1px solid var(--div)'
          }}
        >
          {paper ? (
            <span style={{ display: 'flex', color: 'var(--mute)', flex: 'none' }}>
              <PIcon name="search" size={17} />
            </span>
          ) : (
            <div style={{ font: '400 11px var(--mono)', color: 'var(--mute)', flex: 'none' }}>
              ⌘K
            </div>
          )}
          <input
            data-palette-input="1"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('Search notes and chats — / for prompts and skills')}
            autoFocus
            style={{ flex: 1, minWidth: 0, font: paper ? '400 15px var(--sans)' : '400 14px var(--sans)', color: 'var(--ink)' }}
          />
          <div
            style={{
              font: paper ? '400 11px var(--sans)' : '400 9px var(--mono)',
              color: 'var(--mute)',
              flex: 'none',
              whiteSpace: 'nowrap'
            }}
          >
            {matches}
            {matches === LIMIT && kind !== 'chats' && kind !== 'waiting' ? '+' : ''} {matches === 1 ? t('result') : t('results')}
          </div>
        </div>

        <div
          style={{
            flex: 'none',
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 10,
            rowGap: 6,
            padding: '8px 15px',
            borderBottom: '1px solid var(--div)',
            background: paper ? 'var(--sheet)' : 'var(--card)'
          }}
        >
          {/* The original design's five, and ours. Tasks and Waiting are not
              kinds of THING — they are questions: what is open, and what is on
              me. Prompts are
              not things either: they are what you can set going. A typed `/`
              lights PROMPTS, since that is the list it is showing. */}
          {seg<PalKind>(
            [
              ['all', k('ALL')],
              ['chats', k('THREADS')],
              ['notes', k('NOTES')],
              ['artifacts', k('ARTIFACTS')],
              ['tasks', k('TASKS')],
              ['comments', k('COMMENTS')],
              ['waiting', k('WAITING')],
              ['prompts', k('PROMPTS')]
            ],
            slash ? 'prompts' : kind,
            setKind
          )}
          {/* The sort keeps to the right, and goes under the kinds as one piece
              when a language's words leave no room beside them. */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 'none', marginLeft: 'auto' }}>
            {paper ? null : (
            <div
              style={{
                font: '400 9px var(--mono)',
                letterSpacing: '.1em',
                color: 'var(--mute)',
                flex: 'none'
              }}
            >
              {t('SORT')}
            </div>
            )}
            {seg<PalSort>(
              [
                ['recent', k('RECENT')],
                ['az', 'A–Z'],
                ['folder', k('FOLDER')]
              ],
              sort,
              setSort
            )}
          </div>
        </div>

        <div ref={listRef} style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', padding: paper ? '6px 0' : undefined }}>
          {rows.map((r, i) => {
            const mark =
              r.kind === 'chat' || r.kind === 'note' || r.kind === 'artifact' || r.kind === 'graph' || r.kind === 'plugin' ? p.openOf(r.kind, r.id) : null
            return (
            <div
              key={`${r.kind}:${r.id}:${i}`}
              onClick={(e) => {
                if (r.kind === 'prompt') {
                  p.onRunPrompt(r.id, !e.shiftKey)
                  return
                }
                if (r.kind === 'skill') {
                  p.onRunSkill(r.id, !e.shiftKey)
                  return
                }
                if (r.kind === 'review') {
                  p.onReview(r.id)
                  return
                }
                if (r.kind === 'comment') {
                  const hit = p.commentHits.find((c) => commentRow(c) === r.id)
                  if (hit && e.shiftKey) p.onReview(hit.path)
                  else if (hit) p.onOpenComment(hit)
                  return
                }
                if (r.kind === 'new') {
                  void p.onCreateNote(r.id).then((reason) => setCreateErr(reason))
                  return
                }
                if (r.kind === 'newChat') {
                  p.onCreateChat(r.id)
                  return
                }
                p.onPick(r.kind === 'chat' || r.kind === 'artifact' || r.kind === 'graph' || r.kind === 'plugin' ? r.kind : 'note', r.id, e.metaKey || e.ctrlKey || p.defaultNewTab)
              }}
              onMouseEnter={() => {
                if (moved.current) setSel(i)
              }}
              className="pal-row"
              data-pal-on={i === sel ? '1' : '0'}
              data-pal-kind={r.kind}
              data-pal-id={r.id}
              data-pal-open={mark ? '1' : '0'}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                ...(paper
                  ? {
                      // Paper: rows on the sheet, the chosen one on a soft
                      // rounded ground — never a bar at its edge.
                      padding: '7px 9px',
                      margin: '0 6px',
                      borderRadius: 8,
                      background: i === sel ? 'var(--sel)' : 'transparent',
                      marginBottom: isOffer(r) && !isOffer(rows[i + 1] ?? r) ? 6 : 0
                    }
                  : {
                      padding: '8px 15px',
                      // The offers standing above the list close with the heavier
                      // rule, so they read as their own band rather than as two
                      // strange rows at the top of the recents.
                      borderBottom: `1px solid ${
                        isOffer(r) && !isOffer(rows[i + 1] ?? r) ? 'var(--div)' : 'var(--div2)'
                      }`,
                      background: i === sel ? 'var(--hov)' : 'transparent',
                      boxShadow: i === sel ? 'inset 2px 0 0 var(--ink)' : 'none'
                    }),
                cursor: 'pointer'
              }}
            >
              {paper ? (
                <PaperPalGlyph kind={r.kind} open={Boolean(mark)} answering={Boolean(mark?.answering)} unseen={Boolean(mark?.unseen)} />
              ) : null}
              {paper ? null : r.kind === 'review' || r.kind === 'comment' ? (
                <div style={{ width: 13, height: 13, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--ink)', flex: 'none' }}>
                  <CommentGlyph />
                </div>
              ) : isRun(r) ? (
                // The slash it is asked for by, in the slot the offers' + takes.
                <div
                  style={{
                    width: 13,
                    height: 13,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    font: '400 12px var(--mono)',
                    color: 'var(--ink)',
                    flex: 'none'
                  }}
                >
                  /
                </div>
              ) : r.kind === 'new' || r.kind === 'newChat' ? (
                <div
                  style={{
                    width: 13,
                    height: 13,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    font: '400 13px var(--mono)',
                    color: 'var(--ink)',
                    flex: 'none'
                  }}
                >
                  +
                </div>
              ) : r.kind === 'graph' ? (
                <span data-pal-glyph={mark ? 'open' : 'closed'} style={{ display: 'flex', margin: '0 1px' }}>
                  <GraphGlyph tab color={mark ? 'var(--ink)' : 'var(--mute)'} />
                </span>
              ) : r.kind === 'plugin' ? (
                <span data-pal-glyph={mark ? 'open' : 'closed'} style={{ display: 'grid', gridTemplateColumns: '4px 4px', gap: 2, margin: '0 1px', flex: 'none' }}>
                  {[0, 1, 2, 3].map((n) => (
                    <span key={n} style={{ width: 4, height: 4, borderRadius: 1, background: mark ? 'var(--ink)' : 'var(--mute)' }} />
                  ))}
                </span>
              ) : r.kind === 'artifact' ? (
                // The square the tab wears: a page in a frame.
                <div
                  data-pal-glyph={mark ? 'open' : 'closed'}
                  style={{
                    width: 10,
                    height: 10,
                    margin: '0 1.5px',
                    borderRadius: 2,
                    boxShadow: `inset 0 0 0 1.3px ${mark ? 'var(--ink)' : 'var(--mute)'}`,
                    flex: 'none'
                  }}
                />
              ) : r.kind === 'task' ? (
                // An unchecked box: this row is a task, and it is open.
                <div
                  style={{
                    width: 11,
                    height: 11,
                    borderRadius: 3,
                    boxShadow: 'inset 0 0 0 1.5px var(--rule)',
                    flex: 'none'
                  }}
                />
              ) : r.kind === 'chat' ? (
                /*
                 * An open thread's dot is drawn the way its tab draws it — ink,
                 * blinking mid-turn, ringed while an answer waits unseen — so
                 * the palette and the strip say the same thing in the same
                 * mark. A thread no tab holds keeps the quiet dot.
                 */
                <div
                  data-pal-glyph={
                    mark ? (mark.answering ? 'answering' : mark.unseen ? 'unseen' : 'open') : 'closed'
                  }
                  style={{
                    width: 9,
                    height: 9,
                    borderRadius: 99,
                    background: mark ? 'var(--ink)' : 'var(--dot)',
                    boxShadow: mark?.unseen
                      ? '0 0 0 3px color-mix(in srgb, var(--ink) 13%, transparent)'
                      : undefined,
                    animation: mark?.answering ? 'cursorBlink 1.4s ease-in-out infinite' : undefined,
                    flex: 'none'
                  }}
                />
              ) : (
                // A note has no dot to fill, so its page goes to ink instead.
                <svg
                  data-pal-glyph={mark ? 'open' : 'closed'}
                  width="13"
                  height="13"
                  viewBox="0 0 12 12"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.1"
                  strokeLinejoin="round"
                  style={{ color: mark ? 'var(--ink)' : 'var(--mute)', flex: 'none' }}
                >
                  <path d="M3 1.4h4l2 2v7.2H3z" />
                  <path d="M6.8 1.5v2.1h2.1" />
                </svg>
              )}
              <div
                style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}
              >
                <div
                  style={{
                    font: `${i === sel ? 600 : 500} 12.5px var(--sans)`,
                    color: 'var(--ink)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis'
                  }}
                >
                  {r.kind === 'new'
                    ? r.title
                      ? t('New note “{title}”', { title: r.title })
                      : t('New note')
                    : r.kind === 'newChat'
                      ? r.title
                        ? t('New thread “{title}”', { title: r.title })
                        : t('New thread')
                      : r.title}
                </div>
                <div
                  style={{
                    font: paper ? '400 11px var(--sans)' : '400 9px var(--mono)',
                    color: r.kind === 'new' && createErr ? 'var(--ink)' : 'var(--mute)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis'
                  }}
                >
                  {r.kind === 'new'
                    ? (createErr ??
                      // Nothing typed means nothing to file, so the row says
                      // where it is taking you rather than where it would put
                      // a name it does not have.
                      (r.title ? t('in {folder} — or type folder/name', { folder: r.sub }) : r.sub))
                    : r.sub}
                </div>
              </div>
              {/* When it last changed, in the rail's own unit, so the two lists
                  cannot disagree about how old something is. Only where that
                  is known — a task, or a note newer than the list, says none. */}
              {r.when ? (
                <div
                  data-pal-when="1"
                  style={{
                    font: paper ? '400 11px var(--sans)' : '400 9px var(--mono)',
                    letterSpacing: '.06em',
                    color: 'var(--mute)',
                    flex: 'none'
                  }}
                >
                  {r.when}
                </div>
              ) : null}
              {r.changed ? (
                <div
                  data-pal-age="1"
                  title={new Date(r.changed).toLocaleString()}
                  style={{
                    font: paper ? '400 11px var(--sans)' : '400 9px var(--mono)',
                    color: 'var(--mute)',
                    fontVariantNumeric: 'tabular-nums',
                    flex: 'none'
                  }}
                >
                  {age(r.changed)}
                </div>
              ) : null}
              {/* Paper says the kind with the icon: the badge stays only where it
                  says more — found in the text, a page's shortcut, a run. */}
              {paper && !(r.byText || r.star !== undefined || isRun(r) || r.kind === 'review') ? null : (
              <div
                data-pal-badge="1"
                style={{
                  font: paper ? '500 9px var(--mono)' : '500 8px var(--mono)',
                  letterSpacing: '.12em',
                  color: paper ? 'var(--faint)' : 'var(--mute)',
                  border: paper ? 'none' : '1px solid var(--edge)',
                  borderRadius: 3,
                  padding: '2px 5px',
                  flex: 'none'
                }}
              >
                {r.kind === 'new'
                  ? t('NEW NOTE')
                  : r.kind === 'newChat'
                    ? t('NEW THREAD')
                    : r.kind === 'prompt'
                      ? t('PROMPT')
                      : r.kind === 'review'
                        ? t('PASS')
                      : r.kind === 'comment'
                        ? t('COMMENT')
                      : r.kind === 'skill'
                        ? t('SKILL')
                      : // TEXT means "found inside it" whichever it is: the badge
                      // answers why this row is here, and a thread matched on a
                      // sentence is not the same claim as one matched on its name.
                      r.byText
                      ? t('TEXT')
                      : r.kind === 'chat'
                        ? t('CHAT')
                        : r.kind === 'artifact'
                          ? r.star !== undefined
                            ? `★ ${r.star < 9 ? `⌥⌘${r.star + 1}` : t('ARTIFACT')}`
                            : t('ARTIFACT')
                          : r.kind === 'graph'
                            ? t('GRAPH')
                            : r.kind === 'plugin'
                              ? t('PLUGIN')
                              : t('NOTE')}
              </div>
              )}
            </div>
            )
          })}
          {matches === 0 && rows.length === 0 ? (
            <div
              data-pal-empty="1"
              style={{ padding: '22px 15px', font: '400 11.5px var(--sans)', color: 'var(--mute)' }}
            >
              {/* Asked for prompts and there are none: say where they are made. */}
              {promptsOnly && !p.prompts.length && !p.skills.length
                ? t('No prompts yet — keep one in Settings → Prompts, and it is here after a /.')
                : promptsOnly
                  ? p.skills.length
                    ? t('No prompt or skill by that name.')
                    : t('No prompt by that name.')
                  : t('Nothing matches that.')}
            </div>
          ) : null}
        </div>

        <div
          style={{
            flex: 'none',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: '8px 15px',
            borderTop: '1px solid var(--div)',
            font: paper ? '400 11px var(--sans)' : '400 9px var(--mono)',
            color: 'var(--mute)'
          }}
        >
          <div data-pal-footer="1" style={{ flex: 'none' }}>
            {/* Something a tab already holds is not opened again, here or in a
                new tab — ↵ and ⌘↵ alike go to that tab — so the line says so. */}
            {selRow?.kind === 'review'
              ? t('↑↓ move · ↵ go through them · esc close')
              : selRow?.kind === 'comment'
              ? p.commentHits.find((c) => commentRow(c) === selRow.id)?.artifact?.orphan
                ? t('↑↓ move · ↵ attach it to the artifact in front · esc close')
                : p.commentHits.find((c) => commentRow(c) === selRow.id)?.artifact
                  ? t('↑↓ move · ↵ open it there · ⇧↵ go through its artifact · esc close')
                  : t('↑↓ move · ↵ open it there · ⇧↵ go through its note · esc close')
              : isRun(selRow)
              ? t('↑↓ move · ↵ run it · ⇧↵ open it unsent · esc close')
              : selOpen
                ? t('↑↓ move · ↵ go to its tab · esc close')
                : p.defaultNewTab
                  ? t('↑↓ move · ↵ open in a new tab · ⌘↵ new tab · esc close')
                  : t('↑↓ move · ↵ open here · ⌘↵ new tab · esc close')}
          </div>
          <div style={{ flex: 1 }} />
          <div style={{ flex: 'none' }}>{p.targetFor(rows[sel]?.kind ?? 'note')}</div>
        </div>
      </div>
    </div>
  )
}

/** A row's kind in Paper: the two-tone icon the rail and the tabs use. */
function PaperPalGlyph({
  kind,
  open,
  answering,
  unseen
}: {
  kind: string
  open: boolean
  answering: boolean
  unseen: boolean
}): React.JSX.Element {
  const box: React.CSSProperties = { width: 18, height: 18, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }
  if (kind === 'chat' && answering)
    return (
      <span data-pal-glyph="answering" style={box}>
        <span className="paper-live" />
      </span>
    )
  const glyph = open ? 'open' : 'closed'
  const ink = open ? 'var(--ink)' : 'var(--ink3)'
  if (kind === 'review' || kind === 'comment')
    return (
      <span style={{ ...box, color: 'var(--ink2)' }}>
        <PIcon name="comment" size={16} />
      </span>
    )
  if (kind === 'prompt' || kind === 'skill')
    return <span style={{ ...box, font: '400 13px var(--mono)', color: 'var(--ink)' }}>/</span>
  if (kind === 'new' || kind === 'newChat')
    // A plus in the sans, as text: the row still starts with `+` for whatever reads it.
    return <span style={{ ...box, font: '300 19px/1 var(--sans)', color: 'var(--ink)' }}>+</span>
  if (kind === 'graph')
    return (
      <span data-pal-glyph={glyph} style={{ ...box, color: ink }}>
        <PIcon name="graph" size={16} />
      </span>
    )
  if (kind === 'task')
    return (
      <span style={box}>
        <span style={{ width: 12, height: 12, borderRadius: 3, boxShadow: 'inset 0 0 0 1.5px var(--rule)' }} />
      </span>
    )
  const tt = kind === 'chat' ? 'thread' : kind === 'artifact' ? 'page' : kind === 'plugin' ? 'plugin' : 'note'
  return (
    <span data-pal-glyph={kind === 'chat' && unseen ? 'unseen' : glyph} style={box}>
      <TTIcon name={tt} size={17} color={kind === 'chat' && unseen ? 'var(--accent)' : open ? 'var(--ink)' : undefined} />
    </span>
  )
}
