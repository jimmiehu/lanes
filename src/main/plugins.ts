import { app, BrowserWindow, dialog, protocol, shell } from 'electron'
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { appendFile, lstat, mkdir, readdir, readFile, readlink, rename, stat, writeFile } from 'node:fs/promises'
import { join, relative, resolve, sep } from 'node:path'
import {
  expand,
  MCP_PROTOCOL,
  PLUGIN_ID,
  PLUGIN_SCHEME,
  pluginHeaders,
  readManifest,
  readPluginUrl,
  readRpc,
  readTools,
  RPC,
  SCREEN_MAX,
  SECTION_ID,
  serversOf,
  UI_EXTENSION,
  UI_MIME,
  type PluginInfo,
  type PluginManifest,
  type PluginRitual,
  type RitualStatus,
  type PluginSection,
  type PluginStatus,
  type PluginTool,
  type RpcId,
  type RpcResponse,
  type StdioServer
} from '../shared/plugins'
import { VAULT } from './config'
import { t } from '../shared/i18n.ts'
import { resolveClaude } from './which'
import { devEnv } from './dev'
import { loadState } from './state'
import { describe, nextSlot } from '../shared/schedule'
import type { SavedPrompt, Schedule } from '../shared/types'

/**
 * PLUGINS, RUN. A plugin is a folder the person picked in Settings → Plugins
 * (main's own dialog, never a path the window names), trusted as it was then:
 * its files are hashed when it is added, and a plugin whose files are not the
 * ones trusted runs nothing — not its engine, not its screens, not in a
 * thread — until the person trusts the new version. Removing one forgets it;
 * its folder is never touched.
 *
 * Its engine is the stdio MCP server it declares, started when one of its
 * sections first opens and kept while Lanes runs: a child with a small,
 * named environment, its stderr in a log of its own, restarted after a crash
 * at 5 s, 30 s and 2 min, then left stopped. Lanes speaks MCP to it — and
 * asks nothing of it that MCP Apps does not — and answers its own requests
 * (sampling, elicitation) with "not supported".
 *
 * Its screens are served here, under `lanes-plugin://<plugin>/<section>`:
 * the HTML its engine publishes for the section's `ui://` address, with a
 * policy of Lanes' own that lets it reach nothing at all (shared/plugins.ts).
 */

/** What main keeps of a plugin. The window is told `PluginInfo`, never this. */
interface PluginRecord {
  id: string
  folder: string
  /** SHA-256 of its files, as they were trusted. */
  pin: string
  enabled: boolean
  threads: boolean
  added: number
  /** Each ritual's schedule switch, by ritual id: off until the person turns it on. */
  rituals?: Record<string, { on: boolean; since: number }>
  /** Each section's window of its own, by section id: where it stood, and whether it was open at quit. */
  windows?: Record<string, WindowPlace>
}

/** A section's own window: its bounds on the screen, and whether it stays open across a restart. */
export interface WindowPlace {
  x: number
  y: number
  width: number
  height: number
  open: boolean
}

interface Registry {
  v: 1
  plugins: PluginRecord[]
}

/** Folders a plugin's hash leaves out: what a repo or a run writes beside its files. */
const SKIP = new Set(['.git', '__pycache__', 'node_modules', '.DS_Store', '.venv'])
/** The most files and bytes a plugin may have and still be hashed. */
const FILES_MAX = 4000
const BYTES_MAX = 64 * 1024 * 1024
const LOG_MAX = 1024 * 1024
const CALL_MS = 60_000
const START_MS = 20_000
const RESTARTS = [5_000, 30_000, 120_000]

const dataRoot = (): string => join(app.getPath('userData'), 'plugins')
const registryPath = (): string => join(dataRoot(), 'plugins.json')
const dataOf = (id: string): string => join(dataRoot(), id, 'data')
const logOf = (id: string): string => join(dataRoot(), id, 'engine.log')

let registry: Registry | null = null
let writing: Promise<unknown> = Promise.resolve()

async function load(): Promise<Registry> {
  if (registry) return registry
  try {
    const v = JSON.parse(await readFile(registryPath(), 'utf8')) as Registry
    const plugins = Array.isArray(v?.plugins)
      ? v.plugins.filter(
          (p) =>
            p &&
            typeof p.id === 'string' &&
            PLUGIN_ID.test(p.id) &&
            typeof p.folder === 'string' &&
            typeof p.pin === 'string' &&
            typeof p.enabled === 'boolean'
        )
      : []
    registry = { v: 1, plugins: plugins.map((p) => ({ ...p, threads: p.threads !== false, added: Number(p.added) || 0 })) }
  } catch {
    registry = { v: 1, plugins: [] }
  }
  return registry
}

function save(): Promise<unknown> {
  const doc = JSON.stringify(registry ?? { v: 1, plugins: [] }, null, 1) + '\n'
  writing = writing.then(async () => {
    await mkdir(dataRoot(), { recursive: true })
    const tmp = `${registryPath()}.${randomBytes(4).toString('hex')}.tmp`
    await writeFile(tmp, doc, { mode: 0o600 })
    await rename(tmp, registryPath())
  })
  return writing.catch(() => {})
}

/**
 * A plugin's files as one hash: every file under its folder, by its path and
 * its bytes, in one order — links by where they point, never followed. Null
 * when it is too big to be a plugin, or cannot be read.
 */
export async function hashTree(folder: string): Promise<string | null> {
  const h = createHash('sha256')
  const files: string[] = []
  let bytes = 0
  const walk = async (dir: string): Promise<boolean> => {
    let names: string[]
    try {
      names = (await readdir(dir)).sort()
    } catch {
      return false
    }
    for (const name of names) {
      if (SKIP.has(name)) continue
      const full = join(dir, name)
      const st = await lstat(full).catch(() => null)
      if (!st) return false
      if (st.isDirectory()) {
        if (!(await walk(full))) return false
      } else if (st.isFile() || st.isSymbolicLink()) {
        files.push(full)
        if (files.length > FILES_MAX) return false
      }
    }
    return true
  }
  if (!(await walk(folder))) return null
  for (const full of files) {
    const rel = relative(folder, full).split(sep).join('/')
    const st = await lstat(full)
    if (st.isSymbolicLink()) {
      h.update(`L\0${rel}\0${await readlink(full)}\0`)
      continue
    }
    bytes += st.size
    if (bytes > BYTES_MAX) return null
    h.update(`F\0${rel}\0${st.size}\0`)
    h.update(await readFile(full))
  }
  return h.digest('hex')
}

/** A plugin's manifest and servers, read from its folder now. */
async function readPlugin(folder: string): Promise<{ manifest: PluginManifest; servers: Record<string, StdioServer> } | { why: string }> {
  let raw: string
  try {
    raw = await readFile(join(folder, '.claude-plugin', 'plugin.json'), 'utf8')
  } catch {
    return { why: 'no .claude-plugin/plugin.json in this folder' }
  }
  const read = readManifest(raw)
  if (!read.ok) return { why: read.why }
  const mcp = await readFile(join(folder, '.mcp.json'), 'utf8').catch(() => null)
  return { manifest: read.manifest, servers: serversOf(mcp, read.manifest.inline) }
}

/* ---------- engines ---------- */

type Pending = { resolve: (v: RpcResponse) => void; timer: NodeJS.Timeout }

/**
 * One engine: a plugin's first stdio server, spoken to in newline-delimited
 * JSON-RPC (MCP's stdio transport). Its tools are kept as it lists them, so a
 * screen is held to the ones MCP Apps lets a screen call.
 */
class Engine {
  child: ChildProcessWithoutNullStreams | null = null
  status: PluginStatus = 'stopped'
  error: string | null = null
  tools: PluginTool[] = []
  private ready: Promise<boolean> | null = null
  private pending = new Map<RpcId, Pending>()
  private next = 1
  private buf = ''
  private crashes = 0
  private restartTimer: NodeJS.Timeout | null = null
  private stopping = false

  constructor(
    readonly id: string,
    readonly folder: string,
    readonly server: StdioServer,
    private readonly onNotify: (method: string, params: unknown) => void,
    private readonly onStatus: () => void
  ) {}

  /** Started and initialized, or why not. Asked again, it waits for the same start. */
  start(): Promise<boolean> {
    if (this.status === 'running' && this.child) return Promise.resolve(true)
    if (this.ready) return this.ready
    this.ready = this.boot().finally(() => {
      this.ready = null
    })
    return this.ready
  }

  private set(status: PluginStatus, error: string | null = null): void {
    this.status = status
    this.error = error
    this.onStatus()
  }

  private async boot(): Promise<boolean> {
    this.stopping = false
    const vars = { CLAUDE_PLUGIN_ROOT: this.folder, CLAUDE_PLUGIN_DATA: dataOf(this.id), CLAUDE_PROJECT_DIR: VAULT }
    const command = expand(this.server.command, vars)
    const args = this.server.args.map((a) => expand(a, vars))
    const env: Record<string, string> = {}
    for (const [k, v] of Object.entries(this.server.env)) {
      const x = expand(v, vars)
      if (x === null) {
        this.set('failed', `its server asks for a setting Lanes does not have yet (${k})`)
        return false
      }
      env[k] = x
    }
    if (command === null || args.some((a) => a === null)) {
      this.set('failed', 'its server asks for a setting Lanes does not have yet')
      return false
    }
    await mkdir(dataOf(this.id), { recursive: true }).catch(() => {})
    this.set('starting')
    const base: Record<string, string> = { PATH: resolveClaude().path }
    for (const k of ['HOME', 'LANG', 'TMPDIR', 'USER', 'LOGNAME']) if (process.env[k]) base[k] = process.env[k] as string
    let child: ChildProcessWithoutNullStreams
    try {
      child = spawn(command, args as string[], {
        cwd: this.folder,
        stdio: ['pipe', 'pipe', 'pipe'],
        env: { ...base, ...env, ...vars, LANES_VAULT: VAULT, LANES_PLUGIN: this.id }
      })
    } catch (e) {
      this.set('failed', `could not start: ${String(e)}`)
      return false
    }
    this.child = child
    this.buf = ''
    child.stdin.on('error', () => {})
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => this.heard(chunk))
    child.stderr.on('data', (chunk: Buffer) => void this.log(chunk.toString('utf8')))
    child.on('error', (err) => {
      if (this.child === child) void this.log(`could not start: ${err.message}\n`)
    })
    child.on('exit', (code, signal) => this.exited(child, code, signal))
    void this.log(`--- started ${new Date().toISOString()}: ${command} ${(args as string[]).join(' ')}\n`)
    const init = await this.request('initialize', {
      protocolVersion: MCP_PROTOCOL,
      capabilities: { extensions: { [UI_EXTENSION]: { mimeTypes: [UI_MIME] } } },
      clientInfo: { name: 'Lanes', version: app.getVersion() }
    }, START_MS)
    if (init.error || this.child !== child) {
      if (this.child === child) {
        this.stop()
        this.set('failed', `did not start: ${init.error?.message ?? 'no answer'}`)
      }
      return false
    }
    this.notify('notifications/initialized', {})
    const tools = await this.request('tools/list', {}, START_MS)
    this.tools = tools.error ? [] : readTools(tools.result)
    this.crashes = 0
    this.set('running')
    return true
  }

  private heard(chunk: string): void {
    this.buf += chunk
    if (this.buf.length > 64 * 1024 * 1024) {
      void this.log('an answer longer than 64 MiB: stopped\n')
      this.stop()
      return
    }
    let nl: number
    while ((nl = this.buf.indexOf('\n')) >= 0) {
      const line = this.buf.slice(0, nl).trim()
      this.buf = this.buf.slice(nl + 1)
      if (!line) continue
      let v: unknown
      try {
        v = JSON.parse(line)
      } catch {
        void this.log(`not JSON on stdout: ${line.slice(0, 200)}\n`)
        continue
      }
      const m = readRpc(v)
      if (!m) continue
      if ('method' in m && 'id' in m) {
        // The engine asks something of Lanes: roots is the vault; nothing else is offered.
        if (m.method === 'roots/list') this.send({ jsonrpc: '2.0', id: m.id, result: { roots: [{ uri: `file://${VAULT}`, name: 'vault' }] } })
        else if (m.method === 'ping') this.send({ jsonrpc: '2.0', id: m.id, result: {} })
        else this.send({ jsonrpc: '2.0', id: m.id, error: { code: RPC.noMethod, message: 'Lanes does not offer this' } })
      } else if ('method' in m) {
        if (m.method === 'notifications/tools/list_changed') void this.relist()
        this.onNotify(m.method, m.params)
      } else {
        const p = this.pending.get(m.id)
        if (p) {
          clearTimeout(p.timer)
          this.pending.delete(m.id)
          p.resolve(m)
        }
      }
    }
  }

  private async relist(): Promise<void> {
    const r = await this.request('tools/list', {})
    if (!r.error) this.tools = readTools(r.result)
  }

  private send(msg: object): void {
    const c = this.child
    if (!c || c.stdin.destroyed) return
    c.stdin.write(`${JSON.stringify(msg)}\n`)
  }

  notify(method: string, params: unknown): void {
    this.send({ jsonrpc: '2.0', method, params })
  }

  request(method: string, params: unknown, ms = CALL_MS): Promise<RpcResponse> {
    const id = this.next++
    return new Promise((resolve) => {
      if (!this.child) {
        resolve({ jsonrpc: '2.0', id, error: { code: RPC.internal, message: 'the engine is not running' } })
        return
      }
      const timer = setTimeout(() => {
        this.pending.delete(id)
        resolve({ jsonrpc: '2.0', id, error: { code: RPC.internal, message: 'the engine did not answer in time' } })
      }, ms)
      this.pending.set(id, { resolve, timer })
      this.send({ jsonrpc: '2.0', id, method, params })
    })
  }

  private exited(child: ChildProcessWithoutNullStreams, code: number | null, signal: NodeJS.Signals | null): void {
    if (this.child !== child) return
    this.child = null
    for (const [id, p] of this.pending) {
      clearTimeout(p.timer)
      p.resolve({ jsonrpc: '2.0', id, error: { code: RPC.internal, message: 'the engine stopped' } })
    }
    this.pending.clear()
    void this.log(`--- stopped ${new Date().toISOString()}: ${signal ?? `exit ${code}`}\n`)
    if (this.stopping) {
      this.set('stopped')
      return
    }
    const wait = RESTARTS[this.crashes]
    this.crashes++
    if (wait === undefined) {
      this.set('failed', 'it stopped three times in a row; see its log')
      return
    }
    this.set('starting', `it stopped (${signal ?? `exit ${code}`}); starting again`)
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null
      void this.start()
    }, wait)
  }

  stop(): void {
    this.stopping = true
    if (this.restartTimer) clearTimeout(this.restartTimer)
    this.restartTimer = null
    const c = this.child
    if (!c) {
      if (this.status !== 'failed') this.set('stopped')
      return
    }
    c.stdin.end()
    const term = setTimeout(() => c.kill('SIGTERM'), 1000)
    const kill = setTimeout(() => c.kill('SIGKILL'), 5000)
    c.once('exit', () => {
      clearTimeout(term)
      clearTimeout(kill)
    })
  }

  private async log(text: string): Promise<void> {
    const path = logOf(this.id)
    try {
      await mkdir(join(dataRoot(), this.id), { recursive: true })
      const st = await stat(path).catch(() => null)
      if (st && st.size > LOG_MAX) await rename(path, `${path}.old`).catch(() => {})
      await appendFile(path, text.length > 16_384 ? `${text.slice(0, 16_384)}…\n` : text, { mode: 0o600 })
    } catch {
      /* a log that cannot be written is no reason to stop */
    }
  }
}

const engines = new Map<string, Engine>()

/** Who hears what the plugins say: the window. */
let tell: ((channel: string, payload: unknown) => void) | null = null

function changed(): void {
  void pluginList().then((list) => tell?.('lanes:plugins', list))
  void threadPluginDirs().then((d) => {
    dirsCache = d
  })
}

/* ---------- what the window asks ---------- */

/** Every plugin, as the window is told it: with how it stands now. */
export async function pluginList(): Promise<PluginInfo[]> {
  const reg = await load()
  const out: PluginInfo[] = []
  for (const r of reg.plugins) {
    const read = await readPlugin(r.folder)
    const eng = engines.get(r.id)
    let status: PluginStatus
    let error: string | null = null
    if ('why' in read) {
      status = 'broken'
      error = read.why
    } else if (!r.enabled) status = 'off'
    else if (eng) {
      status = eng.status
      error = eng.error
    } else status = (await trusted(r)) ? 'stopped' : 'changed'
    out.push({
      id: r.id,
      name: 'why' in read ? r.id : read.manifest.displayName,
      version: 'why' in read ? '' : read.manifest.version,
      description: 'why' in read ? '' : read.manifest.description,
      folder: r.folder,
      enabled: r.enabled,
      threads: r.threads,
      status,
      error,
      sections: 'why' in read ? [] : read.manifest.sections,
      rituals: 'why' in read ? [] : read.manifest.rituals,
      servers: 'why' in read ? [] : Object.keys(read.servers)
    })
  }
  return out
}

async function trusted(r: PluginRecord): Promise<boolean> {
  return (await hashTree(r.folder)) === r.pin
}

/** Settings → Plugins → Add from folder…: main's own dialog picks it, and it is trusted as it is now. */
export async function pluginAdd(win: BrowserWindow | null): Promise<{ ok: true; id: string } | { ok: false; why: string } | null> {
  const opts = { title: t('Add a plugin'), buttonLabel: t('Add plugin'), properties: ['openDirectory' as const] }
  const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
  if (res.canceled || !res.filePaths[0]) return null
  return addFolder(res.filePaths[0])
}

/** A folder added as a plugin: read, hashed, kept. Also the checks' door (LANES_PLUGIN_FOLDER). */
export async function addFolder(folder: string): Promise<{ ok: true; id: string } | { ok: false; why: string }> {
  const read = await readPlugin(folder)
  if ('why' in read) return { ok: false, why: read.why }
  const reg = await load()
  const id = read.manifest.name
  if (reg.plugins.some((p) => p.id === id)) return { ok: false, why: `a plugin named ${id} is already added` }
  const pin = await hashTree(folder)
  if (!pin) return { ok: false, why: 'the folder is too big to be a plugin, or could not be read' }
  reg.plugins.push({ id, folder, pin, enabled: true, threads: true, added: Date.now() })
  await save()
  changed()
  return { ok: true, id }
}

export async function pluginSet(id: string, patch: { enabled?: unknown; threads?: unknown }): Promise<boolean> {
  const reg = await load()
  const r = reg.plugins.find((p) => p.id === id)
  if (!r) return false
  if (typeof patch.enabled === 'boolean') {
    r.enabled = patch.enabled
    if (!r.enabled) stopEngine(id)
  }
  if (typeof patch.threads === 'boolean') r.threads = patch.threads
  await save()
  changed()
  return true
}

/** Trust a plugin's files as they are now — asked of the person in main's own dialog, never taken from the window. */
export async function pluginTrust(id: string, win: BrowserWindow | null): Promise<boolean> {
  const reg = await load()
  const r = reg.plugins.find((p) => p.id === id)
  if (!r) return false
  const opts = {
    type: 'question' as const,
    message: t('Trust the plugin “{id}” as it is now?', { id }),
    detail: t('Its files in {folder} changed since you added or last trusted it. Trusted, its engine and screens run again, and threads load it.', { folder: r.folder }),
    buttons: [t('Trust this version'), t('Cancel')],
    defaultId: 1,
    cancelId: 1,
    noLink: true
  }
  const { response } = win ? await dialog.showMessageBox(win, opts) : await dialog.showMessageBox(opts)
  if (response !== 0) return false
  const pin = await hashTree(r.folder)
  if (!pin) return false
  stopEngine(id)
  r.pin = pin
  await save()
  changed()
  return true
}

export async function pluginRemove(id: string, win: BrowserWindow | null): Promise<boolean> {
  const reg = await load()
  const r = reg.plugins.find((p) => p.id === id)
  if (!r) return false
  const opts = {
    type: 'question' as const,
    message: t('Remove the plugin “{id}”?', { id }),
    detail: t('Lanes forgets it. Its folder stays as it is.'),
    buttons: [t('Remove'), t('Cancel')],
    defaultId: 1,
    cancelId: 1,
    noLink: true
  }
  const { response } = win ? await dialog.showMessageBox(win, opts) : await dialog.showMessageBox(opts)
  if (response !== 0) return false
  stopEngine(id)
  reg.plugins = reg.plugins.filter((p) => p.id !== id)
  await save()
  changed()
  return true
}

/** A plugin's engine log, opened as text in the Mac's text editor. */
export async function pluginLog(id: string): Promise<boolean> {
  if (!PLUGIN_ID.test(id)) return false
  const path = logOf(id)
  if (!(await stat(path).catch(() => null))) return false
  return (await shell.openPath(path)) === ''
}

function stopEngine(id: string): void {
  const e = engines.get(id)
  if (!e) return
  engines.delete(id)
  e.stop()
}

/** Every engine stopped: Lanes is quitting. */
export function stopAllPlugins(): void {
  for (const id of [...engines.keys()]) stopEngine(id)
}

/**
 * A plugin's engine, running — started now if it is not — or why not: a
 * plugin that is off, changed, broken or has no server runs nothing.
 */
async function engineFor(id: string): Promise<Engine | string> {
  const reg = await load()
  const r = reg.plugins.find((p) => p.id === id)
  if (!r) return 'no such plugin'
  if (!r.enabled) return 'the plugin is switched off'
  let e = engines.get(id)
  if (!e) {
    if (!(await trusted(r))) return 'the plugin changed since you trusted it (Settings → Plugins)'
    const read = await readPlugin(r.folder)
    if ('why' in read) return read.why
    const first = Object.values(read.servers)[0]
    if (!first) return 'the plugin declares no server Lanes can run'
    e = new Engine(
      id,
      r.folder,
      first,
      (method, params) => tell?.('lanes:pluginNote', { plugin: id, method, params }),
      changed
    )
    engines.set(id, e)
  }
  if (!(await e.start())) return e.error ?? 'its engine did not start'
  return e
}

/** A section of a plugin, read from its manifest now. */
async function sectionOf(plugin: string, section: string): Promise<PluginSection | null> {
  const reg = await load()
  const r = reg.plugins.find((p) => p.id === plugin)
  if (!r) return null
  const read = await readPlugin(r.folder)
  return 'why' in read ? null : (read.manifest.sections.find((s) => s.id === section) ?? null)
}

/**
 * What a screen asks of its engine, through the window: `tools/call` for a
 * tool its engine lets a screen call (visibility "app"), or `resources/read`.
 * Nothing else is passed on; the answer is the engine's, as JSON-RPC.
 */
export async function pluginCall(plugin: string, method: string, params: unknown): Promise<{ result?: unknown; error?: { code: number; message: string } }> {
  if (!PLUGIN_ID.test(plugin)) return { error: { code: RPC.invalid, message: 'no such plugin' } }
  if (method !== 'tools/call' && method !== 'resources/read') return { error: { code: RPC.noMethod, message: 'not offered' } }
  const e = await engineFor(plugin)
  if (typeof e === 'string') return { error: { code: RPC.denied, message: e } }
  if (method === 'tools/call') {
    const name = typeof params === 'object' && params !== null ? (params as { name?: unknown }).name : undefined
    const tool = e.tools.find((t) => t.name === name)
    if (!tool) return { error: { code: RPC.badParams, message: 'no such tool' } }
    if (!tool.app) return { error: { code: RPC.denied, message: 'this tool is not for screens' } }
  }
  const r = await e.request(method, params)
  return r.error ? { error: { code: r.error.code, message: r.error.message } } : { result: r.result }
}

/** The folders threads load (`--plugin-dir`): every plugin that is on, trusted, and loaded into threads. */
export async function threadPluginDirs(): Promise<string[]> {
  const reg = await load()
  const out: string[] = []
  for (const r of reg.plugins) if (r.enabled && r.threads && (await trusted(r))) out.push(r.folder)
  return out
}

/** The same, as it was last asked — for the CLI's spawn, which cannot wait. */
let dirsCache: string[] = []
export function pluginDirsNow(): string[] {
  void threadPluginDirs().then((d) => {
    dirsCache = d
  })
  return dirsCache
}

/** What a resources/read answer holds for a screen: its HTML, or null. */
function screenOf(v: unknown, uri: string): string | null {
  const list = typeof v === 'object' && v !== null && Array.isArray((v as { contents?: unknown }).contents) ? (v as { contents: unknown[] }).contents : []
  for (const c of list) {
    if (typeof c !== 'object' || c === null) continue
    const x = c as { uri?: unknown; mimeType?: unknown; text?: unknown; blob?: unknown }
    if (x.uri !== uri) continue
    const mime = typeof x.mimeType === 'string' ? x.mimeType.toLowerCase().replace(/\s+/g, '') : ''
    if (mime && !mime.startsWith('text/html')) return null
    if (typeof x.text === 'string') return x.text.length <= SCREEN_MAX ? x.text : null
    if (typeof x.blob === 'string' && x.blob.length <= (SCREEN_MAX * 4) / 3 + 4) return Buffer.from(x.blob, 'base64').toString('utf8')
  }
  return null
}

const page = (title: string, words: string): string =>
  `<!doctype html><meta charset="utf-8"><title>${title}</title><body style="font:13px -apple-system,sans-serif;color:#5F5E5A;padding:40px">${words
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')}</body>`

/**
 * Answers the scheme: a section's screen, from its engine, under Lanes'
 * policy. A screen that cannot be had is a short page saying why — never
 * anything from elsewhere.
 */
/* ---------- rituals: a plugin's prompts, run by the scheduler ---------- */

/** The scheduler's door, handed over by index.ts once it runs. */
let runner: ((prompt: SavedPrompt) => Promise<boolean>) | null = null
export function setRitualRunner(run: (prompt: SavedPrompt) => Promise<boolean>): void {
  runner = run
}

/** A ritual's run, kept among the runs as a prompt's is: `plugin:<plugin>/<ritual>`. */
export const ritualRunId = (plugin: string, ritual: string): string => `plugin:${plugin}/${ritual}`

function scheduleOf(r: PluginRecord, rit: PluginRitual): Schedule | null {
  if (!rit.schedule) return null
  const set = r.rituals?.[rit.id]
  return { ...rit.schedule, on: Boolean(set?.on), since: set?.since ?? 0 }
}

function promptOf(r: PluginRecord, manifest: PluginManifest, rit: PluginRitual): SavedPrompt {
  return { id: ritualRunId(r.id, rit.id), name: `${manifest.displayName} · ${rit.title}`, text: rit.prompt, schedule: scheduleOf(r, rit) }
}

/** A plugin on and trusted, read — or null. */
async function usablePlugin(id: string): Promise<{ r: PluginRecord; manifest: PluginManifest } | null> {
  const r = (await load()).plugins.find((p) => p.id === id)
  if (!r || !r.enabled) return null
  const read = await readPlugin(r.folder)
  if ('why' in read || !(await trusted(r))) return null
  return { r, manifest: read.manifest }
}

/** Every ritual switched on to a schedule, as prompts for the scheduler (asked every thirty seconds: only plugins with one on are read). */
export async function ritualPrompts(): Promise<SavedPrompt[]> {
  const out: SavedPrompt[] = []
  for (const r of (await load()).plugins) {
    if (!r.enabled || !Object.values(r.rituals ?? {}).some((x) => x?.on)) continue
    const got = await usablePlugin(r.id)
    if (!got) continue
    for (const rit of got.manifest.rituals) if (r.rituals?.[rit.id]?.on && rit.schedule) out.push(promptOf(r, got.manifest, rit))
  }
  return out
}

/** How each of a plugin's rituals stands, for its screen. */
export async function pluginRituals(id: string): Promise<RitualStatus[]> {
  const got = await usablePlugin(id)
  if (!got) return []
  const st = await loadState()
  const now = Date.now()
  return got.manifest.rituals.map((rit) => {
    const run = st.runs[ritualRunId(id, rit.id)]
    const sched = scheduleOf(got.r, rit)
    return {
      id: rit.id,
      title: rit.title,
      minutes: rit.minutes,
      state: run ? run.outcome : 'idle',
      at: run?.at ?? null,
      finishedAt: run?.finishedAt ?? null,
      note: run?.note ?? null,
      thread: run?.sessionId ?? null,
      schedule: sched ? { on: sched.on, says: describe(sched), next: sched.on ? nextSlot(sched, now) : null } : null
    }
  })
}

/** Its screen told how its rituals stand, as an MCP notification of Lanes' own. */
async function ritualsChanged(id: string): Promise<void> {
  tell?.('lanes:pluginNote', { plugin: id, method: 'notifications/lanes/rituals', params: { rituals: await pluginRituals(id) } })
}

/** A run's record moved: if it is a ritual's, its plugin's screen is told. */
export function ritualRunChanged(promptId: string): void {
  const m = /^plugin:([a-z0-9-]+)\//.exec(promptId)
  if (m) void ritualsChanged(m[1])
}

/** A ritual run now, by hand, from its screen. */
export async function pluginRitualRun(id: string, ritual: string): Promise<{ ok: true } | { ok: false; why: string }> {
  const got = await usablePlugin(id)
  const rit = got?.manifest.rituals.find((x) => x.id === ritual)
  if (!got || !rit) return { ok: false, why: 'no such ritual' }
  if (!runner) return { ok: false, why: 'not ready' }
  const run = (await loadState()).runs[ritualRunId(id, ritual)]
  if (run?.outcome === 'running' || run?.outcome === 'asked') return { ok: false, why: 'it is running' }
  return (await runner(promptOf(got.r, got.manifest, rit))) ? { ok: true } : { ok: false, why: 'it is running' }
}

/** A ritual's schedule switched on or off, from its screen. Switched on, a slot already gone today is not owed. */
export async function pluginRitualSchedule(id: string, ritual: string, on: boolean): Promise<boolean> {
  const got = await usablePlugin(id)
  const rit = got?.manifest.rituals.find((x) => x.id === ritual)
  if (!got || !rit?.schedule) return false
  got.r.rituals = { ...(got.r.rituals ?? {}), [ritual]: { on, since: Date.now() } }
  await save()
  void ritualsChanged(id)
  changed()
  return true
}

/* ---------- a section in a window of its own ---------- */

const placeOk = (v: unknown): v is WindowPlace => {
  const w = v as WindowPlace
  return (
    typeof w === 'object' &&
    w !== null &&
    [w.x, w.y, w.width, w.height].every((n) => typeof n === 'number' && Number.isFinite(n)) &&
    w.width >= 200 &&
    w.height >= 200 &&
    typeof w.open === 'boolean'
  )
}

/** Where a section's window stood last, or null. */
export async function windowPlace(plugin: string, section: string): Promise<WindowPlace | null> {
  const r = (await load()).plugins.find((p) => p.id === plugin)
  const w = r?.windows?.[section]
  return placeOk(w) ? w : null
}

/** A section's window moved, sized, opened or closed: kept for the next time. */
export async function setWindowPlace(plugin: string, section: string, place: WindowPlace): Promise<void> {
  const r = (await load()).plugins.find((p) => p.id === plugin)
  if (!r || !SECTION_ID.test(section) || !placeOk(place)) return
  r.windows = { ...(r.windows ?? {}), [section]: place }
  await save()
}

/** A section a window may show: of a plugin that is on and trusted, with that section — and its title. */
export async function windowSection(plugin: string, section: string): Promise<{ title: string; name: string } | null> {
  if (!PLUGIN_ID.test(plugin) || !SECTION_ID.test(section)) return null
  const got = await usablePlugin(plugin)
  const sec = got?.manifest.sections.find((s) => s.id === section)
  return got && sec ? { title: sec.title, name: got.manifest.displayName } : null
}

/** The sections whose windows were open when Lanes quit, to open again. */
export async function windowsOpenAtQuit(): Promise<Array<{ plugin: string; section: string }>> {
  const out: Array<{ plugin: string; section: string }> = []
  for (const r of (await load()).plugins) {
    for (const [section, w] of Object.entries(r.windows ?? {})) {
      if (placeOk(w) && w.open && (await windowSection(r.id, section))) out.push({ plugin: r.id, section })
    }
  }
  return out
}

export function servePlugins(send: (channel: string, payload: unknown) => void): void {
  tell = send
  void threadPluginDirs().then((d) => {
    dirsCache = d
  })
  protocol.handle(PLUGIN_SCHEME, async (req) => {
    const at = readPluginUrl(req.url)
    if (!at) return new Response(null, { status: 404 })
    const sec = await sectionOf(at.plugin, at.section)
    if (!sec) return new Response(page('Lanes', 'This plugin has no such section.'), { headers: pluginHeaders() })
    const e = await engineFor(at.plugin)
    if (typeof e === 'string') return new Response(page('Lanes', `This section cannot open: ${e}.`), { headers: pluginHeaders() })
    const r = await e.request('resources/read', { uri: sec.screen })
    const html = r.error ? null : screenOf(r.result, sec.screen)
    if (html === null) return new Response(page('Lanes', `The plugin did not give its screen (${sec.screen}).`), { headers: pluginHeaders() })
    return new Response(html, { headers: pluginHeaders() })
  })
  // The checks' door: a folder added at start, so a check needs no dialog.
  const door = devEnv('LANES_PLUGIN_FOLDER')
  if (door) void addFolder(resolve(door)).then(() => changed())
}
