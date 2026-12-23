/**
 * ARTIFACTS — an `.html` file in the vault, drawn on the right in a sandboxed
 * frame. What both sides of the bridge agree on, and what main decides about
 * every request an artifact makes: pure, so checks/artifact-csp.mjs and
 * checks/artifact-paths.mjs can hold it in node.
 *
 * An artifact's page is served by main under a scheme of its own,
 * `lanes-artifact:`, from two hosts:
 *
 *  - `lanes-artifact://vault/<path>` — the page, and the files it loads beside
 *    it, each through a guard in main (`artifactPath`, `assetPath`);
 *  - `lanes-artifact://lanes/agent.js` — the small script Lanes puts in every
 *    page it serves, which is how the frame talks to the window.
 */

import { embedKind } from './media.ts'

export const SCHEME = 'lanes-artifact'

/** An artifact is a file with one of these names. */
const PAGE = /\.html?$/i

/** Whether a path names an artifact: `.html` or `.htm`, any case. */
export function isArtifactPath(path: string): boolean {
  return typeof path === 'string' && PAGE.test(path)
}

/**
 * What a page may load beside it, by extension, and the type it is served as.
 * A list of what may be read rather than of what may not: everything a page
 * Claude writes is likely to want, and nothing that is somebody's data in a
 * form a page has no business with — no `.md`, no `.pdf`, no `.html` (a page is
 * an artifact, through its own guard).
 */
export const ASSET_TYPES: Readonly<Record<string, string>> = {
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8',
  csv: 'text/csv; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  heic: 'image/heic',
  heif: 'image/heif',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
  aac: 'audio/aac',
  ogg: 'audio/ogg',
  flac: 'audio/flac',
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm'
}

/**
 * What a note shows of a file it embeds on a line of its own (`![[photo.jpg]]`,
 * `![[voice.m4a]]`, `![[clip.mov]]`): a picture, a sound or a film to play, or
 * nothing (null), when the embed is a note's and is drawn as one — or a
 * document, drawn as a card (shared/media.ts). Photos and recordings made on
 * the phone are kept this way, in `attachments/` beside the note.
 */
export function mediaKind(path: string): 'image' | 'audio' | 'video' | null {
  const k = embedKind(path)
  return k === 'file' ? null : k
}

/** A path's extension, lowercased, without the dot — `''` when it has none. */
export function extensionOf(path: string): string {
  const name = path.slice(path.lastIndexOf('/') + 1)
  const dot = name.lastIndexOf('.')
  return dot <= 0 ? '' : name.slice(dot + 1).toLowerCase()
}

/** The type a file is served as: an artifact's page, an asset by its extension, or nothing. */
export function typeOf(path: string): string | null {
  if (isArtifactPath(path)) return 'text/html; charset=utf-8'
  return ASSET_TYPES[extensionOf(path)] ?? null
}

/** Where the frame loads an artifact from. Each segment encoded, so a `#` or `?` in a name is a name. */
export function artifactUrl(path: string): string {
  return `${SCHEME}://vault/${path.split('/').map(encodeURIComponent).join('/')}`
}

/** The agent's own address. */
export const AGENT_URL = `${SCHEME}://lanes/agent.js`

/**
 * The vault path a `lanes-artifact://vault/…` address names, decoded and not
 * yet guarded — or null for any other address. What it names is main's to
 * judge (`artifactPath`, `assetPath`); this only reads it.
 */
export function vaultPathOfUrl(url: string): string | null {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return null
  }
  if (u.protocol !== `${SCHEME}:` || u.host !== 'vault') return null
  let path: string
  try {
    path = decodeURIComponent(u.pathname)
  } catch {
    return null
  }
  return path.replace(/^\/+/, '') || null
}

/** Whether a page's address is an artifact's — its frame, its requests, its permission asks. */
export function isArtifactUrl(url: string | null | undefined): boolean {
  return typeof url === 'string' && url.trim().toLowerCase().startsWith(`${SCHEME}:`)
}

/**
 * WHETHER THE WINDOW'S FRAMES SHOW THAT ARTIFACT'S OWN PAGE — asked by main
 * before it answers anything a page asks through the window. The tab names an
 * artifact, but a link inside its page can take the frame to another one, and
 * the tab goes on naming the first; the window cannot read a sandboxed
 * frame's address, so main reads it (`framesInSubtree`, each frame's `url`)
 * and hands the addresses here. True only when one of them is the artifact
 * at `rel` itself — a reload mark or any query aside, its segments decoded.
 */
export function frameServes(frameUrls: unknown, rel: unknown): boolean {
  if (!Array.isArray(frameUrls) || typeof rel !== 'string' || !rel) return false
  return frameUrls.some((u) => typeof u === 'string' && vaultPathOfUrl(u) === rel)
}

/**
 * THE POLICY EVERY ARTIFACT IS SERVED UNDER, as a response header main sets on
 * every page and file it serves (`artifacts.ts`).
 *
 * Off — the switch's state on a new install — a page reaches nothing but its
 * own vault, through main's guards: scripts and styles from beside it or
 * written inline, images, fonts and media from beside it or carried inline, no
 * connection of any kind, no frame, no plugin, no form posting anywhere and no
 * `<base>` re-pointing its addresses. On — Settings → Safety → *Let artifacts
 * load from the web* — the same, with `https:` added to scripts, styles,
 * images, fonts, media and connections, and nowhere else. Never `'unsafe-eval'`.
 */
export function artifactCsp(web: boolean): string {
  const w = web ? ' https:' : ''
  return [
    'default-src lanes-artifact:',
    `script-src lanes-artifact: 'unsafe-inline'${w}`,
    `style-src lanes-artifact: 'unsafe-inline'${w}`,
    `img-src lanes-artifact: data: blob:${w}`,
    `font-src lanes-artifact: data:${w}`,
    `media-src lanes-artifact: data: blob:${w}`,
    web ? 'connect-src https:' : "connect-src 'none'",
    "frame-src 'none'",
    "object-src 'none'",
    "form-action 'none'",
    "base-uri 'none'"
  ].join('; ')
}

/**
 * The headers every artifact response is served with: its type; no caching,
 * so a reload is the file as it is now; the policy above; no referrer, so a
 * request a page makes for the web — with the switch on — tells it nothing of
 * where the page lives; and no sniffing, so a file is only ever what its
 * extension says.
 */
export function artifactHeaders(type: string, web: boolean): Record<string, string> {
  return {
    'Content-Type': type,
    'Cache-Control': 'no-store',
    'Content-Security-Policy': artifactCsp(web),
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff'
  }
}

/**
 * THE NETWORK FENCE, decided: whether one request for `http:`, `https:`,
 * `ws:` or `wss:` may leave. Main asks it of every such request the session
 * makes (`webRequest.onBeforeRequest`), so the rule holds even where a policy
 * would not — a page that found a way past its CSP still meets this.
 *
 *  - In development, the dev server, for the app's own page: Vite's socket and
 *    its modules. Never for an artifact's frame.
 *  - With the switch on, a request whose frame is an artifact's page, over
 *    `https:` or `wss:` — what its policy allows, and no plain `http:`.
 *  - Nothing else, ever: the app's own page asks the web for nothing.
 *
 * `frameUrl` is the address of the frame that made the request, `''` when
 * there is none to ask; `devOrigin` the dev server's, or null in the packaged
 * app.
 */
export function fenceAllows(url: string, frameUrl: string, web: boolean, devOrigin: string | null): boolean {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return false
  }
  if (!['http:', 'https:', 'ws:', 'wss:'].includes(u.protocol)) return false
  // A plugin's screen reaches nothing, whatever the switch says (shared/plugins.ts).
  if (frameUrl.startsWith('lanes-plugin:')) return false
  const fromArtifact = isArtifactUrl(frameUrl)
  if (devOrigin && !fromArtifact) {
    let d: URL | null = null
    try {
      d = new URL(devOrigin)
    } catch {
      d = null
    }
    const secure = d?.protocol === 'https:'
    const family = secure ? ['https:', 'wss:'] : ['http:', 'ws:']
    if (d && d.host && u.host === d.host && family.includes(u.protocol)) return true
  }
  return web && fromArtifact && (u.protocol === 'https:' || u.protocol === 'wss:')
}

/**
 * A page with the agent put in it: `<script src="lanes-artifact://lanes/agent.js">`
 * as its first script — straight after `<head>`, or after `<html>` when it has
 * no head, or after the doctype, or first of all. Never before the doctype,
 * which would put the page in quirks mode.
 */
export function withAgent(html: string): string {
  const tag = `<script src="${AGENT_URL}"></script>`
  for (const re of [/<head\b[^>]*>/i, /<html\b[^>]*>/i, /<!doctype\b[^>]*>/i]) {
    const m = re.exec(html)
    if (m) {
      const at = m.index + m[0].length
      return html.slice(0, at) + tag + html.slice(at)
    }
  }
  return tag + html
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

/** A page's `<title>`, as a reader would read it — or null when it has none worth the name. */
export function titleOfHtml(raw: string): string | null {
  const m = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(raw)
  if (!m) return null
  const text = m[1]
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e: string) => {
      if (e[0] === '#') {
        const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
        return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : all
      }
      return ENTITIES[e.toLowerCase()] ?? all
    })
    .replace(/\s+/g, ' ')
    .trim()
  return text ? text.slice(0, TITLE_MAX) : null
}

/* ---------- comments on an artifact ---------- */

/** How much of the page's text either side of a quote is kept, to tell repeats apart. */
export const AROUND = 32
/** The most of a picked element's text kept, as what its comment is about. */
export const SNIPPET_MAX = 200
/** The longest quote kept. */
export const QUOTE_MAX = 2000
/** The longest selector kept. */
export const SELECTOR_MAX = 600
/** The longest comment. */
export const COMMENT_MAX = 4000
/** The most comments one artifact's agent is told of, and tells back. */
export const COMMENTS_MAX = 500

/**
 * What a comment on an artifact is about: where it was, and the words that
 * were there. For words selected, the selection and up to 32 characters of
 * the page's text either side of it; for an element picked, the first 200
 * characters of its text, with nothing either side.
 */
export interface ArtifactAnchor {
  /** A selector for the element, short and unique when it was taken. */
  selector: string
  /** The element's tag, lowercase. */
  tag: string
  quote: { exact: string; prefix: string; suffix: string }
}

/** One comment, as its sidecar keeps it. */
export interface ArtifactComment {
  /** Minted by main. */
  id: string
  at: number
  text: string
  anchor: ArtifactAnchor
  status: 'open' | 'sent'
  sent: { thread: string; at: number } | null
}

/** An artifact's comments file, `.lanes/comments/<the artifact's path>.json`. */
export interface Sidecar {
  version: 1
  artifact: string
  comments: ArtifactComment[]
}

/** What the window is told of an artifact's comments: them, or that the file could not be read. */
export type ArtifactComments = { ok: true; comments: ArtifactComment[] } | { ok: false; reason: 'unreadable' | 'refused' | 'gone' }

/**
 * Where an artifact's comments are kept, from its vault path — main's own
 * derivation, never a path handed in: one folder for the whole vault, the
 * artifact's path under it, `.json` after it.
 */
export function sidecarPathOf(rel: string): string {
  return `.lanes/comments/${rel}.json`
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const text = (v: unknown, max: number): string | null => (typeof v === 'string' ? v.slice(0, max) : null)

/** An anchor as main keeps it, and the window believes it: the right shape, every string cut to length; else null. */
export function readAnchor(v: unknown): ArtifactAnchor | null {
  if (!isRecord(v) || !isRecord(v.quote)) return null
  const selector = text(v.selector, SELECTOR_MAX)
  const tag = text(v.tag, 40)?.toLowerCase() ?? null
  const exact = text(v.quote.exact, QUOTE_MAX)
  const prefix = text(v.quote.prefix, AROUND)
  const suffix = text(v.quote.suffix, AROUND)
  if (selector === null || tag === null || exact === null || prefix === null || suffix === null) return null
  if (!/^[a-z][a-z0-9-]*$/.test(tag)) return null
  return { selector, tag, quote: { exact, prefix, suffix } }
}

/** What the window may ask done to an artifact's comments. */
export type CommentOp =
  | { kind: 'add'; text: string; anchor: ArtifactAnchor }
  | { kind: 'edit'; id: string; text: string }
  | { kind: 'send'; id: string; thread: string }
  | { kind: 'resolve'; id: string }

const ID = /^[a-z0-9]{6,32}$/
const SESSION = /^[0-9a-f-]{36}$/i

/** An op from the window, read: one of the four, the right shape, with words to it where it needs them; else null. */
export function readCommentOp(v: unknown): CommentOp | null {
  if (!isRecord(v) || typeof v.kind !== 'string') return null
  const words = text(v.text, COMMENT_MAX)?.replace(/\s*\n\s*/g, ' ').trim() ?? null
  const id = typeof v.id === 'string' && ID.test(v.id) ? v.id : null
  switch (v.kind) {
    case 'add': {
      const anchor = readAnchor(v.anchor)
      return words && anchor ? { kind: 'add', text: words, anchor } : null
    }
    case 'edit':
      return id && words ? { kind: 'edit', id, text: words } : null
    case 'send':
      return id && typeof v.thread === 'string' && SESSION.test(v.thread) ? { kind: 'send', id, thread: v.thread } : null
    case 'resolve':
      return id ? { kind: 'resolve', id } : null
    default:
      return null
  }
}

/**
 * A sidecar as read from disk: the comments it holds, an empty one where there
 * is no file, or 'bad' — a file that does not parse, or not as a sidecar — which
 * is never written over.
 */
export function readSidecar(raw: string | null, artifact: string): Sidecar | 'bad' {
  if (raw === null) return { version: 1, artifact, comments: [] }
  let v: unknown
  try {
    v = JSON.parse(raw)
  } catch {
    return 'bad'
  }
  if (!isRecord(v) || v.version !== 1 || !Array.isArray(v.comments)) return 'bad'
  const comments: ArtifactComment[] = []
  for (const c of v.comments) {
    if (!isRecord(c) || typeof c.id !== 'string' || typeof c.text !== 'string' || typeof c.at !== 'number') return 'bad'
    const anchor = readAnchor(c.anchor)
    const status = c.status === 'sent' || c.status === 'open' ? c.status : null
    if (!anchor || !status) return 'bad'
    const sent =
      isRecord(c.sent) && typeof c.sent.thread === 'string' && typeof c.sent.at === 'number'
        ? { thread: c.sent.thread, at: c.sent.at }
        : null
    comments.push({ id: c.id, at: c.at, text: c.text, anchor, status, sent })
  }
  return { version: 1, artifact, comments }
}

/**
 * One op, done to a sidecar: what it holds after, or null when the op names a
 * comment it does not hold. Pure — the time and the next id are handed in —
 * so main's write queue is the only thing with side effects.
 */
export function applyCommentOp(was: Sidecar, op: CommentOp, now: number, mint: () => string): Sidecar | null {
  const at = op.kind === 'add' ? -1 : was.comments.findIndex((c) => c.id === op.id)
  if (op.kind !== 'add' && at < 0) return null
  const comments = was.comments.slice()
  if (op.kind === 'add') comments.push({ id: mint(), at: now, text: op.text, anchor: op.anchor, status: 'open', sent: null })
  else if (op.kind === 'edit') comments[at] = { ...comments[at], text: op.text }
  else if (op.kind === 'send') comments[at] = { ...comments[at], status: 'sent', sent: { thread: op.thread, at: now } }
  else comments.splice(at, 1)
  return { ...was, comments }
}

/**
 * Where a quote is in a text: of every place its words are, the one whose
 * surroundings agree longest with the `prefix` before it and the `suffix` after
 * it — the first of them where two agree as well — or -1 when the words are
 * nowhere. How a comment finds its words again after the page has changed
 * around them.
 */
export function findQuote(hay: string, q: { exact: string; prefix: string; suffix: string }): number {
  if (!q.exact) return -1
  let best = -1
  let score = -1
  for (let i = hay.indexOf(q.exact); i !== -1; i = hay.indexOf(q.exact, i + 1)) {
    const before = hay.slice(Math.max(0, i - q.prefix.length), i)
    const after = hay.slice(i + q.exact.length, i + q.exact.length + q.suffix.length)
    let n = 0
    while (n < before.length && n < q.prefix.length && before[before.length - 1 - n] === q.prefix[q.prefix.length - 1 - n]) n += 1
    let m = 0
    while (m < after.length && m < q.suffix.length && after[m] === q.suffix[m]) m += 1
    if (n + m > score) {
      score = n + m
      best = i
    }
  }
  return best
}

/** What a comment is about, said in a line: its words, whitespace folded, cut to a length. */
export function quoteLine(anchor: ArtifactAnchor, max = 120): string {
  const t = anchor.quote.exact.replace(/\s+/g, ' ').trim()
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t
}

/**
 * THE PASS over an artifact's comments: the prompt a new thread is sent, one
 * comment at a time by its id — what it says, the element it is on by its
 * selector, and the words there — and what to do with each. The file, and
 * nothing else in the vault, is Claude's to change; the comments are Lanes'
 * to keep, so their file is not to be touched; and every comment is answered
 * by its id, a comment that could not be handled staying with its reason said.
 * The page is named as a local file in the folder Claude runs in, to change
 * with its file tools, and said not to be a claude.ai artifact — the app's
 * word, nowhere else in what a comment sends, is that one's (see `quoteWire`;
 * `PAGES_PROMPT`, below, is where every thread is told what it means here).
 */
export function reviewArtifactPrompt(path: string, title: string, comments: readonly ArtifactComment[]): string {
  const n = comments.length
  const items = comments.map((c) => {
    const words = quoteLine(c.anchor, 200)
    return `- [${c.id}] “${c.text}” — at \`${c.anchor.selector}\`${words ? `, on “${words}”` : ` (a <${c.anchor.tag}> with no text)`}`
  })
  return [
    `Go through the comments on \`${path}\` — “${title}”, an HTML file in this folder. It is a local file: read it and edit it in place with the file tools (Read, Edit). It is not a claude.ai artifact.`,
    '',
    `There ${n === 1 ? 'is one' : `are ${n}`}. Each names the element of the page it is about by a CSS selector, and the words there:`,
    '',
    ...items,
    '',
    'For each one:',
    `- If it asks for a change, make that change in \`${path}\`.`,
    '- If it asks a question, answer it here, in this thread.',
    '- If you cannot handle one, leave the page as it is for it, and say why here.',
    '',
    `Change \`${path}\` and nothing else. The comments are kept by Lanes in \`.lanes/comments/\`: do not edit that folder. When you are done, say what you did with each comment, by its id.`
  ].join('\n')
}

/* ---------- what every thread is told ---------- */

/**
 * WHAT EVERY THREAD IS TOLD ABOUT PAGES: appended to the CLI's own system
 * prompt (`--append-system-prompt`, `CliSession.args` in src/main/cli.ts), the
 * same words for every thread and every run, and nothing in them about you,
 * the vault or the thread.
 *
 * Without it, a session that holds claude.ai's own artifact tool did what that
 * tool's description asks: asked in Lanes for something to look at, it
 * published a page to claude.ai and answered with a link there, which the pane
 * cannot draw, and said it could not open the pane. So Claude is told what the
 * app's word means here (a file in this folder, which the comment wire and
 * the pass still never call an artifact), how to write one the pane draws,
 * and how to link it so that a click opens it. A page that is already on
 * claude.ai is Claude's to bring in, with the tool that holds it: Lanes reads
 * nothing from the web. The rules for a page's phone version are too long to
 * say here, so the words say where Lanes keeps them in the folder
 * (`.lanes/mobile-pages.md`, src/main/guides.ts), current with each update.
 * `checks/session-prompt.mjs` holds that every thread's process is started
 * with these words, and what they say.
 */
export const PAGES_PROMPT = [
  'This session runs inside Lanes, a Mac app that shows the notes in this folder beside the conversation. Lanes draws any .html file in this folder in a pane beside the thread, and reloads it when the file changes. In Lanes, an "artifact" means such a file.',
  '',
  'When the person asks for an artifact, or for something to look at rather than read (a page, a chart, a diagram, a mockup, a dashboard, a small tool), make it an .html file in this folder:',
  '',
  '- Write it with your file tools, beside the notes it belongs with, and not inside a folder whose name starts with a dot: Lanes does not draw those.',
  '- Keep it to one file if you can, its styles and scripts inline. Files beside it in this folder (CSS, JS, JSON, CSV, images, fonts) load too.',
  '- Load nothing from the web, no CDN scripts and no web fonts: the pane blocks the web unless the person has turned it on in Lanes\' settings.',
  '- In your reply, link it with a markdown link to its path in this folder, such as [Bed plan](garden/bed-plan.html). A click on that link opens it in Lanes. To change it later, edit the same file.',
  '- Lanes also shows these pages on the person\'s iPhone. When they want a page on the phone and its layout does not work at phone width, also write a phone version beside it, named like the page with .mobile before .html, such as bed-plan.mobile.html. Read .lanes/mobile-pages.md in this folder first: the phone rules, current with this Lanes. In short: one column, 320 to 430 px wide, text at least 16 px, tap targets at least 44 px, nothing on hover only; same title, data files, acts and state. Keep linking the main page.',
  '',
  'Do not publish it to claude.ai, with an Artifact tool or any other, unless the person asks for a claude.ai link or to share it online: Lanes cannot open claude.ai links. If they give you a claude.ai artifact link and want it in Lanes, read its HTML with the tool that can, and save it as an .html file in this folder.'
].join('\n')

/* ---------- what the frame may say ---------- */

/** The longest title the window takes from a page. */
export const TITLE_MAX = 200
/** The longest address it keeps of a request the policy stopped. */
export const URI_MAX = 300

/** A box on the page, in the frame's own viewport. */
export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/** Where a comment's anchor was found when the page loaded: where it was, by its words elsewhere, or nowhere. */
export type AnchorState = 'held' | 'moved' | 'loose'

/**
 * What the agent tells the window, one envelope, `{ lanes: 1, type, … }`.
 *
 *  - `hello` — a page has loaded, and what it is called; `title` — it changed it;
 *  - `scroll` — where it is scrolled to, for a reload to put it back;
 *  - `blocked` — a request its policy refused, for the head to count;
 *  - `selection` — words selected on the page, and what they would anchor a
 *    comment to — or none, when the selection went;
 *  - `pick` — an element picked in comment mode, and its anchor;
 *  - `picking` — comment mode began or ended in the page (esc ends it there);
 *  - `target` — where what a new comment is about is on the page now;
 *  - `anchored` — where each comment was found on this load, and how many
 *    pins it drew;
 *  - `open` — a pin was pressed: open that comment's field, there;
 *  - `commentKey` — ⌥⌘M was pressed with the caret in the page;
 *  - `homeKey` — ⌥4 was pressed with the caret in the page. A page can say
 *    it with no key, as it can `commentKey`: it brings home back, and the
 *    window's `home` that may follow says it was no press of the window's;
 *  - `key` — one of the window's own chords ({@link WINDOW_KEYS}) was pressed
 *    with the caret in the page, and the page did not take it for itself.
 *    Heard only while the frame holds the caret, and run as the window's key;
 *  - `wheel` — a wheel turned sideways over the page: what the window reads
 *    its two-finger swipe from, which folds the left of the window away and
 *    brings it back. Its deltas, when it was made (ms since the epoch, so the
 *    window's clock and the page's agree), and whether the page took it — its
 *    own handler, or something on it that can still scroll that way. A swipe
 *    of it is believed only with the pointer over the frame, as main sees
 *    the pointer, and it folds nothing a person could not fold with ⌥1 or ⌥2;
 *  - `draft` — words the page hands to its thread's composer, unsent, under a
 *    label of its choosing (`window.lanes.draft(label, text)` in the page).
 *    Taken only by the port the window gives the agent (`port`, below), never
 *    in the envelope every other message comes in.
 *  - `act` — one thing the page asks done, as a string of JSON with the
 *    number the agent gave it (`window.lanes.act(intent)` in the page). By
 *    the port only, as a draft; answered on the port (`acted`).
 *  - `stateGet`, `stateSet` — what the page keeps, asked for or handed over
 *    as a string of JSON (`window.lanes.state` in the page). By the port
 *    only; answered on it (`answer`).
 */
export type AgentMessage =
  | { type: 'hello'; title: string }
  | { type: 'title'; title: string }
  | { type: 'scroll'; x: number; y: number }
  | { type: 'blocked'; uri: string }
  | { type: 'selection'; anchor: ArtifactAnchor; rect: Rect }
  | { type: 'selection'; anchor: null; rect: null }
  | { type: 'pick'; anchor: ArtifactAnchor; rect: Rect }
  | { type: 'picking'; on: boolean }
  | { type: 'target'; rect: Rect }
  | { type: 'anchored'; states: { id: string; state: AnchorState }[]; pins: number }
  | { type: 'open'; id: string; rect: Rect }
  | { type: 'commentKey' }
  | { type: 'homeKey' }
  | { type: 'key'; key: WindowKey }
  | { type: 'wheel'; dx: number; dy: number; at: number; taken: boolean }
  | { type: 'draft'; label: string; text: string }
  | { type: 'act'; seq: number; intent: string }
  | { type: 'stateGet'; seq: number }
  | { type: 'stateSet'; seq: number; value: string }

/** And what the window tells the agent. */
export type WindowMessage =
  | { lanes: 1; type: 'scrollTo'; x: number; y: number }
  /** The artifact's comments, to find on the page and pin: on every load, and whenever they change. */
  | { lanes: 1; type: 'comments'; list: { id: string; anchor: ArtifactAnchor; sent: boolean }[] }
  /** Comment mode, on or off. */
  | { lanes: 1; type: 'picking'; on: boolean }
  /** The comment it was about is written: let go of the selection, and of the target. */
  | { lanes: 1; type: 'settled' }
  /** Bring a comment's words into view, and say where they are (`open`). */
  | { lanes: 1; type: 'reveal'; id: string }
  /** On every load: the port a draft is handed over by, transferred with this. Taken by the agent alone. */
  | { lanes: 1; type: 'port' }
  /** On the port: what became of an act, by the number the agent gave it. */
  | { lanes: 1; type: 'acted'; seq: number; result: Acted }
  /** On the port: each of the page's acts and how it stands — first after every new port, then on every change. */
  | { lanes: 1; type: 'status'; acts: ActStatus[] }
  /** On the port: the answer to a `stateGet` or `stateSet`, by its number. */
  | { lanes: 1; type: 'answer'; seq: number; result: StateGot | StateSet }
  /**
   * On the port: home asked for with this page home and in front — back to
   * its overview. `pressed`: by the window's own chip or key, which counts as
   * a press on the page; not by a `homeKey` a page said, which does not.
   */
  | { lanes: 1; type: 'home'; pressed: boolean }

const place = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1e7, Math.round(v))) : null
const coord = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(-1e7, Math.min(1e7, Math.round(v))) : null
function readRect(v: unknown): Rect | null {
  if (!isRecord(v)) return null
  const x = coord(v.x)
  const y = coord(v.y)
  const w = place(v.w)
  const h = place(v.h)
  return x === null || y === null || w === null || h === null ? null : { x, y, w, h }
}
/** A wheel's delta: any finite number, bounded, fractions kept — a trackpad's are often less than a pixel. */
const delta = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-1e4, Math.min(1e4, v)) : null)
const STATES: readonly AnchorState[] = ['held', 'moved', 'loose']

/**
 * What a page's draft may hold of what it sent. Line breaks of every kind made
 * `\n`, so the wire marks every line of it as the page's; control characters
 * but the tab dropped; and the marks that turn text right to left dropped too,
 * so the chip shows the words in the order they are sent. Blank lines at
 * either end go.
 */
const draftText = (v: string): string =>
  v
    .replace(/\r\n?|[\u2028\u2029]/g, '\n')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/^(?:[ \t]*\n)+/, '')
    .replace(/\s+$/, '')

/**
 * A message from an artifact's frame, read: one of the shapes above, made
 * fresh from the fields it should have — nothing else on it is carried — with
 * every string cut to length and every number made a finite place on a page.
 * Anything else is null and ignored. The page is the agent's only to start
 * with: a page can post whatever it likes, so this is the whole of what the
 * window believes — and none of it writes or sends anything. A pick, a
 * selection, a pin pressed or ⌥⌘M may open the window's own comment field;
 * only a person typing in it, and pressing a key there, writes a comment. A
 * draft may fill a thread's chip, marked as the page's; only a person pressing
 * send there sends it. Its label is folded to one line and cut to `TITLE_MAX`,
 * its text cut to `QUOTE_MAX`, and a draft with no words is none.
 */
/** The number the agent gave a question, so its answer finds it: a whole number, 0 to 2³¹. */
const seqOf = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 2 ** 31 ? v : null)

export function readAgentMessage(data: unknown): AgentMessage | null {
  if (!isRecord(data) || data.lanes !== 1 || typeof data.type !== 'string') return null
  switch (data.type) {
    case 'hello':
    case 'title': {
      const title = text(data.title, TITLE_MAX)
      return title === null ? null : { type: data.type, title }
    }
    case 'scroll': {
      const x = place(data.x)
      const y = place(data.y)
      return x === null || y === null ? null : { type: 'scroll', x, y }
    }
    case 'blocked': {
      const uri = text(data.uri, URI_MAX)
      return uri === null ? null : { type: 'blocked', uri }
    }
    case 'selection': {
      if (data.anchor === null) return { type: 'selection', anchor: null, rect: null }
      const anchor = readAnchor(data.anchor)
      const rect = readRect(data.rect)
      return anchor && anchor.quote.exact.trim() && rect ? { type: 'selection', anchor, rect } : null
    }
    case 'pick': {
      const anchor = readAnchor(data.anchor)
      const rect = readRect(data.rect)
      return anchor && rect ? { type: 'pick', anchor, rect } : null
    }
    case 'picking':
      return typeof data.on === 'boolean' ? { type: 'picking', on: data.on } : null
    case 'target': {
      const rect = readRect(data.rect)
      return rect ? { type: 'target', rect } : null
    }
    case 'anchored': {
      if (!Array.isArray(data.states)) return null
      const states: { id: string; state: AnchorState }[] = []
      for (const s of data.states.slice(0, COMMENTS_MAX)) {
        if (!isRecord(s) || typeof s.id !== 'string' || !STATES.includes(s.state as AnchorState)) return null
        states.push({ id: s.id.slice(0, 40), state: s.state as AnchorState })
      }
      const pins = place(data.pins)
      return pins === null ? null : { type: 'anchored', states, pins }
    }
    case 'open': {
      const rect = readRect(data.rect)
      return typeof data.id === 'string' && rect ? { type: 'open', id: data.id.slice(0, 40), rect } : null
    }
    case 'commentKey':
      return { type: 'commentKey' }
    case 'homeKey':
      return { type: 'homeKey' }
    case 'key':
      return WINDOW_KEYS.includes(data.key as WindowKey) ? { type: 'key', key: data.key as WindowKey } : null
    case 'wheel': {
      const dx = delta(data.dx)
      const dy = delta(data.dy)
      const at = typeof data.at === 'number' && Number.isFinite(data.at) ? data.at : null
      return dx === null || dy === null || at === null ? null : { type: 'wheel', dx, dy, at, taken: data.taken === true }
    }
    case 'act': {
      // The intent as the agent made it a string — read as an intent by main,
      // which believes nothing of it until then (`readIntent`).
      const seq = seqOf(data.seq)
      if (seq === null || typeof data.intent !== 'string' || data.intent.length > INTENT_MAX) return null
      return { type: 'act', seq, intent: data.intent }
    }
    case 'stateGet': {
      const seq = seqOf(data.seq)
      return seq === null ? null : { type: 'stateGet', seq }
    }
    case 'stateSet': {
      // The value as the agent made it a string — read by main (`readPageState`).
      const seq = seqOf(data.seq)
      if (seq === null || typeof data.value !== 'string' || data.value.length > STATE_MAX) return null
      return { type: 'stateSet', seq, value: data.value }
    }
    case 'draft': {
      if (typeof data.label !== 'string' || typeof data.text !== 'string') return null
      const words = draftText(data.text)
      if (!words) return null
      const label = draftText(data.label).replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX)
      return { type: 'draft', label, text: words.slice(0, QUOTE_MAX) }
    }
    default:
      return null
  }
}

/* ---------- what a page may do: act ---------- */

/**
 * WHAT A PAGE MAY ASK DONE, ONE ITEM AT A TIME (`window.lanes.act(intent)` in
 * the page). Lanes does none of it: it writes the page's intent down, one line
 * in the artifact's own action log, `.lanes/actions/<the artifact's path>.jsonl`,
 * for whatever reads that log to apply — something outside Lanes, which
 * answers in a status file beside it (`readStatus`). An act is taken only just
 * after a person's press on the page, one press one act; the rest of the rule
 * is the agent's, the window's and main's (agent.ts, ArtifactPane.tsx,
 * main's `actOnArtifact`).
 *
 * The lines are a page's claims and nothing more: any HTML Claude writes is an
 * artifact, and a press proves that somebody pressed, not what they meant.
 */
export const ACTIONS = ['done', 'undone', 'defer', 'reschedule', 'decide', 'note', 'delete'] as const
export type ActAction = (typeof ACTIONS)[number]

/** What a page asks done, as main reads it: the action, the page's own id for the thing, and what that action takes. */
export interface Intent {
  action: ActAction
  item: string
  label?: string
  to?: string
  choice?: string
  text?: string
}

/** Why an act was not taken — said back to the page, so its author can see. */
export type ActRefusal = 'no-press' | 'too-fast' | 'not-focused' | 'invalid' | 'too-long' | 'full' | 'not-ready' | 'refused' | 'failed'

/** What `window.lanes.act` answers: the line's id and time, or why there is none. */
export type Acted = { ok: true; id: string; at: string } | { ok: false; reason: ActRefusal; field?: string }

/**
 * An item: the page's own id for the thing an act is about. Letters, digits
 * and `_ : # @ -`, dots after the first character, at most 120 — never a `/`,
 * and never starting with a dot, so an item can never spell a path, whatever
 * a reader does with it.
 */
export const ITEM = /^[A-Za-z0-9_:#@-][A-Za-z0-9_.:#@-]{0,119}$/
/** The longest item. */
export const ITEM_MAX = 120
/** The longest label: what the item is called, for whoever reads the log. */
export const LABEL_MAX = 200
/** The longest choice a decision may record. */
export const CHOICE_MAX = 120
/** The longest note. */
export const NOTE_MAX = 2000
/** The most an intent may weigh, as JSON, before anything else is read. */
export const INTENT_MAX = 4096
/** How close two acts may come in the window: a person ticking down a list clicks every 300–500 ms. */
export const ACT_GAP_MS = 250
/** How many acts main takes from one artifact in a minute. */
export const ACTS_PER_MINUTE = 60
/** How long an action log may grow before main shortens it by what its reader settled. */
export const ACTIONS_LOG_MAX = 1024 * 1024

/** What each action takes besides its item and label: what it must have, and what it may. */
const TAKES: Record<ActAction, { need: readonly string[]; may: readonly string[] }> = {
  done: { need: [], may: [] },
  undone: { need: [], may: [] },
  defer: { need: [], may: ['to'] },
  reschedule: { need: ['to'], may: [] },
  decide: { need: ['choice'], may: [] },
  note: { need: ['text'], may: [] },
  delete: { need: [], may: [] }
}

/** A day on the calendar, `YYYY-MM-DD`, that is one. */
const isDay = (v: string): boolean => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v)
  if (!m) return false
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3])
}

/** A plain object — not an array, not a class's instance, not something only shaped like one. */
const isPlain = (v: unknown): v is Record<string, unknown> => {
  if (!isRecord(v)) return false
  const proto = Object.getPrototypeOf(v)
  return proto === Object.prototype || proto === null
}

/** A string kept on one line: cleaned as a draft's text is, its white space folded. */
const oneLine = (v: string): string => draftText(v).replace(/\s+/g, ' ').trim()

/**
 * An intent as a page sent it, read: the action one of the seven, the item an
 * item, each field the action takes there and cleaned as a draft's words are
 * — every line break `\n`, control characters and the marks that turn text
 * right to left dropped, the label and choice folded to one line — and
 * measured after. Refused, never trimmed: a field the action does not take,
 * one missing, one of the wrong kind, a day that is no day, and a field too
 * long are each refused with its name, so a page's author sees the mistake
 * and a reader meets no field it did not expect. Nothing is carried that is
 * not one of these: a page names no path, id or time.
 */
export function readIntent(v: unknown): { ok: true; intent: Intent } | { ok: false; reason: 'invalid' | 'too-long'; field?: string } {
  if (!isPlain(v)) return { ok: false, reason: 'invalid' }
  let weight = Infinity
  try {
    weight = JSON.stringify(v)?.length ?? Infinity
  } catch {
    return { ok: false, reason: 'invalid' }
  }
  if (weight > INTENT_MAX) return { ok: false, reason: 'too-long' }
  const action = v.action
  if (typeof action !== 'string' || !(ACTIONS as readonly string[]).includes(action)) return { ok: false, reason: 'invalid', field: 'action' }
  const takes = TAKES[action as ActAction]
  const allowed = new Set(['action', 'item', 'label', ...takes.need, ...takes.may])
  for (const key of Object.keys(v)) if (!allowed.has(key)) return { ok: false, reason: 'invalid', field: key }
  for (const key of Object.keys(v)) if (typeof v[key] !== 'string') return { ok: false, reason: 'invalid', field: key }
  const item = v.item as string | undefined
  if (item === undefined) return { ok: false, reason: 'invalid', field: 'item' }
  if (item.length > ITEM_MAX) return { ok: false, reason: 'too-long', field: 'item' }
  if (!ITEM.test(item)) return { ok: false, reason: 'invalid', field: 'item' }
  for (const key of takes.need) if (v[key] === undefined) return { ok: false, reason: 'invalid', field: key }
  const intent: Intent = { action: action as ActAction, item }
  if (v.label !== undefined) {
    const label = oneLine(v.label as string)
    if (label.length > LABEL_MAX) return { ok: false, reason: 'too-long', field: 'label' }
    if (label) intent.label = label
  }
  if (v.to !== undefined) {
    if (!isDay(v.to as string)) return { ok: false, reason: 'invalid', field: 'to' }
    intent.to = v.to as string
  }
  if (v.choice !== undefined) {
    const choice = oneLine(v.choice as string)
    if (!choice) return { ok: false, reason: 'invalid', field: 'choice' }
    if (choice.length > CHOICE_MAX) return { ok: false, reason: 'too-long', field: 'choice' }
    intent.choice = choice
  }
  if (v.text !== undefined) {
    const words = draftText(v.text as string)
    if (!words) return { ok: false, reason: 'invalid', field: 'text' }
    if (words.length > NOTE_MAX) return { ok: false, reason: 'too-long', field: 'text' }
    intent.text = words
  }
  return { ok: true, intent }
}

/** Where an artifact's acts are written down — main's own derivation, never handed in. */
export function actionsPathOf(rel: string): string {
  return `.lanes/actions/${rel}.jsonl`
}

/** Where whatever reads that log says how each act stands. Lanes reads it and never writes it. */
export function statusPathOf(rel: string): string {
  return `.lanes/actions/${rel}.status.json`
}

/**
 * One line of an action log: `v`, `id`, `at`, `artifact`, then the intent's
 * fields in a fixed order, those it lacks left out rather than null; one line,
 * ending in `\n`. JSON leaves U+2028 and U+2029 as they are, and a reader in
 * Python that splits with `splitlines()` would break a line there, so they are
 * written escaped (a page's words never hold one: they are made `\n` first).
 */
export function actLine(intent: Intent, id: string, at: string, artifact: string): string {
  const line: Record<string, string | number> = { v: 1, id, at, artifact, action: intent.action, item: intent.item }
  for (const key of ['label', 'to', 'choice', 'text'] as const) if (intent[key] !== undefined) line[key] = intent[key] as string
  return `${JSON.stringify(line).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')}\n`
}

/** An act as its line says it, read back. */
export interface LoggedAct {
  id: string
  at: string
  action: ActAction
  item: string
  label?: string
}

const ACT_ID = /^[a-z0-9]{6,32}$/

/**
 * An action log, read: each whole line Lanes could have written, in order —
 * a last line with no `\n` after it is still being written, and a line that is
 * not one of Lanes' is passed over.
 */
export function readLog(raw: string): LoggedAct[] {
  const out: LoggedAct[] = []
  const lines = raw.split('\n')
  lines.pop()
  for (const line of lines) {
    let v: unknown
    try {
      v = JSON.parse(line)
    } catch {
      continue
    }
    if (!isRecord(v) || v.v !== 1 || typeof v.id !== 'string' || !ACT_ID.test(v.id) || typeof v.at !== 'string') continue
    if (typeof v.action !== 'string' || !(ACTIONS as readonly string[]).includes(v.action) || typeof v.item !== 'string') continue
    const act: LoggedAct = { id: v.id, at: v.at.slice(0, 40), action: v.action as ActAction, item: v.item.slice(0, ITEM_MAX) }
    if (typeof v.label === 'string') act.label = v.label.slice(0, LABEL_MAX)
    out.push(act)
  }
  return out
}

/** How an act stands: not yet settled by the reader, or as the reader says. */
export type ActState = 'pending' | 'applied' | 'failed' | 'skipped'
/** What the reader may say of an act. */
export interface Settled {
  state: Exclude<ActState, 'pending'>
  say?: string
  settled?: string
}
/** The most of a status file Lanes reads. */
export const STATUS_MAX = 256 * 1024
/** The longest thing a reader may say of an act, as the page is told it. */
export const SAY_MAX = 200
const SETTLED: readonly string[] = ['applied', 'failed', 'skipped']

/**
 * A reader's status file, read: by id, how each act stands, from `{ v: 1,
 * acts: { <id>: { state, at?, say? } } }`. An entry whose state is not one of
 * the three, or whose id is not one Lanes mints, is passed over; `say` is
 * folded to one line and cut to 200, since it is only shown; `at` is kept up
 * to 40 characters. No file is no statuses; a file over 256 KiB, or one that
 * does not read as this, is 'bad' — and never written over, since it is the
 * reader's.
 */
export function readStatus(raw: string | null): Map<string, Settled> | 'bad' {
  const out = new Map<string, Settled>()
  if (raw === null) return out
  if (raw.length > STATUS_MAX) return 'bad'
  let v: unknown
  try {
    v = JSON.parse(raw)
  } catch {
    return 'bad'
  }
  if (!isRecord(v) || v.v !== 1 || !isRecord(v.acts)) return 'bad'
  for (const [id, e] of Object.entries(v.acts)) {
    if (!ACT_ID.test(id) || !isRecord(e) || typeof e.state !== 'string' || !SETTLED.includes(e.state)) continue
    const s: Settled = { state: e.state as Settled['state'] }
    if (typeof e.say === 'string') {
      const say = oneLine(e.say).slice(0, SAY_MAX)
      if (say) s.say = say
    }
    if (typeof e.at === 'string' && e.at) s.settled = e.at.slice(0, 40)
    out.set(id, s)
  }
  return out
}

/** One of a page's acts and how it stands, as the page is told it (`onStatus`). */
export interface ActStatus extends LoggedAct {
  state: ActState
  say?: string
  settled?: string
}

/** The most acts a page is told of: the newest. */
export const ACTS_TOLD = 500

/**
 * What main answers the window's tick about an artifact's acts: that nothing
 * changed since `stamp` — the log's and the status file's size and time —
 * or each act and how it stands, the newest 500, with how many there are in
 * all, how many its reader has yet to settle, and whether its status file
 * could not be read (every act then pending).
 */
export type ActsAnswer =
  | { stamp: string; same: true }
  | { stamp: string; acts: ActStatus[]; total: number; waiting: number; unreadable: boolean }

/** What the window keeps of an artifact's acts, for its line and its details: how many, how many waiting, and whether the status file reads. */
export interface ActsSummary {
  total: number
  waiting: number
  unreadable: boolean
}

/** A page's acts, newest last, each with how its reader says it stands — `pending` where it says nothing. */
export function actsWithStatus(log: readonly LoggedAct[], status: ReadonlyMap<string, Settled>): ActStatus[] {
  return log.slice(-ACTS_TOLD).map((a) => {
    const s = status.get(a.id)
    return s ? { ...a, ...s } : { ...a, state: 'pending' }
  })
}

/**
 * An action log shortened by what its reader has settled: every line whose id
 * the status file settles goes, and every other line — one Lanes cannot read
 * included, since it is not Lanes' to throw away — stays, in order.
 */
export function shortenLog(raw: string, status: ReadonlyMap<string, Settled>): string {
  const lines = raw.split('\n')
  const tail = lines.pop() ?? ''
  const kept = lines.filter((line) => {
    try {
      const v = JSON.parse(line) as unknown
      return !(isRecord(v) && typeof v.id === 'string' && status.has(v.id))
    } catch {
      return true
    }
  })
  return kept.map((l) => `${l}\n`).join('') + tail
}

/* ---------- what a page keeps ---------- */

/**
 * WHAT A PAGE KEEPS (`window.lanes.state` in the page): one plain object of
 * JSON, its own, kept by main in `.lanes/artifact-state/<the artifact's
 * path>.json` and handed back to that page alone. A page has no storage of
 * the browser's — it has no origin of its own — so this is the one place a
 * view, a filter or a fold it was left in outlasts a reload.
 */
export const STATE_MAX = 64 * 1024
/** How deep a page's state may nest. */
export const STATE_DEPTH = 100
/** The least time between two writes of one page's state: the newest set in between wins. */
export const STATE_GAP_MS = 1000

/** Why a page's state was not kept, or not read. */
export type StateRefusal = 'no-input' | 'not-json' | 'too-big' | 'unreadable' | 'not-ready' | 'refused' | 'failed'
/** What `state.get` is answered by main: the state, none, or why not. */
export type StateGot = { ok: true; value: Record<string, unknown> | null } | { ok: false; reason: StateRefusal }
/** What `state.set` is answered. */
export type StateSet = { ok: true } | { ok: false; reason: StateRefusal }

/** Where a page's state is kept — main's own derivation, never handed in. */
export function statePathOf(rel: string): string {
  return `.lanes/artifact-state/${rel}.json`
}

/** How deep a string of JSON nests, read without recursion: brackets outside strings. */
function depthOf(raw: string): number {
  let depth = 0
  let most = 0
  let inString = false
  for (let i = 0; i < raw.length; i += 1) {
    const c = raw.charCodeAt(i)
    if (inString) {
      if (c === 0x5c) i += 1
      else if (c === 0x22) inString = false
    } else if (c === 0x22) inString = true
    else if (c === 0x7b || c === 0x5b) most = Math.max(most, ++depth)
    else if (c === 0x7d || c === 0x5d) depth -= 1
  }
  return most
}

/**
 * A page's state as the agent handed it over, read: a string of at most
 * 64 KiB, of JSON that nests at most 100 deep and is a plain object at the
 * top — an array, a string, `null` or a number are not. Answered as JSON
 * again, written by main's own `JSON.stringify`, so what is kept is what was
 * read and nothing the page made of it.
 */
export function readPageState(raw: unknown): { ok: true; json: string } | { ok: false; reason: 'not-json' | 'too-big' } {
  if (typeof raw !== 'string') return { ok: false, reason: 'not-json' }
  if (raw.length > STATE_MAX) return { ok: false, reason: 'too-big' }
  if (depthOf(raw) > STATE_DEPTH) return { ok: false, reason: 'not-json' }
  try {
    const v = JSON.parse(raw) as unknown
    if (!isPlain(v)) return { ok: false, reason: 'not-json' }
    const json = JSON.stringify(v)
    return json.length > STATE_MAX ? { ok: false, reason: 'too-big' } : { ok: true, json }
  } catch {
    return { ok: false, reason: 'not-json' }
  }
}

/** A state file, written: `v`, the artifact, when, and the state — two spaces in, a line at its end. */
export function stateFile(rel: string, at: string, json: string): string {
  return `${JSON.stringify({ v: 1, artifact: rel, at, state: JSON.parse(json) as unknown }, null, 2)}\n`
}

/**
 * A state file, read: the state it keeps as JSON, or 'bad' for one that does
 * not read as one — not JSON, another version, a state that is no plain
 * object, or one bigger than a page may keep. Never written over then.
 */
export function readStateFile(raw: string): string | 'bad' {
  try {
    const v = JSON.parse(raw) as unknown
    if (!isRecord(v) || v.v !== 1 || !isPlain(v.state)) return 'bad'
    const json = JSON.stringify(v.state)
    return json.length > STATE_MAX ? 'bad' : json
  } catch {
    return 'bad'
  }
}

/* ---------- the whole pane ---------- */

/** How many pages are remembered as drawn with the whole pane — the last ones put there. */
export const FULL_MAX = 64

/**
 * The artifacts a state file says are drawn with the whole pane: its paths,
 * the last {@link FULL_MAX}. A file from before each page kept its own said
 * one switch for all of them, `artifactFull`; on, it is taken to mean home's —
 * the page most likely left that way — and nothing else.
 */
export function fullIn(saved: { fullArtifacts?: unknown; artifactFull?: unknown; homeArtifact?: unknown }): string[] {
  if (Array.isArray(saved.fullArtifacts)) {
    return saved.fullArtifacts.filter((p): p is string => typeof p === 'string').slice(-FULL_MAX)
  }
  return saved.artifactFull === true && typeof saved.homeArtifact === 'string' ? [saved.homeArtifact] : []
}

/**
 * The list with one page put in it — last, as the latest — or taken out.
 * A new list either way, and never longer than {@link FULL_MAX}.
 */
export function fullWith(list: readonly string[], path: string, on: boolean): string[] {
  const rest = list.filter((p) => p !== path)
  return (on ? [...rest, path] : rest).slice(-FULL_MAX)
}

/* ---------- the window's keys, from inside a page ---------- */

/**
 * THE WINDOW'S KEYS, WITH THE CARET IN A PAGE. A page is a document of its
 * own, and the window hears nothing typed in it — so with the page given the
 * whole pane, or the whole window, the keys that find your way around would
 * all go dead the moment you clicked it. These are those keys, and the agent
 * passes each on that the page did not take for itself:
 *
 *  - ⌘K the palette, ⌘O the pages; ⌘1–9 a tab; ⌃⇥ and ⌃⇧⇥ the next tab and
 *    the last; ⌘T a new tab, ⇧⌘T the tab just closed, ⌘N a new note; ⌘[ and
 *    ⌘] back and forward; ⌥⌘1–9 a page starred;
 *  - ⌥1 the rail, ⌥2 the second pane, ⌥3 the page and the whole window, ⌥5
 *    the graph, ⌥6 the Pages bar, ⌥0 the bars folded away, ⌥⇥ the other
 *    pane — the ⌥ ones not while the caret is in a field of the page, where
 *    ⌥ and a digit type a character.
 *
 * ⌥4 and ⌥⌘M have words of their own (`homeKey`, `commentKey`). ⌘W, ⌘R and
 * the rest of the menu's keys never needed passing: the menu hears them
 * wherever the caret is. Each acts on the page's own pane, whichever pane
 * was clicked last: the caret is in the page, so the page's pane is the one
 * you are in.
 */
export const WINDOW_KEYS = [
  'mod+k',
  'mod+o',
  'mod+t',
  'mod+shift+t',
  'mod+n',
  'mod+[',
  'mod+]',
  'mod+alt+1',
  'mod+alt+2',
  'mod+alt+3',
  'mod+alt+4',
  'mod+alt+5',
  'mod+alt+6',
  'mod+alt+7',
  'mod+alt+8',
  'mod+alt+9',
  'mod+1',
  'mod+2',
  'mod+3',
  'mod+4',
  'mod+5',
  'mod+6',
  'mod+7',
  'mod+8',
  'mod+9',
  'ctrl+tab',
  'ctrl+shift+tab',
  'alt+1',
  'alt+2',
  'alt+3',
  'alt+5',
  'alt+6',
  'alt+7',
  'alt+8',
  'alt+9',
  'alt+0',
  'alt+tab'
] as const
export type WindowKey = (typeof WINDOW_KEYS)[number]

/** What of a keydown says which chord it is — a keydown's own fields, and the keydown made again from a chord. */
export interface Chord {
  key: string
  code: string
  metaKey: boolean
  altKey: boolean
  ctrlKey: boolean
  shiftKey: boolean
}

/**
 * Which of the window's keys a keydown is, or null. By the physical key
 * (`code`) wherever ⌥ could have changed what `key` says — ⌥3 arrives as £,
 * or as ¶ on another layout — and `typing`: the caret in a field, where an ⌥
 * chord is a character and stays the page's.
 */
export function windowKeyOf(e: Chord, typing: boolean): WindowKey | null {
  const digit = /^Digit([1-9])$/.exec(e.code)?.[1]
  const tab = e.key === 'Tab' || e.code === 'Tab'
  if (e.metaKey && e.altKey && !e.ctrlKey && !e.shiftKey && digit) return `mod+alt+${digit}` as WindowKey
  if (e.metaKey && !e.altKey && !e.ctrlKey) {
    if (!e.shiftKey && (e.code === 'KeyK' || e.key.toLowerCase() === 'k')) return 'mod+k'
    if (!e.shiftKey && (e.code === 'KeyO' || e.key.toLowerCase() === 'o')) return 'mod+o'
    if (!e.shiftKey && (e.code === 'BracketLeft' || e.key === '[')) return 'mod+['
    if (!e.shiftKey && (e.code === 'BracketRight' || e.key === ']')) return 'mod+]'
    if (e.code === 'KeyT' || e.key.toLowerCase() === 't') return e.shiftKey ? 'mod+shift+t' : 'mod+t'
    if (!e.shiftKey && (e.code === 'KeyN' || e.key.toLowerCase() === 'n')) return 'mod+n'
    if (!e.shiftKey && digit) return `mod+${digit}` as WindowKey
    return null
  }
  if (e.ctrlKey && !e.metaKey && !e.altKey && tab) return e.shiftKey ? 'ctrl+shift+tab' : 'ctrl+tab'
  if (e.altKey && !e.metaKey && !e.ctrlKey && !e.shiftKey && !typing) {
    if (tab) return 'alt+tab'
    // ⌥7 to ⌥9: a plugin's section, as its manifest asks (shared/plugins.ts).
    if (digit === '1' || digit === '2' || digit === '3' || digit === '5' || digit === '6' || digit === '7' || digit === '8' || digit === '9')
      return `alt+${digit}` as WindowKey
    if (e.code === 'Digit0') return 'alt+0'
  }
  return null
}

/** The keydown the window runs for a chord a page passed on: as it would have come, typed in the window. */
export function windowKeyEvent(k: WindowKey): Chord & { bubbles: true; cancelable: true } {
  const [mods, last] = [k.split('+').slice(0, -1), k.split('+').pop() as string]
  const digit = /^[0-9]$/.test(last)
  return {
    key: last === 'tab' ? 'Tab' : last,
    code:
      last === 'tab'
        ? 'Tab'
        : last === '['
          ? 'BracketLeft'
          : last === ']'
            ? 'BracketRight'
            : digit
              ? `Digit${last}`
              : `Key${last.toUpperCase()}`,
    metaKey: mods.includes('mod'),
    altKey: mods.includes('alt'),
    ctrlKey: mods.includes('ctrl'),
    shiftKey: mods.includes('shift'),
    bubbles: true,
    cancelable: true
  }
}

/* ---------- bookmarks: the pages starred ---------- */

/** How many starred pages have a key of their own: ⌥⌘1 to ⌥⌘9. */
export const STARRED_KEYS = 9

/**
 * The pages starred, in the order they were given — the order the rail's
 * Starred card, the Pages bar and ⌥⌘1–9 all count them in, so ⌥⌘2 is the
 * second everywhere: starred last unless put elsewhere (`movePageStar`). Stars are kept for threads, notes and pages in
 * one store; only those that are pages of the vault now are pages here, so a
 * page deleted or moved is no row and takes no number.
 */
export function starredPagesOf(marks: readonly string[], pages: ReadonlySet<string>): string[] {
  const out: string[] = []
  for (const m of marks) if (pages.has(m) && !out.includes(m)) out.push(m)
  return out
}

/**
 * The starred pages put in a new order: `path` moved to place `to` among
 * them (0 is first, and ⌥⌘1), the rest keeping theirs. The order lives in
 * the one store of stars, so it is written back there: the places in `marks`
 * that held pages hold them in the new order, and every thread and note
 * starred stays where it was. A page starred twice keeps its first place
 * only; a page not starred, or gone from the vault, changes nothing. The list
 * handed in is left alone.
 */
export function movePageStar(marks: readonly string[], pages: ReadonlySet<string>, path: string, to: number): string[] {
  const order = starredPagesOf(marks, pages)
  const from = order.indexOf(path)
  if (from === -1) return [...marks]
  order.splice(from, 1)
  order.splice(Math.max(0, Math.min(order.length, Math.round(to))), 0, path)
  const seen = new Set<string>()
  const out: string[] = []
  let n = 0
  for (const m of marks) {
    if (!pages.has(m)) {
      out.push(m)
      continue
    }
    if (seen.has(m)) continue
    seen.add(m)
    out.push(order[n++])
  }
  return out
}

/**
 * What each page is called on a tile of the Pages strip, where there is room
 * for a letter or two: one letter each — the first of its first word — while
 * no two of them share one; two each where any do — the first letters of its
 * first two words, or the first two of a one-word title — so the tiles stay
 * alike. Read from the titles as shown (a page's `<title>`, else its file
 * name), with a file's extension and anything but letters and digits left out.
 */
export function monogramsOf(titles: readonly string[]): string[] {
  const words = (s: string): string[] =>
    s
      .replace(/\.html?$/i, '')
      .split(/[^\p{L}\p{N}]+/u)
      .filter(Boolean)
  const one = (s: string): string => (words(s)[0]?.[0] ?? '·').toUpperCase()
  const two = (s: string): string => {
    const w = words(s)
    if (w.length > 1) return (w[0][0] + w[1][0]).toUpperCase()
    const first = w[0] ?? '·'
    return first.length > 1 ? first[0].toUpperCase() + first[1].toLowerCase() : first.toUpperCase()
  }
  const ones = titles.map(one)
  return new Set(ones).size === ones.length ? ones : titles.map(two)
}

/**
 * Whether the window may take a snapshot of the part of it a page is drawn
 * in: whole pixels, at least 40 each way, and inside the window. Main asks
 * it of the rectangle the window names before anything is captured.
 */
export function shotRectOk(r: unknown, width: number, height: number): r is Rect {
  if (typeof r !== 'object' || r === null) return false
  const { x, y, w, h } = r as Record<string, unknown>
  const whole = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v)
  if (!whole(x) || !whole(y) || !whole(w) || !whole(h)) return false
  return x >= 0 && y >= 0 && w >= 40 && h >= 40 && x + w <= width + 1 && y + h <= height + 1
}
