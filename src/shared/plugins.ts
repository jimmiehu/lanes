/**
 * PLUGINS: WHAT A PLUGIN IS, READ WITHOUT RUNNING ANYTHING.
 *
 * A Lanes plugin is a Claude Code plugin — a folder with
 * `.claude-plugin/plugin.json`, the MCP servers it declares (`.mcp.json`, or
 * `mcpServers` in the manifest), and its skills — whose screens are MCP Apps:
 * `ui://` resources its own server publishes, drawn by Lanes in a sealed frame
 * and talking to Lanes in JSON-RPC 2.0 over postMessage
 * (io.modelcontextprotocol/ui, the spec of 2026-01-26). Nothing here is Lanes'
 * own invention but the few words Lanes needs about where a screen goes, which
 * live in `metadata.lanes` — the manifest's free field, which Claude Code
 * leaves alone.
 *
 * Everything in this module is pure: main reads the files and runs the
 * servers (src/main/plugins.ts); the window draws the screens and speaks for
 * Lanes to them (PluginPane.tsx). Both hold a plugin's words to what is read
 * here, and no further.
 */

import { EVERY_MIN, readTime } from './schedule.ts'

/** The scheme a plugin's screen is served under, by main and nowhere else. */
export const PLUGIN_SCHEME = 'lanes-plugin'

/** The MCP Apps extension, as Lanes says it supports it. */
export const UI_EXTENSION = 'io.modelcontextprotocol/ui'
export const UI_MIME = 'text/html;profile=mcp-app'
/** The MCP Apps protocol version Lanes speaks to a screen. */
export const APPS_PROTOCOL = '2026-01-26'
/** The MCP protocol version Lanes asks an engine for. */
export const MCP_PROTOCOL = '2025-06-18'

/** A plugin's name, as Claude Code wants it: kebab-case. It names its folder of data and its screens' host. */
export const PLUGIN_ID = /^[a-z0-9][a-z0-9-]{0,62}[a-z0-9]$|^[a-z0-9]$/
/** A section's id inside its plugin. */
export const SECTION_ID = /^[a-z0-9][a-z0-9-]{0,31}$/
/** A screen: a `ui://` address, plain characters only. */
export const SCREEN_URI = /^ui:\/\/[A-Za-z0-9._~-]+(?:\/[A-Za-z0-9._~-]+)*$/
/** The keys a section may take. ⌥0 to ⌥6 are Lanes' own. */
export const SECTION_KEYS = ['⌥7', '⌥8', '⌥9'] as const
export type SectionKey = (typeof SECTION_KEYS)[number]

/** The most a manifest or server list may weigh before it is read. */
export const MANIFEST_MAX = 256 * 1024
/** The most a screen may weigh. */
export const SCREEN_MAX = 8 * 1024 * 1024

/** A place a plugin's screen goes in Lanes: a tab of its own, with a title and maybe a key. */
export interface PluginSection {
  id: string
  title: string
  key: SectionKey | null
  screen: string
}

/**
 * A RITUAL: something a plugin asks Lanes to run in a thread of its own —
 * Next's pulse and morning run. Run from its screen (`lanes/ritual-run`, after
 * a press there), or by itself on the schedule it names, once the person
 * switches that on. It is a saved prompt the plugin brings: the same run, the
 * same thread, the same safety as a prompt run from Settings → Prompts.
 */
export interface PluginRitual {
  id: string
  title: string
  /** What its thread is sent: a skill's command (`/pulse`) or words. */
  prompt: string
  /** About how long a run takes, in minutes, for a screen to show how far along it is. */
  minutes: number | null
  /** When it runs by itself once switched on; null for by hand only. */
  schedule: { days: number[]; time: string; every?: number; until?: string } | null
}

/** How a ritual stands, as a screen is told it (`lanes/rituals`, `notifications/lanes/rituals`). */
export interface RitualStatus {
  id: string
  title: string
  minutes: number | null
  /** idle: it has not run. Else its last run's outcome. */
  state: 'idle' | 'running' | 'asked' | 'done' | 'error' | 'limit'
  at: number | null
  finishedAt: number | null
  /** What stopped it, in words, where something did. */
  note: string | null
  /** Its last run's thread, for `lanes/ritual-open`. */
  thread: string | null
  /** Its schedule, as the person set it: null for a ritual with none. */
  schedule: { on: boolean; says: string; next: number | null } | null
}

/** What a section's own window wears of the app (main/pluginWindows.ts): its look, as Settings has it. */
export interface PluginWindowLook {
  theme: 'dark' | 'light' | 'auto'
  textScale: number
  measure: number
  highlight: 'yellow' | 'green' | 'blue' | 'pink' | 'purple' | 'grey'
  lang: 'en' | 'de'
  /** The skin, so a section's own window is drawn like the app. */
  skin?: 'classic' | 'paper'
}

/** A server Lanes can run: a local program spoken to over stdin and stdout. */
export interface StdioServer {
  command: string
  args: string[]
  env: Record<string, string>
}

/** What Lanes reads from a plugin's manifest. */
export interface PluginManifest {
  name: string
  displayName: string
  version: string
  description: string
  sections: PluginSection[]
  rituals: PluginRitual[]
  /** Servers named in the manifest itself; `.mcp.json` is merged in by `serversOf`. */
  inline: unknown
}

/** How a plugin stands, for Settings and its sections. */
export type PluginStatus =
  | 'off' // switched off
  | 'changed' // its files are not the ones trusted
  | 'broken' // its manifest does not read
  | 'stopped' // on, trusted, its engine not running (it starts when a section opens)
  | 'starting'
  | 'running'
  | 'failed' // its engine stopped and will not be restarted

/** A plugin as the window is told of it. Main's own record says more (`PluginRecord`). */
export interface PluginInfo {
  id: string
  name: string
  version: string
  description: string
  folder: string
  enabled: boolean
  /** Whether Lanes loads it into threads (`--plugin-dir`). */
  threads: boolean
  status: PluginStatus
  /** Why it is broken or failed, in words. */
  error: string | null
  sections: PluginSection[]
  rituals: PluginRitual[]
  servers: string[]
}

/** A section's address in a tab: `<plugin>/<section>`. */
export function sectionTabId(plugin: string, section: string): string {
  return `${plugin}/${section}`
}

/** A tab's id read back as a plugin and a section, or null. */
export function readSectionTabId(id: string): { plugin: string; section: string } | null {
  const cut = id.indexOf('/')
  if (cut < 1) return null
  const plugin = id.slice(0, cut)
  const section = id.slice(cut + 1)
  return PLUGIN_ID.test(plugin) && SECTION_ID.test(section) ? { plugin, section } : null
}

/** Where a section's screen is loaded from: main's own scheme, the plugin as host. */
export function pluginUrl(plugin: string, section: string): string {
  return `${PLUGIN_SCHEME}://${plugin}/${section}`
}

/** A screen's address read back, or null for anything that is not one. */
export function readPluginUrl(url: string): { plugin: string; section: string } | null {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return null
  }
  // `?r=<n>` is the window's reload, and nothing else rides along.
  if (u.protocol !== `${PLUGIN_SCHEME}:` || (u.search && !/^\?r=\d{1,9}$/.test(u.search)) || u.hash || u.username || u.password || u.port) return null
  const section = u.pathname.replace(/^\//, '')
  return PLUGIN_ID.test(u.hostname) && SECTION_ID.test(section) ? { plugin: u.hostname, section } : null
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f‎‏‪-‮⁦-⁩]/g, ' ').trim().slice(0, max) : '')

/**
 * A manifest, read: its name (which must be kebab-case: it names the
 * plugin's data folder and its screens' host), the words Settings shows, and
 * the sections `metadata.lanes.sections` asks for. A section that does not
 * read is left out, not the plugin; a key Lanes keeps for itself is dropped,
 * and so is a key a section before it took.
 */
export function readManifest(raw: string): { ok: true; manifest: PluginManifest } | { ok: false; why: string } {
  if (raw.length > MANIFEST_MAX) return { ok: false, why: 'plugin.json is too large' }
  let v: unknown
  try {
    v = JSON.parse(raw)
  } catch {
    return { ok: false, why: 'plugin.json is not JSON' }
  }
  if (!isRecord(v)) return { ok: false, why: 'plugin.json is not an object' }
  const name = typeof v.name === 'string' ? v.name : ''
  if (!PLUGIN_ID.test(name)) return { ok: false, why: 'its name is not kebab-case (a-z, 0-9, -)' }
  const sections: PluginSection[] = []
  const lanes = isRecord(v.metadata) && isRecord(v.metadata.lanes) ? v.metadata.lanes : null
  const asked = lanes && Array.isArray(lanes.sections) ? lanes.sections : []
  const keys = new Set<string>()
  for (const s of asked.slice(0, 8)) {
    if (!isRecord(s)) continue
    const id = typeof s.id === 'string' ? s.id : ''
    const screen = typeof s.screen === 'string' ? s.screen : ''
    const title = str(s.title, 40)
    if (!SECTION_ID.test(id) || !SCREEN_URI.test(screen) || !title || sections.some((x) => x.id === id)) continue
    const key = typeof s.key === 'string' && (SECTION_KEYS as readonly string[]).includes(s.key) && !keys.has(s.key) ? (s.key as SectionKey) : null
    if (key) keys.add(key)
    sections.push({ id, title, key, screen })
  }
  const rituals: PluginRitual[] = []
  for (const r of (lanes && Array.isArray(lanes.rituals) ? lanes.rituals : []).slice(0, 8)) {
    const read = readRitual(r)
    if (read && !rituals.some((x) => x.id === read.id)) rituals.push(read)
  }
  return {
    ok: true,
    manifest: {
      name,
      displayName: str(v.displayName, 60) || name,
      version: str(v.version, 40),
      description: str(v.description, 300),
      sections,
      rituals,
      inline: v.mcpServers
    }
  }
}

/** One ritual of `metadata.lanes.rituals`, or null when it does not read. A schedule that does not read is none. */
function readRitual(r: unknown): PluginRitual | null {
  if (!isRecord(r)) return null
  const id = typeof r.id === 'string' ? r.id : ''
  const title = str(r.title, 40)
  const prompt = typeof r.prompt === 'string' ? r.prompt.trim().slice(0, 4000) : ''
  if (!SECTION_ID.test(id) || !title || !prompt) return null
  const minutes = typeof r.minutes === 'number' && r.minutes >= 1 && r.minutes <= 240 ? Math.round(r.minutes) : null
  let schedule: PluginRitual['schedule'] = null
  const s = isRecord(r.schedule) ? r.schedule : null
  const time = s && typeof s.time === 'string' ? readTime(s.time) : null
  const days = s && Array.isArray(s.days) ? [...new Set(s.days.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : []
  if (s && time && days.length) {
    schedule = { days, time }
    const until = typeof s.until === 'string' ? readTime(s.until) : null
    if (typeof s.every === 'number' && s.every >= EVERY_MIN && s.every <= 720 && until && until > time) {
      schedule.every = Math.round(s.every)
      schedule.until = until
    }
  }
  return { id, title, prompt, minutes, schedule }
}

/**
 * The servers a plugin declares that Lanes can run: those in `.mcp.json`,
 * then those inline in the manifest, a later name replacing an earlier one as
 * in Claude Code. Only local programs — a `command`, its `args` and `env` as
 * strings — are taken; a server at a URL, a bundle, or a file path in
 * `mcpServers` is passed over (Lanes stays off the network, and reads no
 * other file for a plugin than these two).
 */
export function serversOf(mcpJson: string | null, inline: unknown): Record<string, StdioServer> {
  const out: Record<string, StdioServer> = {}
  const take = (map: unknown): void => {
    if (!isRecord(map)) return
    for (const [name, s] of Object.entries(map)) {
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(name) || !isRecord(s)) continue
      if (s.type !== undefined && s.type !== 'stdio') continue
      if (typeof s.command !== 'string' || !s.command || s.command.length > 1000) continue
      const args = Array.isArray(s.args) ? s.args : []
      if (!args.every((a) => typeof a === 'string' && a.length <= 4000) || args.length > 64) continue
      const env: Record<string, string> = {}
      if (isRecord(s.env)) for (const [k, val] of Object.entries(s.env)) if (/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(k) && typeof val === 'string') env[k] = val
      out[name] = { command: s.command, args: args as string[], env }
    }
  }
  if (mcpJson !== null && mcpJson.length <= MANIFEST_MAX) {
    try {
      const v = JSON.parse(mcpJson) as unknown
      take(isRecord(v) && isRecord(v.mcpServers) ? v.mcpServers : v)
    } catch {
      /* a .mcp.json that does not read adds nothing */
    }
  }
  take(inline)
  return out
}

/**
 * `${CLAUDE_PLUGIN_ROOT}`, `${CLAUDE_PLUGIN_DATA}` and `${CLAUDE_PROJECT_DIR}`
 * put in, as Claude Code does for a stdio server's command, args and env.
 * Anything else written `${…}` — a `${user_config.…}` among them, which Lanes
 * does not ask for yet — leaves the server unrunnable: null, said in words by
 * the caller, rather than run with a hole in it.
 */
export function expand(s: string, vars: Readonly<Record<string, string>>): string | null {
  let bad = false
  const out = s.replace(/\$\{([^}]*)\}/g, (_m, name: string) => {
    if (Object.prototype.hasOwnProperty.call(vars, name)) return vars[name]
    bad = true
    return ''
  })
  return bad ? null : out
}

/**
 * The policy a screen is served with, whatever its resource's `_meta.ui.csp`
 * asks: nothing from the network, ever — no fetch, no socket, no picture, font
 * or script from anywhere. A screen is one document, with its scripts and
 * styles inline and its pictures and fonts as `data:`; it talks to its engine
 * through Lanes alone.
 */
export function pluginCsp(): string {
  return [
    "default-src 'none'",
    "script-src 'unsafe-inline'",
    "style-src 'unsafe-inline'",
    'img-src data: blob:',
    'font-src data:',
    'media-src data: blob:',
    "connect-src 'none'",
    "frame-src 'none'",
    "worker-src 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'"
  ].join('; ')
}

/** The headers a screen is served with. */
export function pluginHeaders(): Record<string, string> {
  return {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': pluginCsp(),
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff'
  }
}

/* ---------- JSON-RPC, as both sides speak it ---------- */

export type RpcId = string | number

export interface RpcRequest {
  jsonrpc: '2.0'
  id: RpcId
  method: string
  params?: unknown
}

export interface RpcNotification {
  jsonrpc: '2.0'
  method: string
  params?: unknown
}

export interface RpcResponse {
  jsonrpc: '2.0'
  id: RpcId
  result?: unknown
  error?: { code: number; message: string; data?: unknown }
}

export type RpcMessage = RpcRequest | RpcNotification | RpcResponse

/** A message, read: one of the three, or null for anything else. */
export function readRpc(v: unknown): RpcMessage | null {
  if (!isRecord(v) || v.jsonrpc !== '2.0') return null
  const id = v.id
  const hasId = typeof id === 'string' || (typeof id === 'number' && Number.isFinite(id))
  if (typeof v.method === 'string' && v.method.length <= 200) {
    return hasId ? { jsonrpc: '2.0', id: id as RpcId, method: v.method, params: v.params } : { jsonrpc: '2.0', method: v.method, params: v.params }
  }
  if (hasId && ('result' in v || 'error' in v)) {
    const out: RpcResponse = { jsonrpc: '2.0', id: id as RpcId }
    if ('result' in v) out.result = v.result
    if (isRecord(v.error)) out.error = { code: typeof v.error.code === 'number' ? v.error.code : -32603, message: str(v.error.message, 500) || 'error', data: v.error.data }
    return out
  }
  return null
}

/** The errors Lanes answers with. */
export const RPC = {
  parse: -32700,
  invalid: -32600,
  noMethod: -32601,
  badParams: -32602,
  internal: -32603,
  denied: -32000
} as const

/** A tool as an engine lists it, with who may call it (MCP Apps' `_meta.ui.visibility`, both by default). */
export interface PluginTool {
  name: string
  model: boolean
  app: boolean
}

/** An engine's tools/list answer, read for who may call what. */
export function readTools(v: unknown): PluginTool[] {
  const list = isRecord(v) && Array.isArray(v.tools) ? v.tools : []
  const out: PluginTool[] = []
  for (const t of list.slice(0, 500)) {
    if (!isRecord(t) || typeof t.name !== 'string' || !t.name || t.name.length > 128) continue
    const ui = isRecord(t._meta) && isRecord(t._meta.ui) ? t._meta.ui : null
    const vis = ui && Array.isArray(ui.visibility) ? ui.visibility.filter((x): x is string => typeof x === 'string') : null
    out.push({ name: t.name, model: vis ? vis.includes('model') : true, app: vis ? vis.includes('app') : true })
  }
  return out
}

/**
 * The colours and fonts Lanes hands a screen, in MCP Apps' standard names, so
 * a screen that follows them looks like it belongs. Each value is a CSS
 * `light-dark()` pair, so one set serves both themes.
 */
export function hostStyleVariables(): Record<string, string> {
  return {
    '--color-background-primary': 'light-dark(#E6E5E1, #1A1A19)',
    '--color-background-secondary': 'light-dark(#FAF9F7, #222220)',
    '--color-background-tertiary': 'light-dark(#EFEEEA, #2A2A28)',
    '--color-background-inverse': 'light-dark(#222220, #F2F1ED)',
    '--color-text-primary': 'light-dark(#222220, #F2F1ED)',
    '--color-text-secondary': 'light-dark(#5F5E5A, #B5B4AE)',
    '--color-text-tertiary': 'light-dark(#8E8D88, #8E8D88)',
    '--color-text-inverse': 'light-dark(#F2F1ED, #222220)',
    '--color-border-primary': 'light-dark(#D6D5D0, #3A3A37)',
    '--color-border-secondary': 'light-dark(#E1E0DB, #2F2F2C)',
    '--color-text-danger': 'light-dark(#B4321F, #F08A70)',
    '--color-text-warning': 'light-dark(#D9581A, #E2682E)',
    '--font-sans': '-apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif',
    '--font-mono': 'ui-monospace, Menlo, monospace'
  }
}
