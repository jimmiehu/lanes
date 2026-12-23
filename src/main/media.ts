import { protocol } from 'electron'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { VAULT } from './config'
import { assetPath, embeddedFilePath, filesKnown, mediaPath } from './notes'
import { typeOf } from '../shared/artifacts'
import { embedKind, extOf, MEDIA_SCHEME, mediaRelOfUrl, mediaUrl, playable, rangeOf, type EmbedKind } from '../shared/media.ts'

/*
 * PICTURES, SOUNDS AND FILMS IN A NOTE, served (see shared/media.ts).
 *
 * The window draws a note's `![[photo.jpg]]` from `lanes-media://vault/<path>`,
 * answered here and nowhere else: a vault path, through the asset guard
 * (`assetPath`: a known picture, sound or film type, outside hidden and skipped
 * folders, inside the vault after `realpath`), read from the disk as it is now.
 * In ranges when asked — a film is played that way, from the middle when it is
 * sought — so a long recording or a film from the phone is never read whole
 * into memory, or carried across as base64, to be shown.
 *
 * A HEIC photo (the iPhone's own, AirDropped or exported) is no picture
 * Chromium can draw: the Mac's own `sips` makes a JPEG of it once, kept in the
 * temp folder by the photo's path, size and time. Where there is no `sips`, it
 * is a card that opens it instead.
 */

/** What the window is told about a file a note embeds. */
export interface FoundMedia {
  /** Vault-relative. */
  path: string
  kind: EmbedKind
  /** Where the window loads it from — null for a document, which is opened, not drawn. */
  url: string | null
  size: number
}

/**
 * The file `target` names, as a note at `from` embeds it: a picture, a sound,
 * a film — served under the scheme — or a document, which the window only
 * opens. Null when it is none of those, or nowhere.
 */
export async function findMedia(target: unknown, from: unknown): Promise<FoundMedia | null> {
  if (typeof target !== 'string' || !target.trim()) return null
  const note = typeof from === 'string' && from ? from : null
  const kind = embedKind(target)
  if (kind === null) return null
  const find = (): string | null => (kind === 'file' ? embeddedFilePath(target, note) : mediaPath(target, note))
  let rel = find()
  if (rel === null) {
    // Found by its name alone, maybe, before the sweep has walked the vault once.
    await filesKnown()
    rel = find()
  }
  if (rel === null) return null
  try {
    const st = await stat(join(VAULT, rel))
    if (!st.isFile()) return null
    return { path: rel, kind, url: kind === 'file' ? null : mediaUrl(rel, st.mtimeMs), size: st.size }
  } catch {
    return null
  }
}

const refused = (status = 404): Response => new Response(null, { status })

/** A JPEG of a HEIC photo, made once by `sips` — null where it cannot be. */
async function heicAsJpeg(full: string, size: number, mtime: number): Promise<string | null> {
  if (process.platform !== 'darwin') return null
  const key = createHash('sha1').update(`${full}\0${size}\0${mtime}`).digest('hex').slice(0, 20)
  const dir = join(tmpdir(), 'lanes-heic')
  const out = join(dir, `${key}.jpg`)
  try {
    if ((await stat(out)).size > 0) return out
  } catch {
    /* not made yet */
  }
  await mkdir(dir, { recursive: true })
  return new Promise((done) =>
    execFile(
      '/usr/bin/sips',
      ['-s', 'format', 'jpeg', '-s', 'formatOptions', '82', '-Z', '2400', full, '--out', out],
      { timeout: 20_000 },
      (err) => done(err ? null : out)
    )
  )
}

/** A web stream of the file's bytes `start` to `end`, inclusive. */
function bytes(full: string, start?: number, end?: number): ReadableStream {
  return Readable.toWeb(createReadStream(full, start === undefined ? {} : { start, end })) as unknown as ReadableStream
}

/** Answers `lanes-media:`, once the app is ready. Registered, before `ready`, with the artifact scheme (artifacts.ts). */
export function serveMedia(): void {
  protocol.handle(MEDIA_SCHEME, async (req) => {
    const asked = mediaRelOfUrl(req.url)
    if (asked === null || !playable(asked)) return refused()
    const rel = assetPath(asked)
    let type = rel === null ? null : typeOf(rel)
    if (rel === null || type === null) return refused()
    let full = join(VAULT, rel)
    let size: number
    try {
      const st = await stat(full)
      if (!st.isFile()) return refused()
      size = st.size
      const ext = extOf(rel)
      if (ext === 'heic' || ext === 'heif') {
        const jpeg = await heicAsJpeg(full, st.size, st.mtimeMs)
        if (jpeg === null) return refused(415)
        full = jpeg
        type = 'image/jpeg'
        size = (await stat(jpeg)).size
      }
    } catch {
      return refused()
    }
    // A QuickTime film from the Mac or the phone is an MP4 to the player: said
    // as one, it plays where `video/quicktime` would be turned away.
    if (type === 'video/quicktime') type = 'video/mp4'
    const headers: Record<string, string> = {
      'Content-Type': type,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff'
    }
    const range = rangeOf(req.headers.get('range'), size)
    if (range === 'bad') return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } })
    if (range === null) {
      return new Response(bytes(full), { status: 200, headers: { ...headers, 'Content-Length': String(size) } })
    }
    return new Response(bytes(full, range.start, range.end), {
      status: 206,
      headers: {
        ...headers,
        'Content-Length': String(range.end - range.start + 1),
        'Content-Range': `bytes ${range.start}-${range.end}/${size}`
      }
    })
  })
}

