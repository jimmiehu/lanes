import { app, powerMonitor } from 'electron'
import { readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  addStarted,
  cameBack,
  dropStarted,
  keptStarted,
  readStarted,
  type PhoneStarted
} from '../shared/fromPhone'

/**
 * THE THREADS THE IPHONE STARTED, KEPT UNTIL THEY ARE OPENED HERE — and the
 * moments you come back to the Mac, when the window offers them.
 *
 * The rules are in src/shared/fromPhone.ts. Kept in a file of its own beside
 * the state file, written only here: the window's patches never carry it, so
 * no patch made from an older copy can bring back a thread already opened.
 */

const FILE = (): string => join(app.getPath('userData'), 'phone-started.json')

let list: PhoneStarted[] | null = null
/** The one read of the file: two asks at launch share it, and neither overwrites what the other kept. */
let reading: Promise<void> | null = null
/** Writes one at a time, in order: the last one says what the list is. */
let writing: Promise<void> = Promise.resolve()
let tellList: ((l: PhoneStarted[]) => void) | null = null

async function load(): Promise<PhoneStarted[]> {
  reading ??= readFile(FILE(), 'utf8').then(
    (raw) => {
      list ??= readStarted(JSON.parse(raw))
    },
    () => {
      list ??= []
    }
  ).catch(() => {
    list ??= []
  })
  await reading
  return list ?? []
}

function save(next: PhoneStarted[]): void {
  list = next
  const body = JSON.stringify(next)
  writing = writing.then(async () => {
    try {
      const tmp = `${FILE()}.tmp`
      await writeFile(tmp, body, 'utf8')
      await rename(tmp, FILE())
    } catch {
      // Not written is offered again at the next launch, at worst: nothing lost.
    }
  })
  tellList?.(next)
}

/** The list as the window offers it: newest first, the old ones gone. */
export async function phoneStarted(): Promise<PhoneStarted[]> {
  const was = await load()
  const kept = keptStarted(was, Date.now())
  if (kept.length !== was.length) save(kept)
  return kept
}

/** The phone started this thread (link.ts `start`), with these words. */
export async function startedOnPhone(id: string, text: string): Promise<void> {
  const was = await load()
  const next = addStarted(was, id, Date.now(), text)
  if (next.length !== was.length || next.some((x, i) => x.id !== was[i]?.id)) save(next)
}

/**
 * Opened here, or let go: off the list. The window says which threads it
 * visited (every tab a thread opens in adds it), and the card's ✕ lets go of
 * what it offered.
 */
export async function doneOnMac(ids: readonly string[]): Promise<PhoneStarted[]> {
  const was = await load()
  const next = dropStarted(was, ids)
  if (next !== was) save(next)
  return next
}

/** How often the idle clock is read. */
const IDLE_EVERY_MS = 15_000

/**
 * Says to `tell` each time the list changes, and to `back` each time you come
 * back to the Mac: the window focused again after another app had it, the
 * screen unlocked, the Mac woken, or a key or the pointer touched after
 * AWAY_S of nothing (a Mac that kept Lanes in front while you were gone).
 */
export function watchFromPhone(opts: {
  tell: (l: PhoneStarted[]) => void
  back: (why: 'focus' | 'unlock' | 'wake' | 'idle') => void
}): { blurred: () => void; focused: () => void } {
  tellList = opts.tell
  powerMonitor.on('unlock-screen', () => opts.back('unlock'))
  powerMonitor.on('resume', () => opts.back('wake'))
  // macOS: this user's session is the one on screen again (fast user switching).
  powerMonitor.on('user-did-become-active', () => opts.back('unlock'))
  let idle = 0
  const timer = setInterval(() => {
    let now: number
    try {
      now = powerMonitor.getSystemIdleTime()
    } catch {
      return
    }
    if (cameBack(idle, now)) opts.back('idle')
    idle = now
  }, IDLE_EVERY_MS)
  timer.unref()
  // Focus counts as a return only after the window lost it: the first focus at
  // launch is the launch, which the window asks about on its own.
  let away = false
  return {
    blurred: () => {
      away = true
    },
    focused: () => {
      if (!away) return
      away = false
      opts.back('focus')
    }
  }
}
