// LANES MAKES NO NETWORK CALLS — read off the source, and off the page's policy.
//
// The claim is the README's, and it is unconditional: the app talks to the
// `claude` CLI on this Mac and to the files in the vault, and to nothing else.
// The CLI makes its own calls; the app never does. Two fences hold it:
//
//  - MAIN has no policy around it, so its code is the fence. Every source file
//    in src/ is parsed (TypeScript's own parser — comments and strings are not
//    code, so an `https://` in a sentence or a user-visible link is not a call)
//    and none may import a network module (`http`, `https`, `http2`, `net`,
//    `tls`, `dgram`, `dns`, `undici`, `ws`, `axios`, `node-fetch`), take
//    electron's `net`, `autoUpdater` or `crashReporter`, or name a network
//    API: `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `sendBeacon`,
//    `RTCPeerConnection`, `WebTransport`, `downloadURL`.
//  - THE PAGE has its Content-Security-Policy (src/renderer/index.html): no
//    source in it names a remote host or a network scheme, and it closes
//    what `default-src` does not reach — `object-src`, `base-uri` and
//    `form-action` are `'none'`, and `frame-src` is exactly `lanes-artifact:`
//    and `lanes-plugin:`, the two frames the window holds: an artifact's page
//    and a plugin's screen, each served by main (a plugin's under a policy
//    that reaches nothing, src/shared/plugins.ts).
//    `connect-src` is left to fall back to `default-src 'self'`, which is what
//    lets Vite's own socket work in development and nothing else. Red before:
//    the four were not there; and for `frame-src`, it was `'none'`.
//  - THE SESSION has a fence (src/main/index.ts): every `http:`, `https:`,
//    `ws:` and `wss:` request any page makes is put to `fenceAllows`
//    (src/shared/artifacts.ts) before it goes, so the rule holds even for a
//    page that got past a policy. Red before: there was none.
//  - ONE PROGRAM LANES STARTS MAY REACH ONE HOST: read aloud in an ElevenLabs
//    voice hands each line to `curl` (src/main/voice.ts), as *Check for
//    updates* hands its fetch to git. No other file in src/ names curl; the
//    config it is given (`curlConfig`, src/shared/eleven.ts) refuses any URL
//    but https to `api.elevenlabs.io`, allows only https (`proto =https`), and
//    carries the key on stdin, not the command line; and voice.ts sends
//    nothing unless main's own state has the switch on. Red before: there was
//    no voice.ts.
//  - ONE PROGRAM LANES STARTS MAY LISTEN, AND ONLY FOR YOUR PHONE: with
//    Settings → iPhone switched on, main starts the link
//    (`link/lanes-link.mjs`, src/main/link.ts). It is no file of src/ — it is
//    a program Lanes runs, like curl — and it takes `http` and nothing else.
//    It listens on the Tailscale address (100.64.0.0/10) or, for a check, on
//    the loopback, and never on every address; it asks every request for the
//    phone's key before anything reaches main. Only src/main/link.ts names
//    it, and main starts it only when its own state has the switch on.
//    checks/link.mjs holds what it does. Red before: there was no link.
//  - AN ARTIFACT'S PAGE is served under `artifactHeaders` (src/main/artifacts.ts),
//    which carry `artifactCsp`,
//    whose policy with the switch off — as on a new install — connects to
//    nothing: `connect-src 'none'`. Red before: there were no artifacts.
//    With it on, the page connects to `https:` and to nothing else — not to
//    `lanes-artifact:`, so nothing a page hears from Lanes comes but by its
//    agent's port. Red by mutation: `lanes-artifact:` put in `connect-src`.
//
//   node checks/no-network.mjs
import ts from 'typescript'
import { readFile, readdir } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const src = join(root, 'src')

let pass = 0
let fail = 0
const ok = (name, good, detail = '') => {
  if (good) pass += 1
  else {
    fail += 1
    console.log(`  FAIL ${name}${detail ? `\n       ${detail}` : ''}`)
  }
}

/* ---------- the code ---------- */

const MODULES = new Set(['http', 'https', 'http2', 'net', 'tls', 'dgram', 'dns', 'dns/promises', 'undici', 'ws', 'axios', 'node-fetch'])
const ELECTRON = new Set(['net', 'autoUpdater', 'crashReporter', 'netLog'])
const APIS = new Set([
  'fetch',
  'XMLHttpRequest',
  'WebSocket',
  'EventSource',
  'sendBeacon',
  'RTCPeerConnection',
  'WebTransport',
  'downloadURL',
  'autoUpdater',
  'crashReporter'
])
const network = (spec) => MODULES.has(spec.replace(/^node:/, ''))

async function* files(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    if (e.isDirectory()) yield* files(p)
    else if (/\.(ts|tsx|js|mjs|cjs|jsx)$/.test(e.name)) yield p
  }
}

const hits = []
let scanned = 0
for await (const file of files(src)) {
  scanned += 1
  const text = await readFile(file, 'utf8')
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const at = (node, what) => {
    const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf))
    hits.push(`${relative(root, file)}:${line + 1} ${what}`)
  }
  const visit = (node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      const spec = node.moduleSpecifier.text
      if (network(spec)) at(node, `imports '${spec}'`)
      if (spec === 'electron' && ts.isImportDeclaration(node)) {
        const named = node.importClause?.namedBindings
        if (named && ts.isNamedImports(named)) {
          for (const el of named.elements) {
            const name = (el.propertyName ?? el.name).text
            if (ELECTRON.has(name)) at(el, `takes electron's '${name}'`)
          }
        }
      }
    }
    if (ts.isCallExpression(node) && node.arguments.length && ts.isStringLiteral(node.arguments[0])) {
      const callee = node.expression
      const loads = callee.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(callee) && callee.text === 'require')
      if (loads && network(node.arguments[0].text)) at(node, `loads '${node.arguments[0].text}'`)
    }
    if (ts.isIdentifier(node) && APIS.has(node.text)) at(node, `names ${node.text}`)
    if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'electron' && ELECTRON.has(node.name.text)) {
      at(node, `reaches electron.${node.name.text}`)
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
}
ok(`the source is there to read (${scanned} files)`, scanned > 50)
ok('no network API anywhere in src/', hits.length === 0, hits.join('\n       '))

/* ---------- the page's policy ---------- */

const html = await readFile(join(src, 'renderer/index.html'), 'utf8')
const meta = html.match(/http-equiv="Content-Security-Policy"\s+content="([^"]*)"/i)
ok('the page carries a Content-Security-Policy', Boolean(meta))
const policy = new Map()
for (const part of (meta?.[1] ?? '').split(';')) {
  const [name, ...sources] = part.trim().split(/\s+/)
  if (name) policy.set(name.toLowerCase(), sources)
}
const says = (name) => JSON.stringify(policy.get(name) ?? null)
ok("default-src is 'self'", says('default-src') === JSON.stringify(["'self'"]), `default-src ${says('default-src')}`)
ok("script-src is 'self'", says('script-src') === JSON.stringify(["'self'"]), `script-src ${says('script-src')}`)
for (const name of ['object-src', 'base-uri', 'form-action']) {
  ok(`${name} is 'none'`, says(name) === JSON.stringify(["'none'"]), `${name} ${says(name)}`)
}
ok('frame-src is exactly lanes-artifact: lanes-plugin:', says('frame-src') === JSON.stringify(['lanes-artifact:', 'lanes-plugin:']), `frame-src ${says('frame-src')}`)
ok("connect-src falls back to default-src", !policy.has('connect-src') || says('connect-src') === JSON.stringify(["'self'"]), `connect-src ${says('connect-src')}`)
// No source anywhere in it reaches off this machine: no host, no wildcard, no
// network scheme. `data:` (images carried inline) and the quoted keywords are
// the only things a source may be besides 'self'.
// And `lanes-artifact:` is the window's only in `frame-src`; `lanes-media:`,
// main's own scheme for a note's pictures, sounds and films from the vault
// (src/main/media.ts), is allowed in `img-src` and `media-src` and nowhere else.
const remote = []
for (const [name, sources] of policy) {
  for (const s of sources) {
    if (/^'[\w-]+'$/.test(s) || s === 'data:' || s === 'blob:') continue
    if (name === 'frame-src' && (s === 'lanes-artifact:' || s === 'lanes-plugin:')) continue
    // A note's pictures, sounds and films: main's own scheme, from the vault.
    if ((name === 'img-src' || name === 'media-src') && s === 'lanes-media:') continue
    remote.push(`${name} ${s}`)
  }
}
ok('no remote source in the policy', remote.length === 0, remote.join(', '))

/* ---------- the session's fence ---------- */

/** Every call in a main source file whose callee is spelled `…<tail>`, with its file's text. */
const callsOf = async (rel, tail) => {
  let text = ''
  try {
    text = await readFile(join(root, rel), 'utf8')
  } catch {
    return []
  }
  const sf = ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const out = []
  const visit = (node) => {
    if (ts.isCallExpression(node) && node.expression.getText(sf).endsWith(tail)) out.push({ node, sf })
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return out
}
const fences = await callsOf('src/main/index.ts', 'session.defaultSession.webRequest.onBeforeRequest')
const fence = fences[0]
const filter = fence?.node.arguments[0]?.getText(fence.sf) ?? ''
const handler = fence?.node.arguments[1]?.getText(fence.sf) ?? ''
ok('a fence on the default session’s requests is installed', fences.length === 1, `${fences.length} found`)
for (const scheme of ['http', 'https', 'ws', 'wss']) {
  ok(`the fence is asked about every ${scheme}: request`, filter.includes(`'${scheme}://*/*'`), filter)
}
ok('the fence asks fenceAllows, and cancels what it refuses', /fenceAllows\(/.test(handler) && /cancel:\s*!/.test(handler), handler.slice(0, 200))

/* ---------- an artifact's page ---------- */

const served = await callsOf('src/main/artifacts.ts', 'artifactHeaders')
ok('main serves an artifact under artifactHeaders, and so artifactCsp', served.length > 0)
let A = null
try {
  A = await import('../src/shared/artifacts.ts')
} catch {
  A = null
}
const offPolicy = A ? A.artifactCsp(false) : ''
ok("an artifact's page, the switch off, connects to nothing", /(^|; )connect-src 'none'(;|$)/.test(offPolicy), offPolicy)
const onPolicy = A ? A.artifactCsp(true) : ''
ok("an artifact's page, the switch on, connects to https: and nothing else", /(^|; )connect-src https:(;|$)/.test(onPolicy), onPolicy)

/* ---------- the one program that reaches a host: curl, to ElevenLabs ---------- */

// As code — a string that is the program — not a word in a comment.
const curlNamed = []
for await (const file of files(src)) {
  const text = await readFile(file, 'utf8')
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  let named = false
  const visit = (node) => {
    if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && /(^|\/)curl$/.test(node.text)) named = true
    ts.forEachChild(node, visit)
  }
  visit(sf)
  if (named) curlNamed.push(relative(root, file))
}
ok('only src/main/voice.ts names curl', JSON.stringify(curlNamed) === JSON.stringify(['src/main/voice.ts']), curlNamed.join(', '))
const voiceSrc = await readFile(join(src, 'main/voice.ts'), 'utf8').catch(() => '')
ok('voice.ts asks main’s own state for the switch before a line goes', /loadState\(\)\)\.speechEngine !== 'elevenlabs'/.test(voiceSrc))
ok('voice.ts gives curl its config on stdin, and ignores any curlrc', /\['-q', '-K', '-'\]/.test(voiceSrc))
let E = null
try {
  E = await import('../src/shared/eleven.ts')
} catch {
  E = null
}
const refused = (url) => {
  try {
    E.curlConfig({ url, key: 'k'.repeat(32), out: '/tmp/x' })
    return false
  } catch {
    return true
  }
}
ok('curl is pointed at ElevenLabs over https, and at nothing else', Boolean(E) &&
  !refused('https://api.elevenlabs.io/v2/voices') &&
  refused('http://api.elevenlabs.io/v2/voices') &&
  refused('https://example.com/') &&
  refused('https://api.elevenlabs.io.example.com/') &&
  refused('https://api.elevenlabs.io:8443/') &&
  refused('file:///etc/passwd'))
const conf = E ? E.curlConfig({ url: 'https://api.elevenlabs.io/v1/x', key: 'k'.repeat(32), out: '/tmp/x', body: '{}' }) : ''
ok('curl may use https only, and follows no redirect', /^proto = "=https"$/m.test(conf) && !/location/i.test(conf), conf)

/* ---------- the one program that listens: the link, for the phone ---------- */

const linkNamed = []
for await (const file of files(src)) {
  const text = await readFile(file, 'utf8')
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  let named = false
  const visit = (node) => {
    if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && /lanes-link\.mjs/.test(node.text)) named = true
    ts.forEachChild(node, visit)
  }
  visit(sf)
  if (named) linkNamed.push(relative(root, file))
}
ok('only src/main/link.ts names the link program', JSON.stringify(linkNamed) === JSON.stringify(['src/main/link.ts']), linkNamed.join(', '))
const linkMain = await readFile(join(src, 'main/link.ts'), 'utf8').catch(() => '')
ok('main starts the link only when its own state has the switch on', /if \(st\.phoneLink\?\.on\) await start\(\)/.test(linkMain))
const linkSrc = await readFile(join(root, 'link/lanes-link.mjs'), 'utf8').catch(() => '')
const linkImports = [...linkSrc.matchAll(/^import .* from '([^']+)'/gm)].map((m) => m[1].replace(/^node:/, ''))
ok('the link takes http and no other network module', linkImports.includes('http') && linkImports.every((m) => m === 'http' || !network(m)), linkImports.join(', '))
ok('the link listens on the tailnet address or the loopback, never on every address',
  /const at = want\.host === 'loopback' \? '127\.0\.0\.1' : tailnet\(\)/.test(linkSrc) &&
  /s\.listen\(want\.port, at,/.test(linkSrc) &&
  (linkSrc.match(/\.listen\(/g) ?? []).length === 1)
ok('the link asks for the key before it routes anything',
  linkSrc.indexOf('if (!authorized(req))') > -1 && linkSrc.indexOf('if (!authorized(req))') < linkSrc.indexOf('const route = ROUTES.find'))

console.log(`no-network: ${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
