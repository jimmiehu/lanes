/**
 * THREADS STARTED ON THE IPHONE, NOT YET OPENED ON THE MAC.
 *
 * A thread the phone starts runs here, on the Mac, and lands in the rail like
 * any other — where nothing says it came from the phone, so picking it up at
 * the desk meant remembering it and finding it. So main keeps the threads the
 * phone started (link.ts `start`) until each has been opened here, and when you
 * come back to the Mac the window offers them in a small card: open them all,
 * open one, or let them go.
 *
 * Opened here means opened in a tab, any way at all — the card, the rail, the
 * palette — which the window says in the list of threads it has visited.
 * Let go means the card was closed: they stay in the rail, and are not offered
 * again. A thread nobody opened goes from the list after two weeks, and the list
 * holds the newest twelve.
 *
 * Pure, with no electron in it, so checks/from-phone.mjs can hold it in node.
 */

export interface PhoneStarted {
  /** The thread's session id, as the link minted it: a new thread, so its own root. */
  id: string
  /** Epoch ms when the phone started it. */
  at: number
  /**
   * Its first line, as the phone said it: the card's name for a thread the
   * rail has not swept in yet (its first turn still running, a moment ago).
   */
  words?: string
}

/** The most the card offers: one started earlier than the newest twelve is in the rail. */
export const FROM_PHONE_MAX = 12
/** How long a thread nobody opened is offered. */
export const FROM_PHONE_DAYS = 14
/**
 * How long a thread the rail does not know is offered by its words: the rail
 * sweeps a new thread in within seconds of its first answer, so one still
 * missing after this is gone, or never ran.
 */
export const FROM_PHONE_UNSWEPT_MS = 10 * 60 * 1000
/** The most of its first line kept: the length the rail names an unnamed thread by. */
const WORDS_MAX = 60

/** A thread's first line, as the rail names one with no name of its own. */
export function firstLine(text: string): string {
  return text.trim().split('\n')[0].trim().slice(0, WORDS_MAX)
}

const DAY = 24 * 60 * 60 * 1000
const isId = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v)

/** The list as a file holds it, read item by item: one bad entry drops itself, not the rest. */
export function readStarted(raw: unknown): PhoneStarted[] {
  const items = Array.isArray(raw) ? raw : []
  const out: PhoneStarted[] = []
  const seen = new Set<string>()
  for (const x of items) {
    if (typeof x !== 'object' || x === null) continue
    const { id, at, words } = x as { id?: unknown; at?: unknown; words?: unknown }
    if (!isId(id) || typeof at !== 'number' || !Number.isFinite(at) || seen.has(id)) continue
    seen.add(id)
    out.push(typeof words === 'string' && words ? { id, at, words: firstLine(words) } : { id, at })
  }
  return out
}

/** Newest first, none older than two weeks, the newest twelve. */
export function keptStarted(list: readonly PhoneStarted[], now: number): PhoneStarted[] {
  return list
    .filter((x) => now - x.at < FROM_PHONE_DAYS * DAY)
    .slice()
    .sort((a, b) => b.at - a.at)
    .slice(0, FROM_PHONE_MAX)
}

/** A thread the phone just started, kept once: the same id again (a retry the link answered as before) changes nothing. */
export function addStarted(list: readonly PhoneStarted[], id: string, at: number, text = ''): PhoneStarted[] {
  if (!isId(id) || list.some((x) => x.id === id)) return keptStarted(list, at)
  const words = firstLine(text)
  return keptStarted([words ? { id, at, words } : { id, at }, ...list], at)
}

/** These threads are opened here, or let go: off the list. The same list back when none of them was on it. */
export function dropStarted(list: readonly PhoneStarted[], ids: Iterable<string>): PhoneStarted[] {
  const gone = new Set(ids)
  return list.some((x) => gone.has(x.id)) ? list.filter((x) => !gone.has(x.id)) : (list as PhoneStarted[])
}

/** A row the card draws: the thread as the rail knows it. */
export interface PhoneOffer {
  id: string
  at: number
  title: string
}

/**
 * What the card offers: each thread on the list that the rail knows, by the
 * name the rail gives it, newest first. One the rail has not swept in yet is
 * offered by the words the phone started it with, for ten minutes; after that
 * it is gone, or never ran, and is not offered.
 */
export function offersOf(
  list: readonly PhoneStarted[],
  threads: readonly { id: string; root: string; title: string }[],
  now: number
): PhoneOffer[] {
  const byId = new Map(threads.map((t) => [t.id, t]))
  const out: PhoneOffer[] = []
  for (const x of list) {
    const t = byId.get(x.id)
    if (!t) {
      if (x.words && now - x.at < FROM_PHONE_UNSWEPT_MS && !out.some((o) => o.id === x.id))
        out.push({ id: x.id, at: x.at, title: x.words })
      continue
    }
    // A path of a family is offered as its family: the rail's row.
    const row = t.root === t.id ? t : byId.get(t.root)
    if (!row || out.some((o) => o.id === row.id)) continue
    out.push({ id: row.id, at: x.at, title: row.title })
  }
  return out.sort((a, b) => b.at - a.at)
}

/**
 * Away from the Mac this long, by the system's own idle clock (no key, no
 * pointer), and the next touch is a return. Coming back to a Mac that kept
 * Lanes in front the whole time moves no window, so the idle clock is what
 * says it — as unlocking the screen, or waking the Mac, says it otherwise.
 */
export const AWAY_S = 180

/**
 * Whether the idle clock going from `before` to `now` (seconds, read some
 * seconds apart) is somebody back: it was past AWAY_S, and it has started
 * again since.
 */
export function cameBack(before: number, now: number): boolean {
  return before >= AWAY_S && now < before
}
