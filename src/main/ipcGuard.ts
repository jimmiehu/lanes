import type { AppState, LaneDef, SafetyId } from '../shared/types'
import { isLanguage } from '../shared/i18n.ts'
import { edgePrefsIn } from '../shared/edge.ts'

/**
 * WHAT THE RENDERER HANDS MAIN, CHECKED AT THE DOOR.
 *
 * The renderer is our own page, but it renders text nobody here wrote —
 * Claude's answers, notes from anywhere — and whatever it hands across the
 * bridge main turns into files and settings. So what arrives is checked for
 * the shape it has to have before anything is done with it. A note's path has
 * its own guard, beside the notes (`vaultPath`, notes.ts); these are the rest.
 *
 * Pure, with no electron in it, so checks/ipc-paths.mjs can hold it in node.
 */

/**
 * A session id, as the CLI mints them: a UUID, and so a file name with no
 * slash or dot in it. `lanes:thread`, `lanes:fork` and `lanes:pathTrash` each
 * join one onto the transcripts' folder, where `../x` would be a file of
 * somebody else's.
 */
export function isSessionId(id: unknown): id is string {
  return typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id)
}

const SAFETY: readonly SafetyId[] = ['guarded', 'standard', 'autonomous']
const isString = (v: unknown): v is string => typeof v === 'string'
const isSafety = (v: unknown): v is SafetyId => SAFETY.includes(v as SafetyId)
const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const isLane = (v: unknown): boolean =>
  isRecord(v) &&
  isString(v.id) &&
  isString(v.name) &&
  isString(v.folder) &&
  (v.purpose === undefined || isString(v.purpose))

/**
 * The keys a wrong type in would do harm: which folders are lanes and which
 * are read-only, where a new note lands, and how much Claude may do unasked.
 */
const SHAPES: Record<string, (v: unknown) => boolean> = {
  lanes: (v) => Array.isArray(v) && v.every(isLane),
  readOnlyFolders: (v) => Array.isArray(v) && v.every(isString),
  newNoteFolder: isString,
  // The home chip's artifact: a path, judged by `artifactPath` at each use, or none.
  homeArtifact: (v) => v === null || isString(v),
  // The pages drawn with the whole pane: paths, each judged when it is drawn.
  fullArtifacts: (v) => Array.isArray(v) && v.every(isString),
  safety: isSafety,
  // Only a skin there is: anything else would leave the window in neither.
  skin: (v) => v === 'classic' || v === 'paper',
  // Main builds its menu and its dialogs in it, so only a language it speaks.
  language: isLanguage,
  // Read aloud's voices: only the two engines there are — the other one sends
  // the words being read off this Mac, so nothing but its own name turns it on.
  speechEngine: (v) => v === 'mac' || v === 'elevenlabs',
  elevenVoices: (v) =>
    isRecord(v) &&
    Object.entries(v).every(
      ([k, x]) => (k === 'en' || k === 'de') && isRecord(x) && isString(x.id) && /^[A-Za-z0-9]{8,40}$/.test(x.id) && isString(x.name)
    ),
  elevenModel: isString,
  // The phone link: whether anything listens, and where. A port that is no
  // port, or a switch that is no boolean, and the whole setting is refused.
  phoneLink: (v) =>
    isRecord(v) &&
    typeof v.on === 'boolean' &&
    typeof v.port === 'number' &&
    Number.isInteger(v.port) &&
    v.port >= 1024 &&
    v.port <= 65535 &&
    isString(v.rule) &&
    v.rule.length <= 4000 &&
    isString(v.notesInto) &&
    (v.meetingsInto === undefined || (isString(v.meetingsInto) && v.meetingsInto.length <= 300)) &&
    (v.recordingThreads === undefined || typeof v.recordingThreads === 'boolean') &&
    (v.afterMeeting === undefined || (isString(v.afterMeeting) && v.afterMeeting.length <= 4000)) &&
    (v.afterVoice === undefined || (isString(v.afterVoice) && v.afterVoice.length <= 4000)),
  // A list with anything but prompts in it is refused whole: saved short, it
  // would quietly delete the prompts it left out.
  prompts: (v) => Array.isArray(v) && v.every(isRecord)
}

/**
 * Keys the page never sets, whatever they hold. `vault` is the folder every
 * note guard is measured from and every session runs in, and main's own
 * picker is its one writer (vaultChooser.ts): a `/` patched in from the page
 * would be relaunched on as the vault, the whole disk a note's folder.
 */
const MAIN_ONLY = ['vault']

/**
 * A state patch from the renderer, with every key of the wrong type dropped —
 * dropped, not thrown on: the rest of the patch is a person's tab move or
 * setting and still lands. A key only main writes is dropped too; keys not
 * named above go through untouched. The patch handed in is not changed.
 *
 * A saved prompt's own `safety` is the one the scheduler runs it with, with
 * nobody there, so a prompt carrying one that is no safety at all loses it
 * and falls back to the app's, rather than the prompt being lost.
 */
export function sanitizeStatePatch(patch: unknown): Partial<AppState> {
  if (!isRecord(patch)) return {}
  const out: Record<string, unknown> = { ...patch }
  for (const key of MAIN_ONLY) delete out[key]
  for (const [key, fits] of Object.entries(SHAPES)) {
    if (key in out && !fits(out[key])) delete out[key]
  }
  // The edge menu's prefs, read as a state file's are: field by field, a
  // shortcut whose address or key is no good passed over (shared/edge.ts).
  if ('edgeMenu' in out) out.edgeMenu = edgePrefsIn(out.edgeMenu)
  if (Array.isArray(out.prompts)) {
    out.prompts = (out.prompts as Record<string, unknown>[]).map((p) => {
      if (p.safety === undefined || isSafety(p.safety)) return p
      const { safety: _wrong, ...kept } = p
      return kept
    })
  }
  return out as Partial<AppState>
}

/**
 * The lanes a state file holds, as main reads them: the ones of the right
 * shape. The state file is the person's to edit by hand, so a lane missing its
 * folder is passed over here rather than met as a crash later — and passed
 * over, not removed: what the file says stays what it says.
 */
export function lanesIn(v: unknown): LaneDef[] {
  return Array.isArray(v) ? (v.filter(isLane) as LaneDef[]) : []
}

/** The read-only folders a state file holds, read the same way: the strings among them. */
export function foldersIn(v: unknown): string[] {
  return Array.isArray(v) ? v.filter(isString) : []
}

/**
 * WHO IS ASKING: a message from a window's own page — its main frame — and
 * from nothing framed inside it. The window holds one frame, an artifact's
 * page, sandboxed and given no preload, so it has no bridge to ask through;
 * this is the door that would stay shut if it ever found one. The print
 * window's page is its own main frame, and answers to the same rule.
 *
 * Asked of what electron hands every handler (`event.senderFrame`,
 * `event.sender.mainFrame`), loosely typed, so a check can ask it in node.
 */
export function fromMainFrame(e: unknown): boolean {
  if (!isRecord(e)) return false
  const from = e.senderFrame
  const sender = e.sender
  const main = typeof sender === 'object' && sender !== null ? (sender as { mainFrame?: unknown }).mainFrame : undefined
  return from !== null && from !== undefined && from === main
}

/**
 * THE ADDRESSES OF EVERY FRAME INSIDE THE WINDOW THAT SENT A MESSAGE — its
 * main frame left out — read off what electron hands every handler
 * (`event.sender.mainFrame.framesInSubtree`, each frame's `url`). A frame
 * gone by the time it is asked has no address and is left out; anything not
 * shaped as electron shapes it is no frame at all. What `frameServes`
 * (src/shared/artifacts.ts) is asked of: which page an artifact's frame
 * really shows, which the window, holding the frame sandboxed, cannot read.
 */
export function framesOf(e: unknown): string[] {
  if (!isRecord(e) || typeof e.sender !== 'object' || e.sender === null) return []
  const main = (e.sender as { mainFrame?: unknown }).mainFrame
  if (typeof main !== 'object' || main === null) return []
  let all: unknown
  try {
    all = (main as { framesInSubtree?: unknown }).framesInSubtree
  } catch {
    return []
  }
  if (!Array.isArray(all)) return []
  const urls: string[] = []
  for (const f of all) {
    if (f === main || typeof f !== 'object' || f === null) continue
    try {
      const url = (f as { url?: unknown }).url
      if (typeof url === 'string') urls.push(url)
    } catch {
      /* gone between the list and the ask */
    }
  }
  return urls
}
