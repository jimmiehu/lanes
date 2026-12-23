// THE LINK: THE ONE PROGRAM OF LANES' THAT LISTENS, AND ONLY TO YOUR IPHONE.
//
// Lanes' own code makes no network call (checks/no-network.mjs). With
// Settings → iPhone switched on, main starts this program with Electron's own
// Node (ELECTRON_RUN_AS_NODE) and talks to it over stdin and stdout, one line
// of JSON at a time. This program does the listening, and nothing else:
//
//  - It listens on this Mac's Tailscale address (100.64.0.0/10) and on no
//    other. No Tailscale, no listening: it says so, and looks again every ten
//    seconds. A check may ask for the loopback address instead.
//  - Every request carries the phone's key (`Authorization: Bearer …`), held
//    to a digest of the one main handed over, in constant time. Without it the
//    answer is 401 and nothing reaches main; thirty refusals in a minute and
//    it stops listening to anyone for that minute.
//  - What it is asked goes to main as { t: 'req', id, op, args } and main's
//    answer comes back as { t: 'res', id, … }. It knows the routes and the
//    size of a body. What a request may SAY is main's to decide
//    (src/shared/link.ts), against the same functions the window uses.
//  - GET /v1/events is a stream of server-sent events: every thread's turn as
//    it happens, a Guarded question as it is asked.
//  - When main goes — stdin closes — it goes too.
//
// Plain JavaScript with no dependency, so it runs as shipped:
//   ELECTRON_RUN_AS_NODE=1 <Lanes>/Contents/MacOS/Lanes lanes-link.mjs
import http from 'node:http'
import os from 'node:os'
import readline from 'node:readline'
import { createHash, timingSafeEqual } from 'node:crypto'
import { pathToFileURL } from 'node:url'

const MAX_BODY = 256 * 1024
/** A note written back from the phone (src/shared/link.ts NOTE_EDIT_MAX, as JSON); a meeting with its transcript. */
const MAX_NOTE = 4 * 1024 * 1024
/** A photo or a recording, as base64 (ATTACH_MAX, 12 MB, once decoded); a piece of a meeting's recording (8 MB). */
const MAX_ATTACH = 17 * 1024 * 1024
const WAIT_MS = 30_000
const SAY_WAIT_MS = 90_000
const HEARTBEAT_MS = 20_000
const LOOK_AGAIN_MS = 10_000
const MISSES_PER_MINUTE = 30

const ID = '([0-9a-f-]{36})'
const ROUTES = [
  ['GET', /^\/v1\/hello$/, 'hello'],
  ['GET', /^\/v1\/threads$/, 'threads'],
  ['POST', /^\/v1\/threads$/, 'start'],
  ['GET', new RegExp(`^/v1/threads/${ID}$`), 'thread'],
  ['POST', new RegExp(`^/v1/threads/${ID}/send$`), 'send'],
  ['POST', new RegExp(`^/v1/threads/${ID}/answer$`), 'answer'],
  ['POST', new RegExp(`^/v1/threads/${ID}/stop$`), 'stop'],
  ['GET', /^\/v1\/notes$/, 'notes'],
  ['POST', /^\/v1\/notes$/, 'newNote'],
  ['GET', /^\/v1\/note$/, 'note'],
  ['POST', /^\/v1\/note$/, 'noteWrite'],
  ['POST', /^\/v1\/attach$/, 'attach'],
  ['GET', /^\/v1\/media$/, 'media'],
  ['POST', /^\/v1\/say$/, 'say'],
  ['POST', /^\/v1\/voice-notes$/, 'voiceNote'],
  ['POST', /^\/v1\/meetings\/part$/, 'meetingPart'],
  ['POST', /^\/v1\/meetings$/, 'meeting'],
  ['POST', /^\/v1\/recordings$/, 'recording'],
  ['GET', /^\/v1\/recordings\/state$/, 'recordingState'],
  ['GET', new RegExp(`^/v1/threads/${ID}/linked$`), 'threadLinked'],
  ['GET', /^\/v1\/path\/threads$/, 'pathThreads'],
  ['GET', /^\/v1\/pages$/, 'pages'],
  ['GET', /^\/v1\/page$/, 'page'],
  ['GET', /^\/v1\/page\/shot$/, 'pageShot'],
  ['POST', /^\/v1\/page\/act$/, 'pageAct'],
  ['GET', /^\/v1\/page\/acts$/, 'pageActs'],
  ['GET', /^\/v1\/page\/state$/, 'pageStateGet'],
  ['POST', /^\/v1\/page\/state$/, 'pageStateSet'],
  ['POST', /^\/v1\/page\/star$/, 'pageStar']
]

/** The headers main may set on a file it hands over, and nothing else. */
const FILE_HEADERS = new Set(['content-security-policy', 'x-content-type-options', 'x-shot-at'])

/** What main asked for: { host: 'tailnet' | 'loopback', port }. */
let want = null
/** sha256 of the phone's key. */
let key = null
let server = null
let host = null
let retry = null
let seq = 0
const waiting = new Map()
const streams = new Set()
let misses = []

const tell = (o) => {
  try {
    process.stdout.write(JSON.stringify(o) + '\n')
  } catch {
    process.exit(0)
  }
}
const digest = (s) => createHash('sha256').update(String(s)).digest()

/** The same rule as src/shared/link.ts `tailnetAddress`; checks/link.mjs holds the two to each other. */
export function tailnet(ifaces = os.networkInterfaces()) {
  for (const list of Object.values(ifaces)) {
    for (const i of list ?? []) {
      const v4 = i.family === 'IPv4' || i.family === 4
      const m = /^100\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(i.address)
      if (v4 && !i.internal && m && +m[1] >= 64 && +m[1] <= 127) return i.address
    }
  }
  return null
}

function json(res, status, body) {
  const text = JSON.stringify(body ?? null)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(text),
    'cache-control': 'no-store'
  })
  res.end(text)
}

function authorized(req) {
  const h = req.headers.authorization
  if (!key || typeof h !== 'string' || !h.startsWith('Bearer ')) return false
  return timingSafeEqual(digest(h.slice(7).trim()), key)
}

function throttled() {
  const now = Date.now()
  misses = misses.filter((t) => now - t < 60_000)
  return misses.length >= MISSES_PER_MINUTE
}

function readBody(req, max = MAX_BODY) {
  return new Promise((resolve) => {
    const parts = []
    let size = 0
    req.on('data', (c) => {
      size += c.length
      if (size > max) {
        resolve({ tooBig: true })
        req.destroy()
      } else parts.push(c)
    })
    req.on('end', () => {
      const text = Buffer.concat(parts).toString('utf8')
      if (!text.trim()) return resolve({ body: {} })
      try {
        resolve({ body: JSON.parse(text) })
      } catch {
        resolve({ bad: true })
      }
    })
    req.on('error', () => resolve({ bad: true }))
  })
}

function stream(req, res) {
  res.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-store',
    connection: 'keep-alive'
  })
  res.write('retry: 3000\n\n')
  streams.add(res)
  tell({ t: 'phones', n: streams.size })
  req.on('close', () => {
    streams.delete(res)
    tell({ t: 'phones', n: streams.size })
  })
}

function broadcast(event) {
  if (!event || typeof event.type !== 'string') return
  const line = `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`
  for (const s of streams) s.write(line)
}

async function onRequest(req, res) {
  if (throttled()) return json(res, 429, { error: 'too-many' })
  if (!authorized(req)) {
    misses.push(Date.now())
    return json(res, 401, { error: 'key' })
  }
  const url = new URL(req.url ?? '/', 'http://link')
  if (req.method === 'GET' && url.pathname === '/v1/events') return stream(req, res)
  const route = ROUTES.find(([m, re]) => m === req.method && re.test(url.pathname))
  if (!route) return json(res, 404, { error: 'route' })
  const [, re, op] = route
  const thread = re.exec(url.pathname)?.[1] ?? null
  let body = {}
  if (req.method === 'POST') {
    const got = await readBody(req, op === 'attach' || op === 'meetingPart' ? MAX_ATTACH : op === 'noteWrite' || op === 'meeting' ? MAX_NOTE : MAX_BODY)
    if (got.tooBig) return json(res, 413, { error: 'too-big' })
    if (got.bad) return json(res, 400, { error: 'json' })
    body = got.body
  }
  const id = ++seq
  const timer = setTimeout(() => settle({ id, ok: false, status: 504, error: 'mac-slow' }), op === 'say' ? SAY_WAIT_MS : WAIT_MS)
  waiting.set(id, { res, timer })
  tell({ t: 'req', id, op, args: { thread, body, query: Object.fromEntries(url.searchParams) } })
}

function settle(msg) {
  const w = waiting.get(msg.id)
  if (!w) return
  waiting.delete(msg.id)
  clearTimeout(w.timer)
  if (w.res.writableEnded) return
  if (msg.ok && typeof msg.audio === 'string') {
    const bytes = Buffer.from(msg.audio, 'base64')
    w.res.writeHead(200, { 'content-type': msg.type || 'audio/mpeg', 'content-length': bytes.length, 'cache-control': 'no-store' })
    return w.res.end(bytes)
  }
  // A file: a page, what it loads, a picture of it. Its type and a few named headers from main; no others.
  if (msg.ok && typeof msg.bytes === 'string') {
    const bytes = Buffer.from(msg.bytes, 'base64')
    const extra = {}
    for (const [k, v] of Object.entries(msg.headers && typeof msg.headers === 'object' ? msg.headers : {})) {
      if (FILE_HEADERS.has(k.toLowerCase()) && typeof v === 'string') extra[k.toLowerCase()] = v
    }
    w.res.writeHead(200, { ...extra, 'content-type': msg.type || 'application/octet-stream', 'content-length': bytes.length, 'cache-control': 'no-store' })
    return w.res.end(bytes)
  }
  if (msg.ok) return json(w.res, msg.status ?? 200, msg.data ?? null)
  json(w.res, msg.status ?? 400, { error: msg.error ?? 'refused' })
}

function stop() {
  if (retry) clearTimeout(retry)
  retry = null
  for (const s of streams) s.end()
  streams.clear()
  if (server) server.close()
  server = null
  host = null
}

function listen() {
  retry = null
  if (!want) return
  const at = want.host === 'loopback' ? '127.0.0.1' : tailnet()
  if (!at) {
    tell({ t: 'trouble', why: 'no-tailscale' })
    retry = setTimeout(listen, LOOK_AGAIN_MS)
    return
  }
  const s = http.createServer((req, res) => {
    onRequest(req, res).catch(() => {
      if (!res.writableEnded) json(res, 500, { error: 'link' })
    })
  })
  s.on('error', (err) => {
    tell({ t: 'trouble', why: err && err.code === 'EADDRINUSE' ? 'port-taken' : 'failed', detail: String(err && err.message) })
    if (server === s) server = null
    host = null
    retry = setTimeout(listen, LOOK_AGAIN_MS)
  })
  s.listen(want.port, at, () => {
    server = s
    host = at
    tell({ t: 'listening', host: at, port: want.port })
  })
}

/** Run, not imported: checks/link.mjs imports `tailnet` alone. */
function main() {
  // Tailscale can go down, come back, or come back with another address: the
  // link follows it rather than holding a socket on an address that is gone.
  setInterval(() => {
    if (!want || want.host !== 'tailnet' || retry) return
    const now = tailnet()
    if (now !== host) {
      stop()
      listen()
    }
  }, LOOK_AGAIN_MS).unref()

  setInterval(() => {
    for (const s of streams) s.write(': still here\n\n')
  }, HEARTBEAT_MS).unref()

  const lines = readline.createInterface({ input: process.stdin })
  lines.on('line', (line) => {
    let msg
    try {
      msg = JSON.parse(line)
    } catch {
      return
    }
    if (msg.t === 'init') {
      if (typeof msg.token !== 'string' || !Number.isInteger(msg.port)) return tell({ t: 'trouble', why: 'failed', detail: 'init' })
      key = digest(msg.token)
      want = { host: msg.host === 'loopback' ? 'loopback' : 'tailnet', port: msg.port }
      stop()
      listen()
    } else if (msg.t === 'token') {
      // A new phone paired: the old key stops working, and so does its stream.
      if (typeof msg.token === 'string') key = digest(msg.token)
      for (const s of streams) s.end()
      streams.clear()
      tell({ t: 'phones', n: 0 })
    } else if (msg.t === 'res') {
      settle(msg)
    } else if (msg.t === 'event') {
      broadcast(msg.event)
    } else if (msg.t === 'stop') {
      stop()
      process.exit(0)
    }
  })
  lines.on('close', () => {
    stop()
    process.exit(0)
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main()
