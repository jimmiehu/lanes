// AN ARTIFACT'S PAGE REACHES WHAT ITS POLICY AND THE FENCE SAY, AND NO MORE —
// read off the pure rules main serves and fences it by (src/shared/artifacts.ts).
//
//  - `artifactCsp(web)`, the policy every artifact page and file is served
//    under: off, the page reaches only `lanes-artifact:` — its own vault,
//    through main's guards — plus `data:` and `blob:` where an image, font or
//    medium may be carried inline; `connect-src`, `frame-src`, `object-src`,
//    `form-action` and `base-uri` are `'none'`; no `'unsafe-eval'`, no host,
//    no `*`. On, the same with `https:` added to scripts, styles, images,
//    fonts, media and connections, and to nothing else.
//  - `fenceAllows(url, frameUrl, web, devOrigin)`, the network fence main asks
//    of every `http:`, `https:`, `ws:` and `wss:` request the session makes:
//    the dev server for the app's own page in development, an `https:` or
//    `wss:` request from an artifact's frame with the switch on, and nothing
//    else.
//  - `readAgentMessage(data)`, all the window believes of what a frame posts:
//    four shapes, made fresh, every string cut to length; anything else null.
//    A `draft` — words a page hands to its thread's composer — has a label
//    folded to one line and cut to 200, and text cut to 2000, every line break
//    made `\n`, control characters and direction marks dropped, blank lines at
//    either end gone; one with no words, or with a label or text that is no
//    string, is none. Red before drafts: every draft was null.
//  - `artifactHeaders`, what every response carries besides: no caching, so
//    a reload is the file as it is now; no referrer, so a page's requests for
//    the web say nothing of where it lives; no sniffing.
//  - `withAgent(html)`, the agent put first in a page, never before its
//    doctype; and `titleOfHtml`, `artifactUrl`, `vaultPathOfUrl`.
//  - `frameServes(frameUrls, rel)`, whether the window's frames show that
//    artifact's own page — the question main asks before it answers a page's
//    call, since a link inside a page can take its frame to another artifact
//    while the tab goes on naming the first. Red before: there was none.
//  - `readIntent(v)`, all main believes of what a page asks done
//    (`window.lanes.act`): a plain object of at most 4 KiB as JSON, one of six
//    actions, an item that can never spell a path, and only the fields that
//    action takes, each of its kind, cleaned as a draft's words are and
//    measured after — refused, never cut, saying which field. And `actLine`,
//    the line main writes for it: one line, `\n` at its end, its keys in one
//    order, no U+2028 or U+2029 left raw in it. And the `act` the agent posts
//    on its port, read. Red before acts: there were none.
//
// Red before: there was no src/shared/artifacts.ts to ask.
//
//   node --experimental-strip-types checks/artifact-csp.mjs

let pass = 0
let fail = 0
const ok = (name, good, detail = '') => {
  if (good) pass += 1
  else {
    fail += 1
    console.log(`  FAIL ${name}${detail ? `\n       ${detail}` : ''}`)
  }
}
const j = (v) => JSON.stringify(v)
const same = (name, got, want) => ok(name, j(got) === j(want), `got  ${j(got)}\n       want ${j(want)}`)

let A = null
try {
  A = await import('../src/shared/artifacts.ts')
} catch (err) {
  ok('src/shared/artifacts.ts is there to ask', false, String(err?.message ?? err).split('\n')[0])
}

if (A) {
  const { artifactCsp, fenceAllows, readAgentMessage, withAgent, titleOfHtml, artifactUrl, vaultPathOfUrl, AGENT_URL, frameServes, readIntent, actLine } = A

  /* ---------- the policy ---------- */

  const parse = (csp) => {
    const m = new Map()
    for (const part of csp.split(';')) {
      const [name, ...sources] = part.trim().split(/\s+/)
      if (name) m.set(name, sources)
    }
    return m
  }
  const off = parse(artifactCsp(false))
  const on = parse(artifactCsp(true))
  same('off: default-src', off.get('default-src'), ['lanes-artifact:'])
  same('off: script-src', off.get('script-src'), ['lanes-artifact:', "'unsafe-inline'"])
  same('off: style-src', off.get('style-src'), ['lanes-artifact:', "'unsafe-inline'"])
  same('off: img-src', off.get('img-src'), ['lanes-artifact:', 'data:', 'blob:'])
  same('off: font-src', off.get('font-src'), ['lanes-artifact:', 'data:'])
  same('off: media-src', off.get('media-src'), ['lanes-artifact:', 'data:', 'blob:'])
  for (const name of ['connect-src', 'frame-src', 'object-src', 'form-action', 'base-uri']) {
    same(`off: ${name} is 'none'`, off.get(name), ["'none'"])
  }
  same('off: nothing else is said', [...off.keys()].sort(), [
    'base-uri',
    'connect-src',
    'default-src',
    'font-src',
    'form-action',
    'frame-src',
    'img-src',
    'media-src',
    'object-src',
    'script-src',
    'style-src'
  ])
  // On: https: added where the plan says, and the rest unchanged.
  for (const name of ['script-src', 'style-src', 'img-src', 'font-src', 'media-src']) {
    same(`on: ${name} adds https:`, on.get(name), [...off.get(name), 'https:'])
  }
  same('on: connect-src is https: alone', on.get('connect-src'), ['https:'])
  for (const name of ['default-src', 'frame-src', 'object-src', 'form-action', 'base-uri']) {
    same(`on: ${name} unchanged`, on.get(name), off.get(name))
  }
  // Neither way: no eval, no host, no wildcard, no http:.
  for (const [way, policy] of [['off', off], ['on', on]]) {
    const all = [...policy.values()].flat()
    ok(`${way}: no 'unsafe-eval'`, !all.includes("'unsafe-eval'"), j(all))
    const odd = all.filter(
      (s) => !/^'[\w-]+'$/.test(s) && !['lanes-artifact:', 'data:', 'blob:', 'https:'].includes(s)
    )
    ok(`${way}: no host, wildcard or other scheme`, odd.length === 0, j(odd))
    ok(`${way}: https: only on`, way === 'on' || !all.includes('https:'))
  }

  /* ---------- the headers every response carries ---------- */

  for (const web of [false, true]) {
    same(`headers, the switch ${web ? 'on' : 'off'}`, A.artifactHeaders('text/css; charset=utf-8', web), {
      'Content-Type': 'text/css; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': artifactCsp(web),
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff'
    })
  }

  /* ---------- the fence ---------- */

  const DEV = 'http://localhost:5173'
  const ART = 'lanes-artifact://vault/garden/plan.html'
  const APP_DEV = 'http://localhost:5173/'
  const APP_BUILT = 'file:///Applications/Lanes.app/Contents/Resources/app.asar/out/renderer/index.html'
  const cases = [
    // [what, url, frame, web, dev, allowed]
    ['dev: the app reaches its dev server', 'http://localhost:5173/src/main.tsx', APP_DEV, false, DEV, true],
    ['dev: and its socket', 'ws://localhost:5173/', APP_DEV, false, DEV, true],
    ['dev: a request with no frame may reach the dev server', 'http://localhost:5173/@vite/client', '', false, DEV, true],
    ['dev: another port is not the dev server', 'http://localhost:5174/', APP_DEV, false, DEV, false],
    ['dev: the web is not the dev server', 'https://example.com/', APP_DEV, false, DEV, false],
    ['dev: the dev server over https is another server', 'https://localhost:5173/', APP_DEV, false, DEV, false],
    ['dev: an artifact never reaches the dev server', 'http://localhost:5173/src/main.tsx', ART, false, DEV, false],
    ['dev: nor with the switch on', 'ws://localhost:5173/', ART, true, DEV, false],
    ['built: the app reaches nothing', 'https://example.com/', APP_BUILT, false, null, false],
    ['built: the app reaches nothing, switch or no switch', 'https://example.com/', APP_BUILT, true, null, false],
    ['built: no frame reaches nothing', 'https://example.com/', '', true, null, false],
    ['off: an artifact reaches nothing', 'https://example.com/a.js', ART, false, null, false],
    ['off: nor over a socket', 'wss://example.com/', ART, false, null, false],
    ['on: an artifact reaches the web', 'https://fonts.example.com/a.woff2', ART, true, null, true],
    ['on: over a socket too', 'wss://example.com/', ART, true, null, true],
    ['on: plain http: is not the web an artifact may reach', 'http://example.com/a.js', ART, true, null, false],
    ['on: nor a plain socket', 'ws://example.com/', ART, true, null, false],
    ['on: an artifact in capitals is an artifact', 'https://example.com/', 'LANES-ARTIFACT://vault/x.html', true, null, true],
    ['a file: is no request for the fence to let out', 'file:///etc/hosts', ART, true, null, false],
    ['nonsense is refused', '::', ART, true, DEV, false],
    ['a frame pretending in its path is not an artifact', 'https://example.com/', 'https://evil.example/lanes-artifact:', true, null, false]
  ]
  for (const [what, url, frame, web, dev, want] of cases) {
    same(`fence: ${what}`, fenceAllows(url, frame, web, dev), want)
  }

  /* ---------- what a frame may say ---------- */

  const long = 'x'.repeat(5000)
  same('hello', readAgentMessage({ lanes: 1, type: 'hello', title: 'Beds' }), { type: 'hello', title: 'Beds' })
  same('title', readAgentMessage({ lanes: 1, type: 'title', title: '' }), { type: 'title', title: '' })
  same('scroll, rounded', readAgentMessage({ lanes: 1, type: 'scroll', x: 0, y: 401.6 }), { type: 'scroll', x: 0, y: 402 })
  same('scroll, held to a page', readAgentMessage({ lanes: 1, type: 'scroll', x: -5, y: 1e12 }), { type: 'scroll', x: 0, y: 1e7 })
  same('blocked', readAgentMessage({ lanes: 1, type: 'blocked', uri: 'https://example.com/a.js' }), {
    type: 'blocked',
    uri: 'https://example.com/a.js'
  })
  same('a long title is cut to 200', readAgentMessage({ lanes: 1, type: 'hello', title: long })?.title.length, 200)
  same('a long address is cut to 300', readAgentMessage({ lanes: 1, type: 'blocked', uri: long })?.uri.length, 300)
  same(
    'nothing else on it is carried',
    readAgentMessage({ lanes: 1, type: 'title', title: 'a', path: '/etc/hosts', send: true, __proto__: { x: 1 } }),
    { type: 'title', title: 'a' }
  )
  // ⌥4 typed with the caret in the page: said as nothing but itself.
  same('homeKey', readAgentMessage({ lanes: 1, type: 'homeKey', pressed: true, path: '../x' }), { type: 'homeKey' })
  /* ---------- a draft ---------- */

  same('draft', readAgentMessage({ lanes: 1, type: 'draft', label: 'Board ticks', text: 'Done:\n- a\n- b' }), {
    type: 'draft',
    label: 'Board ticks',
    text: 'Done:\n- a\n- b'
  })
  same('draft: an empty label is kept empty, for the window to name', readAgentMessage({ lanes: 1, type: 'draft', label: '', text: 'x' }), {
    type: 'draft',
    label: '',
    text: 'x'
  })
  const huge = 'y'.repeat(1024 * 1024)
  same('draft: a 1 MB text is cut to 2000', readAgentMessage({ lanes: 1, type: 'draft', label: 'a', text: huge })?.text.length, 2000)
  same('draft: a long label is cut to 200', readAgentMessage({ lanes: 1, type: 'draft', label: long, text: 'x' })?.label.length, 200)
  same(
    'draft: the label is one line',
    readAgentMessage({ lanes: 1, type: 'draft', label: ' Board\nticks\r\n\tnow ', text: 'x' })?.label,
    'Board ticks now'
  )
  same(
    'draft: every line break is \\n',
    readAgentMessage({ lanes: 1, type: 'draft', label: 'a', text: 'one\r\ntwo\rthree\u2028four\u2029five' })?.text,
    'one\ntwo\nthree\nfour\nfive'
  )
  same(
    'draft: control characters and direction marks go, the tab stays',
    readAgentMessage({ lanes: 1, type: 'draft', label: 'a\u202e', text: 'a\u0000b\u001bc\u202ed\u2066e\u200ff\tg\u007f' })?.text,
    'abcdef\tg'
  )
  same(
    'draft: blank lines at either end go, indentation stays',
    readAgentMessage({ lanes: 1, type: 'draft', label: 'a', text: '\n \n  - a\n- b\n\n  ' })?.text,
    '  - a\n- b'
  )
  same(
    'draft: nothing else on it is carried',
    readAgentMessage({ lanes: 1, type: 'draft', label: 'a', text: 'b', send: true, thread: 'x', now: true, path: '/etc/hosts' }),
    { type: 'draft', label: 'a', text: 'b' }
  )
  for (const [what, data] of [
    ['no words', { lanes: 1, type: 'draft', label: 'a', text: '' }],
    ['only white space', { lanes: 1, type: 'draft', label: 'a', text: ' \n\t\r\n ' }],
    ['only control characters', { lanes: 1, type: 'draft', label: 'a', text: '\u0000\u202e' }],
    ['no text', { lanes: 1, type: 'draft', label: 'a' }],
    ['no label', { lanes: 1, type: 'draft', text: 'b' }],
    ['a text that is no string', { lanes: 1, type: 'draft', label: 'a', text: ['b'] }],
    ['a text that only says it is one', { lanes: 1, type: 'draft', label: 'a', text: { toString: () => 'b' } }],
    ['a label that is no string', { lanes: 1, type: 'draft', label: 7, text: 'b' }],
    ['outside the envelope', { type: 'draft', label: 'a', text: 'b' }]
  ]) {
    same(`draft refused: ${what}`, readAgentMessage(data), null)
  }

  for (const [what, data] of [
    ['nothing', undefined],
    ['null', null],
    ['a string', '{"lanes":1,"type":"hello","title":"a"}'],
    ['a number', 1],
    ['an array', [1, 'hello']],
    ['no envelope', { type: 'hello', title: 'a' }],
    ['another envelope', { lanes: 2, type: 'hello', title: 'a' }],
    ['the envelope as a string', { lanes: '1', type: 'hello', title: 'a' }],
    ['no type', { lanes: 1, title: 'a' }],
    ['an unknown type', { lanes: 1, type: 'send', text: 'rm -rf' }],
    ['a type that is not a string', { lanes: 1, type: ['hello'], title: 'a' }],
    ['a title that is not a string', { lanes: 1, type: 'hello', title: { toString: () => 'a' } }],
    ['no title', { lanes: 1, type: 'title' }],
    ['a place that is no number', { lanes: 1, type: 'scroll', x: '0', y: 10 }],
    ['a place that is not finite', { lanes: 1, type: 'scroll', x: 0, y: Infinity }],
    ['a place that is NaN', { lanes: 1, type: 'scroll', x: NaN, y: 0 }],
    ['an address that is no string', { lanes: 1, type: 'blocked', uri: 7 }],
    ['IPC-shaped', { channel: 'lanes:noteWrite', args: ['x.md', 'y'] }],
    ['IPC-shaped, in the envelope', { lanes: 1, type: 'invoke', channel: 'lanes:noteWrite', args: ['x.md', 'y'] }]
  ]) {
    same(`refused: ${what}`, readAgentMessage(data), null)
  }

  /* ---------- the agent, put in ---------- */

  const tag = `<script src="${AGENT_URL}"></script>`
  same('the agent is the agent', AGENT_URL, 'lanes-artifact://lanes/agent.js')
  same('after <head>', withAgent('<!doctype html><html><head><title>x</title></head></html>'), `<!doctype html><html><head>${tag}<title>x</title></head></html>`)
  same('after a <head> with attributes, in capitals', withAgent('<HTML><HEAD lang="en"><script>1</script>'), `<HTML><HEAD lang="en">${tag}<script>1</script>`)
  same('not after a <header>', withAgent('<!DOCTYPE html><body><header>h</header>'), `<!DOCTYPE html>${tag}<body><header>h</header>`)
  same('after <html> when there is no head', withAgent('<!doctype html><html lang="de"><body>x'), `<!doctype html><html lang="de">${tag}<body>x`)
  same('after the doctype, never before it', withAgent('<!doctype html>\n<p>x'), `<!doctype html>${tag}\n<p>x`)
  same('first, in a fragment', withAgent('<p>x</p>'), `${tag}<p>x</p>`)
  same('first, in nothing', withAgent(''), tag)

  /* ---------- a title, an address ---------- */

  same('a title', titleOfHtml('<head><title>  Beds &amp; borders \n 2026 </title></head>'), 'Beds & borders 2026')
  same('a title with numbered entities', titleOfHtml('<title>Caf&#233; &#x2014; Oslo</title>'), 'Café — Oslo')
  same('no title', titleOfHtml('<p>no title</p>'), null)
  same('an empty title', titleOfHtml('<title>  </title>'), null)
  same('a long title is cut', titleOfHtml(`<title>${long}</title>`)?.length, 200)

  same('an address, each segment encoded', artifactUrl('garden/a b#1?.html'), 'lanes-artifact://vault/garden/a%20b%231%3F.html')
  same('read back', vaultPathOfUrl(artifactUrl('garden/a b#1?.html')), 'garden/a b#1?.html')
  same('read back, with a reload mark on it', vaultPathOfUrl('lanes-artifact://vault/garden/plan.html?r=3'), 'garden/plan.html')
  same('the agent is no vault path', vaultPathOfUrl(AGENT_URL), null)
  same('another scheme is none', vaultPathOfUrl('https://vault/garden/plan.html'), null)
  same('the vault itself is none', vaultPathOfUrl('lanes-artifact://vault/'), null)
  same('a broken escape is none', vaultPathOfUrl('lanes-artifact://vault/%E0%A4%A'), null)
  // Not guarded here — `..` and the like are main's to refuse — only read.
  same('.. is read as the URL parser leaves it, for main to judge', vaultPathOfUrl('lanes-artifact://vault/%2e%2e/x.html') !== null, true)

  /* ---------- which page a frame shows ---------- */

  ok('frameServes is there to ask', typeof frameServes === 'function')
  if (typeof frameServes === 'function') {
    const PLAN = 'garden/plan.html'
    const APP = 'http://localhost:5173/'
    for (const [what, frames, rel, want] of [
      ['its own page', [artifactUrl(PLAN)], PLAN, true],
      ['its own page, with a reload mark', [`${artifactUrl(PLAN)}?r=3`], PLAN, true],
      ['its own page, beside the app’s', [APP, `${artifactUrl(PLAN)}?r=1`], PLAN, true],
      ['a name with a space, a # and a ?', [artifactUrl('garden/a b#1?.html')], 'garden/a b#1?.html', true],
      ['another page in the frame', [artifactUrl('garden/other.html')], PLAN, false],
      ['another page, its name a prefix of this one’s', [artifactUrl('garden/plan.html.html')], PLAN, false],
      ['the same name in another folder', [artifactUrl('kitchen/plan.html')], PLAN, false],
      ['no frame at all', [], PLAN, false],
      ['only the app’s page', [APP], PLAN, false],
      ['the agent', [AGENT_URL], PLAN, false],
      ['a broken address', ['lanes-artifact://vault/%E0%A4%A'], PLAN, false],
      ['the page over the web', ['https://vault/garden/plan.html'], PLAN, false],
      ['an empty path', [artifactUrl('')], '', false],
      ['frames that are no strings', [7, null, { toString: () => artifactUrl(PLAN) }], PLAN, false],
      ['frames that are no list', artifactUrl(PLAN), PLAN, false],
      ['a path that is no string', [artifactUrl(PLAN)], { toString: () => PLAN }, false]
    ]) {
      same(`frameServes: ${what}`, frameServes(frames, rel), want)
    }
  }
}

if (A) {
  const { readIntent, actLine, readAgentMessage, ACTIONS } = A

  /* ---------- what a page asks done ---------- */

  ok('readIntent is there to ask', typeof readIntent === 'function')
  ok('actLine is there to ask', typeof actLine === 'function')
  same('seven actions, and no more', ACTIONS, ['done', 'undone', 'defer', 'reschedule', 'decide', 'note', 'delete'])
  if (typeof readIntent === 'function') {
    const taken = (v) => {
      const r = readIntent(v)
      return r.ok ? r.intent : r
    }
    const ITEM_120 = `a${'b'.repeat(119)}`
    for (const [what, v, want] of [
      ['done', { action: 'done', item: 'bed:3' }, { action: 'done', item: 'bed:3' }],
      ['undone, with a label', { action: 'undone', item: 'bed:3', label: 'Water the beans' }, { action: 'undone', item: 'bed:3', label: 'Water the beans' }],
      ['defer, with no day', { action: 'defer', item: 'bed:3' }, { action: 'defer', item: 'bed:3' }],
      ['defer, to a day', { action: 'defer', item: 'bed:3', to: '2027-03-01' }, { action: 'defer', item: 'bed:3', to: '2027-03-01' }],
      ['reschedule', { action: 'reschedule', item: 'bed:3', to: '2028-02-29' }, { action: 'reschedule', item: 'bed:3', to: '2028-02-29' }],
      ['decide', { action: 'decide', item: 'q:mulch', choice: 'Straw' }, { action: 'decide', item: 'q:mulch', choice: 'Straw' }],
      ['note, its lines kept', { action: 'note', item: 'bed:3', text: 'Slugs again.\nTry copper tape.' }, { action: 'note', item: 'bed:3', text: 'Slugs again.\nTry copper tape.' }],
      ['delete, with a label', { action: 'delete', item: 'bed:3', label: 'Water the beans' }, { action: 'delete', item: 'bed:3', label: 'Water the beans' }],
      ['a label folded to one line', { action: 'done', item: 'x', label: ' Water\nthe   beans\t' }, { action: 'done', item: 'x', label: 'Water the beans' }],
      ['a choice folded to one line', { action: 'decide', item: 'x', choice: 'Straw\r\nmulch' }, { action: 'decide', item: 'x', choice: 'Straw mulch' }],
      ['a label of nothing left out', { action: 'done', item: 'x', label: ' \u202e ' }, { action: 'done', item: 'x' }],
      ['a note’s line breaks made \\n', { action: 'note', item: 'x', text: 'a\r\nb\rc\u2028d\u2029e' }, { action: 'note', item: 'x', text: 'a\nb\nc\nd\ne' }],
      ['a note’s control characters and direction marks dropped', { action: 'note', item: 'x', text: 'a\u0000b\u001bc\u202ed\u2066e' }, { action: 'note', item: 'x', text: 'abcde' }],
      ['an item of 120', { action: 'done', item: ITEM_120 }, { action: 'done', item: ITEM_120 }],
      ['an item with dots, colons, # and @', { action: 'done', item: 'a.b:c#d@e_f-g' }, { action: 'done', item: 'a.b:c#d@e_f-g' }],
      ['a label of 200', { action: 'done', item: 'x', label: 'l'.repeat(200) }, { action: 'done', item: 'x', label: 'l'.repeat(200) }],
      ['a choice of 120', { action: 'decide', item: 'x', choice: 'c'.repeat(120) }, { action: 'decide', item: 'x', choice: 'c'.repeat(120) }],
      ['a note of 2000', { action: 'note', item: 'x', text: 'n'.repeat(2000) }, { action: 'note', item: 'x', text: 'n'.repeat(2000) }],
      ['an object with no prototype', Object.assign(Object.create(null), { action: 'done', item: 'x' }), { action: 'done', item: 'x' }]
    ]) {
      same(`readIntent takes ${what}`, taken(v), want)
    }
    const no = (reason, field) => (field ? { ok: false, reason, field } : { ok: false, reason })
    for (const [what, v, want] of [
      ['nothing', undefined, no('invalid')],
      ['null', null, no('invalid')],
      ['a string', '{"action":"done","item":"x"}', no('invalid')],
      ['a number', 7, no('invalid')],
      ['an array', [{ action: 'done', item: 'x' }], no('invalid')],
      ['a date', new Date(0), no('invalid')],
      ['an object made from another', Object.create({ action: 'done', item: 'x' }), no('invalid')],
      ['4 KiB and one, as JSON', { action: 'note', item: 'x', text: 'n'.repeat(4096 - 38 + 1) }, no('too-long')],
      ['4 KiB, as JSON, is read on — and its note is too long', { action: 'note', item: 'x', text: 'n'.repeat(4096 - 38) }, no('too-long', 'text')],
      ['no action', { item: 'x' }, no('invalid', 'action')],
      ['an action not on the list', { action: 'archive', item: 'x' }, no('invalid', 'action')],
      ['delete with a day', { action: 'delete', item: 'x', to: '2027-01-01' }, no('invalid', 'to')],
      ['an action that is no string', { action: ['done'], item: 'x' }, no('invalid', 'action')],
      ['no item', { action: 'done' }, no('invalid', 'item')],
      ['reschedule with no day', { action: 'reschedule', item: 'x' }, no('invalid', 'to')],
      ['decide with no choice', { action: 'decide', item: 'x' }, no('invalid', 'choice')],
      ['note with no text', { action: 'note', item: 'x' }, no('invalid', 'text')],
      ['done with a day', { action: 'done', item: 'x', to: '2027-01-01' }, no('invalid', 'to')],
      ['defer with a choice', { action: 'defer', item: 'x', choice: 'a' }, no('invalid', 'choice')],
      ['decide with a text', { action: 'decide', item: 'x', choice: 'a', text: 'b' }, no('invalid', 'text')],
      ['note with a day', { action: 'note', item: 'x', text: 'a', to: '2027-01-01' }, no('invalid', 'to')],
      ['a path', { action: 'done', item: 'x', path: '../x' }, no('invalid', 'path')],
      ['an id', { action: 'done', item: 'x', id: 'abcdef123456' }, no('invalid', 'id')],
      ['a time', { action: 'done', item: 'x', at: '2027-01-01T00:00:00Z' }, no('invalid', 'at')],
      ['an artifact', { action: 'done', item: 'x', artifact: 'other.html' }, no('invalid', 'artifact')],
      ['a __proto__ of its own', JSON.parse('{"action":"done","item":"x","__proto__":{"to":"2027-01-01"}}'), no('invalid', '__proto__')],
      ['an item that is a number', { action: 'done', item: 7 }, no('invalid', 'item')],
      ['a label that is a number', { action: 'done', item: 'x', label: 7 }, no('invalid', 'label')],
      ['a label that only says it is a string', { action: 'done', item: 'x', label: { toString: () => 'a' } }, no('invalid', 'label')],
      ['an item with a /', { action: 'done', item: 'a/b' }, no('invalid', 'item')],
      ['an item of ../../.claude/settings', { action: 'done', item: '../../.claude/settings' }, no('invalid', 'item')],
      ['an item starting with a dot', { action: 'done', item: '.lanes' }, no('invalid', 'item')],
      ['an item of ..', { action: 'done', item: '..' }, no('invalid', 'item')],
      ['an item with a space', { action: 'done', item: 'a b' }, no('invalid', 'item')],
      ['an item with a NUL', { action: 'done', item: 'a\u0000' }, no('invalid', 'item')],
      ['an item with a line break', { action: 'done', item: 'a\n' }, no('invalid', 'item')],
      ['an empty item', { action: 'done', item: '' }, no('invalid', 'item')],
      ['an item of 121', { action: 'done', item: `${ITEM_120}c` }, no('too-long', 'item')],
      ['a day that is no day: 2026-02-30', { action: 'reschedule', item: 'x', to: '2026-02-30' }, no('invalid', 'to')],
      ['a day that is no day: 2026-13-01', { action: 'reschedule', item: 'x', to: '2026-13-01' }, no('invalid', 'to')],
      ['a day that is no day: tomorrow', { action: 'reschedule', item: 'x', to: 'tomorrow' }, no('invalid', 'to')],
      ['a day without its zeros', { action: 'defer', item: 'x', to: '2027-3-1' }, no('invalid', 'to')],
      ['a day with a time', { action: 'defer', item: 'x', to: '2027-03-01T00:00' }, no('invalid', 'to')],
      ['a label of 201', { action: 'done', item: 'x', label: 'l'.repeat(201) }, no('too-long', 'label')],
      ['a choice of 121', { action: 'decide', item: 'x', choice: 'c'.repeat(121) }, no('too-long', 'choice')],
      ['a choice of nothing', { action: 'decide', item: 'x', choice: ' \n ' }, no('invalid', 'choice')],
      ['a note of 2001', { action: 'note', item: 'x', text: 'n'.repeat(2001) }, no('too-long', 'text')],
      ['a note of nothing', { action: 'note', item: 'x', text: '\u0000\u202e' }, no('invalid', 'text')]
    ]) {
      same(`readIntent refuses ${what}`, readIntent(v), want)
    }
  }

  if (typeof actLine === 'function' && typeof readIntent === 'function') {
    const ID = '3f9a1c0b7e21'
    const AT = '2027-03-01T08:15:00.000Z'
    const line = actLine({ action: 'done', item: 'bed:3', label: 'Water the beans' }, ID, AT, 'garden/plan.html')
    same(
      'actLine: the line, as main writes it',
      line,
      '{"v":1,"id":"3f9a1c0b7e21","at":"2027-03-01T08:15:00.000Z","artifact":"garden/plan.html","action":"done","item":"bed:3","label":"Water the beans"}\n'
    )
    const keys = (l) => Object.keys(JSON.parse(l))
    same(
      'actLine: the keys in one order, whatever order the intent had',
      keys(actLine({ to: '2027-04-01', label: 'L', item: 'i', action: 'defer' }, ID, AT, 'a.html')),
      ['v', 'id', 'at', 'artifact', 'action', 'item', 'label', 'to']
    )
    same(
      'actLine: a decision’s keys',
      keys(actLine({ action: 'decide', item: 'i', choice: 'c', label: 'L' }, ID, AT, 'a.html')),
      ['v', 'id', 'at', 'artifact', 'action', 'item', 'label', 'choice']
    )
    same('actLine: what the intent lacks is left out, not null', keys(actLine({ action: 'done', item: 'i' }, ID, AT, 'a.html')), [
      'v',
      'id',
      'at',
      'artifact',
      'action',
      'item'
    ])
    const read = readIntent({ action: 'note', item: 'x', text: 'one\u2028two\u2029three\nfour' })
    const noted = read.ok ? actLine(read.intent, ID, AT, 'a.html') : ''
    ok('actLine: a note read and written is one line, ending in \\n', noted.endsWith('\n') && noted.indexOf('\n') === noted.length - 1, JSON.stringify(noted))
    ok('actLine: no U+2028 or U+2029 left raw', !/[\u2028\u2029]/.test(noted), JSON.stringify(noted))
    same('actLine: the note’s line breaks, read back, are \\n', noted ? JSON.parse(noted).text : null, 'one\ntwo\nthree\nfour')
    const raw = actLine({ action: 'note', item: 'x', text: 'a\u2028b\u2029c' }, ID, AT, 'a.html')
    ok('actLine: a U+2028 or U+2029 it is handed anyway is written escaped', !/[\u2028\u2029]/.test(raw) && raw.includes('\\u2028') && raw.includes('\\u2029'), JSON.stringify(raw))
    same('actLine: and reads back as it was', JSON.parse(raw).text, 'a\u2028b\u2029c')
  }

  /* ---------- the act the agent posts on its port, read ---------- */

  const INTENT = '{"action":"done","item":"bed:3"}'
  same('act', readAgentMessage({ lanes: 1, type: 'act', seq: 3, intent: INTENT }), { type: 'act', seq: 3, intent: INTENT })
  same(
    'act: anything else it carries dropped',
    readAgentMessage({ lanes: 1, type: 'act', seq: 3, intent: INTENT, path: '../x', id: 'abc', send: true }),
    { type: 'act', seq: 3, intent: INTENT }
  )
  for (const [what, data] of [
    ['a number that is negative', { lanes: 1, type: 'act', seq: -1, intent: INTENT }],
    ['a number that is no whole one', { lanes: 1, type: 'act', seq: 1.5, intent: INTENT }],
    ['a number as a string', { lanes: 1, type: 'act', seq: '3', intent: INTENT }],
    ['a number too big', { lanes: 1, type: 'act', seq: 2 ** 31 + 1, intent: INTENT }],
    ['no number', { lanes: 1, type: 'act', intent: INTENT }],
    ['an intent not made a string', { lanes: 1, type: 'act', seq: 1, intent: { action: 'done', item: 'x' } }],
    ['an intent of 4 KiB and one', { lanes: 1, type: 'act', seq: 1, intent: 'x'.repeat(4097) }],
    ['outside the envelope', { type: 'act', seq: 1, intent: INTENT }]
  ]) {
    same(`act refused: ${what}`, readAgentMessage(data), null)
  }

  /* ---------- what the agent asks kept, on its port, read ---------- */

  same('stateGet', readAgentMessage({ lanes: 1, type: 'stateGet', seq: 4, path: '../x' }), { type: 'stateGet', seq: 4 })
  same('stateSet', readAgentMessage({ lanes: 1, type: 'stateSet', seq: 5, value: '{"view":"week"}' }), { type: 'stateSet', seq: 5, value: '{"view":"week"}' })
  same(
    'stateSet: anything else it carries dropped',
    readAgentMessage({ lanes: 1, type: 'stateSet', seq: 5, value: '{}', path: '../x', file: '.claude/settings.json' }),
    { type: 'stateSet', seq: 5, value: '{}' }
  )
  for (const [what, data] of [
    ['stateGet with no number', { lanes: 1, type: 'stateGet' }],
    ['stateSet with no number', { lanes: 1, type: 'stateSet', value: '{}' }],
    ['a value not made a string', { lanes: 1, type: 'stateSet', seq: 1, value: { view: 'week' } }],
    ['a value of 64 KiB and one', { lanes: 1, type: 'stateSet', seq: 1, value: `{"p":"${'p'.repeat(64 * 1024)}"}` }],
    ['outside the envelope', { type: 'stateSet', seq: 1, value: '{}' }]
  ]) {
    same(`state refused: ${what}`, readAgentMessage(data), null)
  }
}

console.log(`artifact-csp: ${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
