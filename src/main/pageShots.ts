import { app, BrowserWindow, type WebContents } from 'electron'
import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, stat, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { VAULT } from './config'
import { artifactShown } from './artifacts'
import { artifactPath } from './notes'
import { shotRectOk, type Rect } from '../shared/artifacts'

/**
 * SNAPSHOTS OF THE PAGES YOU KEEP, FOR THE PAGES BAR.
 *
 * Each card in the bar shows the page as it last looked in front of you, so
 * a page is known by its look as well as its name. The window asks for one
 * while a starred page is in front, settled and unhidden (`lanes:pageShot`),
 * naming the page and the part of the window it is drawn in; main takes that
 * part of what the window shows — never anything the page itself could ask
 * for, since a page reaches nothing of the window's — scales it down and keeps
 * it as a JPEG in Lanes' own folder, `page-shots/` beside the state file. They
 * stay on this Mac: nothing is sent anywhere, and a snapshot is only ever of
 * a page of the vault that a frame of the window shows.
 *
 * Named by a hash of the vault and the page's path, so a page of another
 * vault, or a page by the same name later, is never shown another's.
 */

/** How wide a snapshot is kept: twice the bar's card, for a Retina screen. */
const SHOT_W = 560
/** The most kept: the oldest go first. Nine have keys; the rest is room to spare. */
const SHOTS_MAX = 40

const dir = (): string => join(app.getPath('userData'), 'page-shots')
const fileOf = (rel: string): string =>
  join(dir(), `${createHash('sha1').update(`${VAULT}\0${rel}`).digest('hex').slice(0, 24)}.jpg`)

/** One snapshot, as the window shows it: the image, and when it was taken. */
export interface PageShot {
  url: string
  at: number
}

/**
 * The part of the window the page at `path` is drawn in, taken now and kept
 * as that page's snapshot. Null — and nothing kept — for a path that is no
 * artifact a frame of the window shows, a rectangle outside the window, a
 * window that is hidden or not in front (it stops drawing then, and would
 * hand back an old frame), or an empty capture.
 */
export async function takePageShot(sender: WebContents, path: string, rect: unknown, frames: readonly string[]): Promise<PageShot | null> {
  if (typeof path !== 'string' || !artifactShown(path, frames)) return null
  const rel = artifactPath(path)
  if (rel === null) return null
  const win = BrowserWindow.fromWebContents(sender)
  if (!win || win.isDestroyed() || !win.isVisible() || win.isMinimized() || !win.isFocused()) return null
  // Named in the page's own pixels; the window may be zoomed (⌘+), and a
  // capture is measured in the window's.
  const said = (typeof rect === 'object' && rect !== null ? rect : {}) as Partial<Record<keyof Rect, unknown>>
  const zoom = sender.getZoomFactor()
  const px = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * zoom) : NaN)
  const r: Rect = { x: px(said.x), y: px(said.y), w: px(said.w), h: px(said.h) }
  const [w, h] = win.getContentSize()
  if (!shotRectOk(r, w, h)) return null
  let jpeg: Buffer
  try {
    const img = await sender.capturePage({ x: r.x, y: r.y, width: r.w, height: r.h })
    if (img.isEmpty()) return null
    const small = img.getSize().width > SHOT_W ? img.resize({ width: SHOT_W, quality: 'good' }) : img
    jpeg = small.toJPEG(82)
  } catch {
    return null
  }
  try {
    await mkdir(dir(), { recursive: true })
    await writeFile(fileOf(rel), jpeg)
    void prune()
  } catch {
    // Not kept, but still shown until the window closes.
  }
  return { url: `data:image/jpeg;base64,${jpeg.toString('base64')}`, at: Date.now() }
}

/**
 * The snapshots kept of these pages, by path: those that have one. Read from
 * the folder, so a relaunch shows the pages as they last looked.
 */
export async function pageShots(paths: unknown): Promise<Record<string, PageShot>> {
  const out: Record<string, PageShot> = {}
  if (!Array.isArray(paths)) return out
  for (const p of paths.slice(0, SHOTS_MAX)) {
    const rel = typeof p === 'string' ? artifactPath(p) : null
    if (rel === null) continue
    const file = fileOf(rel)
    try {
      const [buf, st] = await Promise.all([readFile(file), stat(file)])
      out[p] = { url: `data:image/jpeg;base64,${buf.toString('base64')}`, at: st.mtimeMs }
    } catch {
      // None yet.
    }
  }
  return out
}

/** The oldest let go once there are more than {@link SHOTS_MAX}. */
async function prune(): Promise<void> {
  const names = (await readdir(dir()).catch(() => [] as string[])).filter((n) => n.endsWith('.jpg'))
  if (names.length <= SHOTS_MAX) return
  const aged = await Promise.all(
    names.map(async (n) => ({ n, t: (await stat(join(dir(), n)).catch(() => null))?.mtimeMs ?? 0 }))
  )
  aged.sort((a, b) => a.t - b.t)
  for (const { n } of aged.slice(0, aged.length - SHOTS_MAX)) await unlink(join(dir(), n)).catch(() => undefined)
}
