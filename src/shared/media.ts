/*
 * PICTURES, SOUNDS, FILMS AND FILES IN A NOTE — what both sides agree on.
 *
 * A note shows a file it embeds on a line of its own, the two ways the vault
 * writes one:
 *
 *  - `![[2026-12-09 19.00.15 photo.jpg]]` — Obsidian's, and the phone's: a
 *    photo or a recording it made, kept in `attachments/` beside the note.
 *    `![[photo.jpg|300]]` is 300 px wide.
 *  - `![a diagram](assets/diagram.png)` — markdown's: a path from the note's
 *    folder (or from the vault's top, with a `/`), `%20` for a space or the
 *    whole of it in `<…>`; or an address on the web.
 *
 * READ draws the file where the line is; WRITE draws it under the line, which
 * folds away while the caret is elsewhere, the way a fence's does. Main finds
 * the file (`findMedia`) and serves it under a scheme of its own,
 * `lanes-media://vault/<path>`, which is what the window's policy lets a
 * picture, a sound or a film come from — local files, through main's guard,
 * and nothing on the network. A picture on the web is not fetched: Lanes
 * makes no network calls. It is a link to open in the browser instead.
 *
 * Pure: no DOM, no node. checks/media.mjs holds it in node.
 */

export const MEDIA_SCHEME = 'lanes-media'

/** What a note draws for a file it embeds. `file` is a card that opens it in its own app. */
export type EmbedKind = 'image' | 'audio' | 'video' | 'file'

/** A path's extension, lowercased, without the dot — `''` when it has none. */
export function extOf(path: string): string {
  const name = path.slice(path.lastIndexOf('/') + 1)
  const dot = name.lastIndexOf('.')
  return dot <= 0 ? '' : name.slice(dot + 1).toLowerCase()
}

const IMAGES = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'svg', 'heic', 'heif'])
const SOUNDS = new Set(['m4a', 'mp3', 'wav', 'aac', 'ogg', 'flac'])
const FILMS = new Set(['mp4', 'm4v', 'mov', 'webm'])
/**
 * Documents a note may embed, drawn as a card. A known list, never "anything
 * with a dot": `![[Plan 2.0]]` and `![[Minutes 12.11]]` are notes.
 */
const FILES = new Set([
  'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'key', 'pages', 'numbers',
  'csv', 'rtf', 'epub', 'zip', 'txt', 'json'
])

/** What a file is drawn as, by its extension — null for a note (or anything else). */
export function embedKind(path: string): EmbedKind | null {
  const ext = extOf(path)
  if (IMAGES.has(ext)) return 'image'
  if (SOUNDS.has(ext)) return 'audio'
  if (FILMS.has(ext)) return 'video'
  if (FILES.has(ext)) return 'file'
  return null
}

/** A picture, a sound or a film: what main serves under `lanes-media:`. */
export function playable(path: string): boolean {
  const k = embedKind(path)
  return k === 'image' || k === 'audio' || k === 'video'
}

/** A file embedded on its own line. `width` in px, from `|300`; `web` for an address on the web. */
export interface MediaRef {
  target: string
  alt: string
  width: number | null
  web: boolean
}

/**
 * `![alt](src)` alone on a line — with a title after it or without, the path
 * in `<…>` or not, a pair of parentheses inside it allowed, as READ's links
 * allow them.
 */
export const IMAGE_LINE =
  /^\s*!\[([^\]\n]*)\]\(\s*(<[^<>\n]+>|(?:[^()\s]|\([^()\s]*\))+)(?:\s+(?:"[^"\n]*"|'[^'\n]*'))?\s*\)\s*$/

/** `300` or `300x200` after a `|`: a width in px. */
function widthOf(s: string): number | null {
  const m = /^\s*(\d{1,4})(?:\s*x\s*\d{1,4})?\s*$/.exec(s)
  if (!m) return null
  const n = Number(m[1])
  return n > 0 ? n : null
}

/** An address on the web: never fetched, opened in the browser. */
export const isWeb = (src: string): boolean => /^https?:\/\//i.test(src.trim())

/**
 * A markdown image's address as a path: `<…>` taken off, `%20` read as the
 * space it is, a `?query` and a `#fragment` dropped — a file has neither. An
 * address on the web or a `data:` picture is kept as written.
 */
export function pathOfSrc(src: string): string {
  let s = src.trim()
  if (s.length > 1 && s.startsWith('<') && s.endsWith('>')) s = s.slice(1, -1).trim()
  if (isWeb(s) || /^data:/i.test(s)) return s
  s = s.replace(/^file:\/\//i, '')
  const cut = s.search(/[?#]/)
  if (cut > 0) s = s.slice(0, cut)
  try {
    s = decodeURI(s)
  } catch {
    /* a lone `%`: the path is what it says */
  }
  return s
}

/** `![alt](src)` alone on a line, read. Null for any other line. */
export function imageLine(line: string): MediaRef | null {
  const m = IMAGE_LINE.exec(line)
  if (!m) return null
  const target = pathOfSrc(m[2])
  if (!target) return null
  return { target, alt: m[1].trim(), width: null, web: isWeb(target) }
}

/**
 * The inside of `![[…]]`, when it embeds a file rather than a note: the
 * target, and a `|300` width (or `|words`, the picture's words). Null for a
 * note — `![[note]]`, `![[note#Heading]]`, which READ draws as the note.
 */
export function wikiMedia(inner: string): MediaRef | null {
  const bar = inner.indexOf('|')
  const target = (bar === -1 ? inner : inner.slice(0, bar)).trim()
  if (!target || embedKind(target) === null) return null
  const after = bar === -1 ? '' : inner.slice(bar + 1).trim()
  const width = widthOf(after)
  return { target, alt: width === null ? after : '', width, web: false }
}

/** `![[…]]` alone on a line: READ's own rule (`EMBED_LINE`, shared/doc.ts), restated here so this stays import-free. */
const WIKI_LINE = /^\s*!\[\[([^\]]+)\]\]\s*$/

/** A line that shows a file, either way it is written. Null for any other line — a note's embed included. */
export function mediaLine(line: string): MediaRef | null {
  if (line.indexOf('![') === -1) return null
  const w = WIKI_LINE.exec(line)
  if (w) return wikiMedia(w[1])
  return imageLine(line)
}

/** A file's name, for a card or a "could not find". */
export const nameOf = (target: string): string => target.slice(target.lastIndexOf('/') + 1)

/**
 * Where the window loads a vault file from: each segment encoded, so a `#`, a
 * `?` or a space in a name is a name. `v` (the file's mtime) changes the
 * address when the file changes, so a picture taken again is drawn again.
 */
export function mediaUrl(rel: string, v?: number): string {
  const path = rel.split('/').map(encodeURIComponent).join('/')
  return `${MEDIA_SCHEME}://vault/${path}${v ? `?v=${Math.round(v)}` : ''}`
}

/** The vault path a `lanes-media:` address names, or null for any other address. */
export function mediaRelOfUrl(url: string): string | null {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return null
  }
  if (u.protocol !== `${MEDIA_SCHEME}:` || u.host !== 'vault') return null
  let path: string
  try {
    path = decodeURIComponent(u.pathname)
  } catch {
    return null
  }
  return path.replace(/^\/+/, '') || null
}

/**
 * A `Range: bytes=…` header, against a file of `size` bytes: the first and last
 * byte to send, `'bad'` when it asks for none of them (416), or null when there
 * is no range to honour (the whole file, 200). A film is read in ranges — that
 * is how a player starts in the middle and how it seeks.
 */
export function rangeOf(header: string | null, size: number): { start: number; end: number } | 'bad' | null {
  if (!header) return null
  const m = /^\s*bytes\s*=\s*(\d*)\s*-\s*(\d*)\s*$/i.exec(header)
  if (!m || (!m[1] && !m[2])) return null
  let start: number
  let end: number
  if (m[1]) {
    start = Number(m[1])
    end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1
  } else {
    // `bytes=-500`: the last 500.
    start = Math.max(0, size - Number(m[2]))
    end = size - 1
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) return 'bad'
  return { start, end }
}
