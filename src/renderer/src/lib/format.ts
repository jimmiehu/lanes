import { laneOfPath as sharedLaneOfPath, type LaneLike } from '@shared/lanes'
import { t, type Lang } from '@shared/i18n'

/** "4m", "3h", "6d" — the sidebar's age column. */
export function age(ms: number): string {
  const s = Math.round((Date.now() - ms) / 1000)
  if (s < 60) return t('{n}s', { n: Math.max(1, s) })
  const m = Math.round(s / 60)
  if (m < 60) return t('{n}m', { n: m })
  const h = Math.round(m / 60)
  if (h < 24) return t('{n}h', { n: h })
  return t('{n}d', { n: Math.round(h / 24) })
}

/** "4m ago", "yesterday", "3w ago" — how a note says when it was last edited. */
export function ago(ms: number): string {
  const mins = Math.round((Date.now() - ms) / 60000)
  if (mins < 60) return t('{n}m ago', { n: Math.max(1, mins) })
  const h = Math.round(mins / 60)
  if (h < 24) return t('{n}h ago', { n: h })
  const d = Math.round(h / 24)
  if (d === 1) return t('yesterday')
  if (d < 30) return t('{n}d ago', { n: d })
  const w = Math.round(d / 7)
  return w < 9 ? t('{n}w ago', { n: w }) : t('{n}mo ago', { n: Math.round(d / 30) })
}

/** "640 B", "2.1 KB" — how big a thing the details panel names is, a page's state at most 64 KB. */
export function sizeLabel(bytes: number): string {
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`
}

/**
 * How the navigator's TREE stacks its top-level folders. Plain alphabetical
 * order buries a vault that numbers its folders: `_archive` and `_templates`
 * sort above `10-notes`, so the tree opens on its own scaffolding.
 *
 * The numeric prefixes are the vault's own statement of order and are followed
 * rather than re-derived; an underscore is the same convention saying the
 * opposite, so those sink; and the root is not a folder at all, so it sits
 * under the ones that are.
 */
export function byFolder(a: string, b: string): number {
  const rank = (seg: string): number => {
    if (seg === '') return 3
    if (seg.startsWith('_')) return 2
    return /^\d/.test(seg) ? 0 : 1
  }
  return rank(a) - rank(b) || a.localeCompare(b)
}

/**
 * What a row says about where it lives, given the band it is already under.
 * `projects/garden/notes/charter.md` under the Garden band is just "notes" —
 * repeating the band in every one of its rows spends the width on nothing.
 */
export function folderTail(path: string, band: string): string {
  const cut = path.lastIndexOf('/')
  if (cut === -1) return ''
  const dir = path.slice(0, cut)
  if (!band) return dir
  if (dir === band) return ''
  return dir.startsWith(`${band}/`) ? dir.slice(band.length + 1) : dir
}

/** `Café` → `cafe`, so the rail's filter matches what people actually type. */
export const fold = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

/**
 * The lane a note belongs to, read off its folder: the same rule that files a
 * *thread* into a lane, so a note and the chats about it say the same lane.
 * The rule itself — vault-relative, case aside, at a folder boundary, the
 * deepest lane's folder winning — is src/shared/lanes.ts, asked by main too;
 * a path here is vault-relative, and an absolute one is only placed with the
 * vault to take off its front.
 */
export function laneOfPath<T extends LaneLike>(path: string, lanes: readonly T[], vault?: string): T | null {
  return sharedLaneOfPath(path, lanes, vault)
}

/** The same edges a lane's folder is compared by: no `./`, no edge or doubled slashes, case aside. */
const folderKey = (p: string): string =>
  p
    .replace(/\\/g, '/')
    .replace(/\/{2,}/g, '/')
    .replace(/^(?:\.\/)+/, '')
    .replace(/^\/+|\/+$/g, '')
    .toLowerCase()

/**
 * Whether a path — or a folder — sits in one of the folders the person keeps
 * read only: an inbox an automation fills, say. At a folder boundary, so
 * `inbox-old/x.md` is not in `inbox/`, and case aside. None configured, nothing
 * is read only; an empty entry would hold the whole vault, so it holds nothing.
 */
export function isReadOnly(
  path: string,
  folders: readonly string[] | undefined,
  open: readonly string[] | undefined = []
): boolean {
  // The deepest folder that holds the path decides: one kept open inside a
  // read-only one (the iPhone's notes folder, openFolders) is not read only,
  // and a folder named in both lists stays read only, as main has it.
  const deepest = (list: readonly string[] | undefined): number => {
    const at = folderKey(path)
    let best = -1
    for (const f of list ?? []) {
      const key = folderKey(f)
      if (key && (at === key || at.startsWith(`${key}/`)) && key.length > best) best = key.length
    }
    return best
  }
  const shut = deepest(folders)
  return shut >= 0 && deepest(open) <= shut
}

/**
 * What to call a note's folder.
 *
 * `listNotes` sets `folder: dirname(path)`, and node's dirname returns the
 * string `'.'` — not `''` — for a file at the vault root. Every reader has to
 * normalise that or a root note ends up filed under a folder literally named
 * ".", sorting above every real folder and printing as `Note · .`. The note
 * navigator did this and took the knowledge with it when it went.
 */
export const isRoot = (folder: string): boolean => !folder || folder === '.'

export const folderLabel = (folder: string): string =>
  isRoot(folder) ? t('vault root') : folder

/** The path segments of a folder, with the root sentinel meaning "none". */
export const folderSegments = (folder: string): string[] =>
  isRoot(folder) ? [] : folder.split('/')

/** A language, named in the one the window speaks: what SYSTEM is now. */
export function langName(l: Lang): string {
  return l === 'de' ? t('German') : t('English')
}
