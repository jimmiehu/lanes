import { app } from 'electron'
import { randomBytes } from 'node:crypto'
import { lstat, mkdir, readFile, realpath, rename, unlink, writeFile } from 'node:fs/promises'
import { isAbsolute, join, relative } from 'node:path'
import { VAULT } from './config'

/*
 * THE GUIDES LANES KEEPS IN THE FOLDER: rules a thread reads before it writes
 * something only Lanes shows, kept where every thread can read them without a
 * question, the folder it runs in.
 *
 * The first is how to write a phone version of a page (docs/mobile-pages.md).
 * Its words change with the iPhone app, and pasting them into a thread by hand
 * went stale the day they changed. So they ship inside Lanes, beside it in the
 * bundle (electron-builder.yml, `guides/`), and at every launch Lanes writes
 * them to `.lanes/mobile-pages.md` in the folder when what is there differs.
 * Every thread is told to read that file first (`PAGES_PROMPT`,
 * src/shared/artifacts.ts), so a thread reads the rules of the Lanes that runs
 * it: change docs/mobile-pages.md, and the next update brings it to every
 * thread. `.lanes/` is a hidden folder, so the file is no note and no row in
 * the phone's lists. `checks/guides.mjs` holds all of this.
 */

/** Where the guides sit in the folder, for a thread to read. */
export const GUIDES_DIR = '.lanes'

/** Each guide: the file Lanes ships and the name it gets in `.lanes/`. */
export const GUIDES: readonly { shipped: string; name: string }[] = [{ shipped: 'mobile-pages.md', name: 'mobile-pages.md' }]

/** The line above a guide in the folder, so nobody edits a copy Lanes writes over. */
export const GUIDE_HEAD =
  '<!-- Lanes writes this file each time it starts, from the copy that ships with it, so it always matches the Lanes you run. Changes made here are lost. -->\n\n'

/** Where the shipped guides are: beside the bundle in the app, `docs/` in a checkout. */
function shippedDir(): string {
  return app.isPackaged ? join(process.resourcesPath, 'guides') : join(app.getAppPath(), 'docs')
}

/** Whether a path that is there is inside the vault once every link is followed. */
async function inside(p: string): Promise<boolean> {
  const r = relative(await realpath(VAULT), await realpath(p))
  return Boolean(r) && r !== '..' && !r.startsWith('../') && !isAbsolute(r)
}

/**
 * One guide written whole, to a file beside it renamed over it, in a `.lanes`
 * that is the vault's own: a `.lanes` that is a link out of the vault, or a
 * file, writes nothing. Untouched when it already says the same, so a synced
 * folder sees no change at a launch that brings none.
 */
async function place(dir: string, name: string, text: string): Promise<'written' | 'same' | 'refused'> {
  const there = await lstat(dir).catch(() => null)
  if (there && !there.isDirectory()) return 'refused'
  if (!there) await mkdir(dir)
  if (!(await inside(dir))) return 'refused'
  const file = join(dir, name)
  const was = await lstat(file).catch(() => null)
  if (was?.isFile() && (await readFile(file, 'utf8').catch(() => null)) === text) return 'same'
  const work = join(dir, `.${randomBytes(4).toString('hex')}.tmp`)
  try {
    await writeFile(work, text, { flag: 'wx' })
    // A rename puts the file where a link was, never through it.
    await rename(work, file)
  } catch (err) {
    await unlink(work).catch(() => undefined)
    throw err
  }
  return 'written'
}

/**
 * Every guide put in the folder, at launch. Never throws: a folder Lanes
 * cannot write to, or a guide missing from a build, costs that guide and is
 * said in the log, and the launch goes on.
 */
export async function placeGuides(from: string = shippedDir()): Promise<Record<string, 'written' | 'same' | 'refused' | 'failed'>> {
  const out: Record<string, 'written' | 'same' | 'refused' | 'failed'> = {}
  if (!VAULT) return out
  for (const g of GUIDES) {
    try {
      const body = await readFile(join(from, g.shipped), 'utf8')
      out[g.name] = await place(join(VAULT, GUIDES_DIR), g.name, GUIDE_HEAD + body)
    } catch (err) {
      out[g.name] = 'failed'
      console.warn(`lanes: guide ${g.name} not placed: ${(err as Error).message}`)
    }
  }
  return out
}
