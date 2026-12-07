import { app } from 'electron'
import { execFile, spawn } from 'node:child_process'
import { chmodSync, copyFileSync, existsSync, readFileSync, rmSync, watchFile, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { DEV, devEnv } from './dev'
import {
  landedUpdate,
  readyUpdate,
  type Hold,
  type UpdateCheck,
  type UpdateLanded,
  type UpdateState
} from '../shared/update'
import { k, t } from '../shared/i18n.ts'

declare const __BUILD__: string

/*
 * AN UPDATE, OFFERED — never installed under you.
 *
 * `build/follow.sh` builds each commit of the branch it follows and says what
 * is ready in `ready.json`. This reads it — at launch, when the window comes
 * forward, and when the file changes — and tells the window, which says
 * "Update ready" in the status bar with the commits it would bring
 * (shared/update.ts decides which). From there you restart into it; otherwise
 * it goes in when you quit, whenever that is — if it is known to be newer
 * than this app (`since`). One that may be older goes in only when asked for.
 *
 * A restart asked for while a reply is running waits for it to land: quitting
 * kills the CLI, and a build is not worth an answer. So does one asked for
 * while a Guarded question is open, since the relaunch would have neither the
 * question nor main's record of it — and the line says which it waits for,
 * so a question left unanswered is not a restart that never comes for no
 * reason anybody can see. The install itself is
 * build/swap.sh, started detached from a copy outside the bundle, since the
 * bundle is what it replaces; it waits for this process to be gone first.
 *
 * SAID WHILE IT GOES IN, AND AFTER. Quitting with an update, or Restart now,
 * puts the windows away and shows a small panel, "Installing the update"
 * (installing.ts), for as long as the slow part takes: the copy of the new
 * bundle and its check, made by `swap.sh --stage` while this process still
 * runs. Only then does the app go, and the install it leaves behind only
 * renames — so the moment between the app gone and the update in is about a
 * second, not the half minute in which opening Lanes again made the install
 * give up. Before it goes it leaves a note in the follow home
 * (`install.json`): from what, to what, what it brings. The next launch reads
 * it once, against the commit it is and swap.sh's log, and the status bar
 * says "Updated" — or, when it did not go in, why.
 *
 * In development there is no bundle of ours to replace — it is Electron's —
 * so nothing is swapped: a check gives the run its own LANES_FOLLOW_HOME, and
 * what would have been done is written there instead (`swap-plan.json`).
 * Without one, a development run offers nothing.
 */

/** Where follow.sh keeps what it built: its default, or a development run's own. */
const HOME = DEV ? devEnv('LANES_FOLLOW_HOME') : join(homedir(), 'Library/Application Support/lanes-follow')
const READY = HOME ? join(HOME, 'ready.json') : null
/** What an install started says it was, for the next launch to read once. */
const MARK = HOME ? join(HOME, 'install.json') : null
/** swap.sh's log: where it writes it, or a development run's own, in its follow home. */
const LOG = DEV ? (HOME ? join(HOME, 'lanes-update.log') : null) : join(homedir(), 'Library/Logs/lanes-update.log')
/** How long the copy before quitting may take before the app goes anyway, and the install copies for itself. */
const STAGE_FOR = 120_000

/** The bundle this app runs from, which an update replaces. Null in development. */
const BUNDLE = DEV ? null : (/^(.*?\.app)\/Contents\/MacOS\/[^/]+$/.exec(process.execPath)?.[1] ?? null)

interface Hooks {
  tell: (channel: string, payload: unknown) => boolean
  /** What a restart now would cut short, if anything (`Hold`). */
  holding: () => Hold | null
  /**
   * Says the update is going in: the windows put away and the small panel up
   * (installing.ts). Resolves once the panel is on screen, with what takes it
   * down and brings the windows back — for a restart whose install could not
   * be started. Left out (checks/update.mjs), nothing is shown.
   */
  showInstalling?: (reopen: boolean) => Promise<() => void>
}

let hooks: Hooks | null = null
let state: UpdateState | null = null
let waiting: ReturnType<typeof setInterval> | null = null
/** Started already, by a restart or a quit: once is all. */
let swapped = false
/** What the last quit with an update did, read once at launch. */
let landed: UpdateLanded | null = null
/** Between the panel going up and swap.sh started: a second quit waits for it (index.ts). */
let busy = false

function read(): UpdateState | null {
  if (!READY) return null
  let raw: unknown
  try {
    raw = JSON.parse(readFileSync(READY, 'utf8'))
  } catch {
    return null
  }
  const ready = readyUpdate(raw, __BUILD__, existsSync)
  if (!ready) return null
  // What was asked of it carries over while it is the same build.
  const was = state?.commit === ready.commit ? state : null
  return { ...ready, restart: was?.restart ?? null, waitingFor: was?.waitingFor ?? null }
}

function show(next: UpdateState | null): void {
  if (JSON.stringify(next) === JSON.stringify(state)) return
  state = next
  // A newer build replacing the one waited for starts over: the restart was asked of that one.
  if (state?.restart !== 'waiting') stopWaiting()
  hooks?.tell('lanes:update', state)
}

const look = (): void => {
  if (!swapped) show(read())
}

function stopWaiting(): void {
  if (waiting) clearInterval(waiting)
  waiting = null
}

/**
 * The note the last install left (install.json), read once: whether this app
 * is the update it started, or still the app that started it — and then what
 * swap.sh's log says stopped it. Removed once read, so it is said one launch.
 */
function readLanded(): UpdateLanded | null {
  if (!MARK || !existsSync(MARK)) return null
  let raw: unknown = null
  try {
    raw = JSON.parse(readFileSync(MARK, 'utf8'))
  } catch {
    /* unreadable: said as nothing */
  }
  let log = ''
  try {
    if (LOG && existsSync(LOG)) log = readFileSync(LOG, 'utf8').slice(-20_000)
  } catch {
    /* no log to read: it did not go in, for no reason it gave */
  }
  try {
    rmSync(MARK, { force: true })
  } catch {
    /* said once more next launch, at worst */
  }
  return landedUpdate(raw, __BUILD__, log)
}

/** Reads what is ready now, and keeps reading: when the file changes, and when the window comes forward. */
export function startUpdates(h: Hooks): void {
  hooks = h
  if (!READY) return
  landed = readLanded()
  look()
  watchFile(READY, { interval: 10_000 }, look)
  app.on('browser-window-focus', look)
}

export const currentUpdate = (): UpdateState | null => state

/** What the last quit with an update did — said once, at this launch — or null. */
export const updateLanded = (): UpdateLanded | null => landed

/** An install is being prepared: quitting now would leave it half started. */
export const installBusy = (): boolean => busy

/** Restart into the update: now, or as soon as nothing is left that it would cut short. */
export function restartIntoUpdate(): UpdateState | null {
  if (!state || swapped) return state
  show({ ...state, restart: 'waiting' })
  const go = (): void => {
    if (!state || state.restart !== 'waiting') return stopWaiting()
    const held = hooks?.holding() ?? null
    if (held) return show({ ...state, waitingFor: held })
    stopWaiting()
    show({ ...state, restart: 'now', waitingFor: null })
    void install(true).then((went) => {
      if (went) app.quit()
    })
  }
  stopWaiting()
  waiting = setInterval(go, 1000)
  go()
  return state
}

/** Not now after all: the restart waited for is called off, and the update stays ready. */
export function cancelRestart(): UpdateState | null {
  if (state?.restart === 'waiting') {
    stopWaiting()
    show({ ...state, restart: null, waitingFor: null })
  }
  return state
}

/**
 * Quitting with an update ready: it goes in once the app is gone, and is not
 * reopened — when it is known to be newer. One this app cannot place may be
 * older than it, and a quit is not a yes to going back. Resolves when the app
 * may go — the panel shown, the copy made or given up on, the install started
 * — and the quit waits for it (index.ts, `before-quit`).
 */
export function installOnQuit(): Promise<unknown> {
  return state?.since && !swapped ? install(false) : Promise.resolve()
}

/** The note the next launch reads: what this install is from and to, and what it brings. */
function leaveMark(s: UpdateState, reopen: boolean): void {
  if (!MARK) return
  try {
    writeFileSync(MARK, JSON.stringify({ from: __BUILD__, to: s.commit, notes: s.notes, reopen, at: Date.now() }))
  } catch (err) {
    console.error('update: could not leave the install note:', err)
  }
}

/** swap.sh, run from a copy outside the bundle, since the bundle is what it replaces. */
function swapScript(): string {
  const script = join(tmpdir(), `lanes-swap-${process.pid}.sh`)
  copyFileSync(join(process.resourcesPath, 'swap.sh'), script)
  chmodSync(script, 0o755)
  return script
}

/**
 * `swap.sh --stage`: the new bundle copied beside the installed one and
 * checked whole, while this process still runs. The folder it made, or null —
 * not made, or not in time — and then the install copies for itself, as it
 * always did. Like the install: a PATH and a HOME, nothing else of this app's
 * environment (checks/dev-gates.mjs).
 */
function stage(script: string, from: string, to: string): Promise<string | null> {
  return new Promise((resolve) => {
    execFile(
      '/bin/bash',
      [script, from, to, '--stage'],
      { timeout: STAGE_FOR, env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: homedir() } },
      (err, stdout) => {
        const dir = lastLine(String(stdout))
        resolve(!err && dir.startsWith('/') ? dir : null)
      }
    )
  })
}

/**
 * The install: said, prepared, handed to swap.sh. True when it was started
 * and the app may go; false when it could not be, which for a restart means
 * staying open, with the update still ready.
 */
async function install(reopen: boolean): Promise<boolean> {
  if (!state || swapped) return false
  swapped = true
  busy = true
  try {
    return await installing(state, reopen)
  } finally {
    busy = false
  }
}

async function installing(s: UpdateState, reopen: boolean): Promise<boolean> {
  leaveMark(s, reopen)
  if (!BUNDLE) {
    // Written before anything is awaited, so a check reads it the moment the
    // install was asked for; again once the panel has been on screen.
    const plan = (more: object = {}): void => {
      if (HOME) writeFileSync(join(HOME, 'swap-plan.json'), JSON.stringify({ from: s.app, reopen, at: Date.now(), ...more }))
    }
    plan()
    const back = await hooks?.showInstalling?.(reopen).catch(() => undefined)
    if (back) plan({ shown: true })
    // Nothing goes in, so nothing restarts: a restart's panel comes down
    // again and the windows come back. A quit goes on, as it was going to.
    if (reopen) back?.()
    return !reopen
  }
  const back = await hooks?.showInstalling?.(reopen).catch(() => undefined)
  try {
    const script = swapScript()
    const staged = await stage(script, s.app, BUNDLE)
    const args = [script, s.app, BUNDLE, '--wait', String(process.pid)]
    if (staged) args.push('--staged', staged)
    if (reopen) args.push('--reopen')
    // Detached is a session of its own: it outlives this process, which is the point.
    spawn('/bin/bash', args, {
      detached: true,
      stdio: 'ignore',
      // Nothing of this app's environment. swap.sh's LANES_SWAP_* switches —
      // one runs what it names — are for checks/swap.mjs, and like every
      // LANES_* door (dev.ts) they stay shut in the packaged app, the only
      // one that gets this far. checks/dev-gates.mjs holds this to it.
      env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: homedir() }
    }).unref()
    return true
  } catch (err) {
    console.error('update: could not start the install:', err)
    swapped = false
    if (MARK) rmSync(MARK, { force: true })
    back?.()
    if (reopen) show({ ...s, restart: null })
    return false
  }
}

/*
 * CHECK FOR UPDATES — asked for in Settings, and never on its own.
 *
 * follow.sh's `check` fetches the followed branch's upstream — origin/main,
 * for a clone of GitHub — into its own clone, never your checkout, and builds
 * it if it leads on from the branch; that build is then offered like any other
 * (read, above). This runs the copy follow.sh keeps beside its clone, which
 * each pass renews from the branch, and hands back the one line it says. It is
 * the only thing Lanes starts that reaches past this Mac, and only when
 * pressed. Like the swap: a PATH and a HOME, nothing else of this app's
 * environment (checks/dev-gates.mjs). In development the script is the one a
 * check's own LANES_FOLLOW_HOME holds, which stands in for it.
 */
const NOT_FOLLOWING = k(
  'Not following a branch, so there is nothing to update. In your clone of Lanes, `npm run follow -- on main` turns it on.'
)

const lastLine = (text: string): string => text.trim().split('\n').pop()?.trim() ?? ''

export function checkForUpdates(): Promise<UpdateCheck> {
  const script = HOME ? join(HOME, 'follow.sh') : null
  if (!script || !existsSync(script)) return Promise.resolve({ ok: false, said: t(NOT_FOLLOWING) })
  return new Promise((resolve) => {
    execFile(
      '/bin/bash',
      [script, 'check'],
      // A fetch that hangs is not left to hang the button.
      { timeout: 120_000, env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: homedir() } },
      (err, stdout, stderr) => {
        const said = lastLine(String(stdout)) || lastLine(String(stderr))
        resolve({ ok: !err, said: said || (err ? t('The check did not finish.') : t('The check said nothing.')) })
        // What it started building is offered when it is ready; what is ready already, now.
        look()
      }
    )
  })
}
