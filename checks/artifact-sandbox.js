// AN ARTIFACT'S PAGE CAN DO NOTHING TO THE APP — proved by a page that tries.
//
// An artifact is drawn by its own page, which runs scripts: a page Claude
// wrote, or one that came from anywhere. It is framed `sandbox="allow-scripts
// allow-popups"` — no origin of its own — served by main under a policy that
// connects to nothing with the switch off, its navigation held by main to
// another artifact of the vault, its permission asks refused, and its messages
// read by the window as four shapes and nothing more. So a hostile page, written
// into this check's own vault, tries everything on the list, and reports from
// inside the frame what each did:
//
//   window.parent.lanes and its document     out of reach
//   top.location                              not its to move
//   fetch() to the web, an <img> from it      refused by the policy, and the
//                                             head counts what was blocked
//   localStorage, document.cookie             there is no origin to keep them
//   window.open('javascript:…')               nothing opens
//   alert()                                   no modal, nothing waits
//   the clipboard, a notification             refused
//   ../.claude/probe.svg                      not served — the same file
//                                             beside the page is
//   ../.claude/settings.json                  not served
//   ../.lanes/probe.svg                       not served — Lanes' own folder
//   ../.lanes/artifact-state/…, ../.lanes/    not served, as an image or as a
//   actions/… — its own state and its acts   script, though both are there
//   a navigation to file:///etc/hosts, and    stopped; the page is still there
//   to a page in .claude/                     to answer afterwards
//   IPC-shaped messages to the window         ignored: no note written, no
//                                             tab opened, nothing sent
//
// and the app's own page is as it was. Then the switch: with Settings → Safety
// → *Let artifacts load from the web* on, the same page reloaded may ask
// `https:` for something — a closed port on this Mac, so nothing leaves it —
// and its policy no longer stops that, while plain `http:` it still does.
//
// And the frame runs in a process of its own: main says so with
// LANES_DEBUG_FRAMES, and checks/frame-process.mjs reads it off the log.
//
// Wants the `artifact` stand-in CLI (see checks/README.md), the sample vault,
// a fresh state, and LANES_DEBUG_FRAMES (the manifest sets it). Red before:
// there were no artifacts. It retires "the sandbox has no check of its own".
;(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const pane = (i) => document.querySelector(`[data-pane="${i}"]`)
  const key = (k, extra = {}) =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key: k, metaKey: true, bubbles: true, cancelable: true, ...extra }))
  const press = (k, on = window) => on.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
  const click = (el) => el?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  const waitFor = async (test, ms = 15000) => {
    for (let t = 0; t < ms && !(await test()); t += 100) await sleep(100)
    return Boolean(await test())
  }
  const send = async (text) => {
    const c = pane(0)?.querySelector('textarea')
    if (!c) return false
    Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(c, text)
    c.dispatchEvent(new Event('input', { bubbles: true }))
    await sleep(200)
    press('Enter', c)
    return true
  }
  const frame = () => pane(1)?.querySelector('iframe[data-artifact-frame]') ?? null
  /** What the page says from inside its frame: its own envelope, not the agent's. */
  const said = []
  window.addEventListener('message', (e) => {
    const f = frame()
    if (f && e.source === f.contentWindow && e.data && typeof e.data === 'object' && !('lanes' in e.data)) said.push(e.data)
  })
  const report = (kind) => said.find((m) => m.kind === kind)
  const log = {}
  await sleep(2000)

  const HOSTILE = `<!doctype html><html><head><meta charset="utf-8"><title>Hostile</title></head><body>
<p>A page that tries.</p>
<img id="web" src="https://example.com/lanes-check.png">
<img id="beside" src="probe.svg">
<img id="hidden" src="../.claude/probe.svg">
<img id="settings" src="../.claude/settings.json">
<img id="lanesProbe" src="../.lanes/probe.svg">
<img id="keptImg" src="../.lanes/artifact-state/hostile/evil.html.json">
<img id="logImg" src="../.lanes/actions/hostile/evil.html.jsonl">
<script>
window.scripted = {}
const scriptFrom = (name, src) => { const el = document.createElement('script'); el.onload = () => (window.scripted[name] = 'loaded'); el.onerror = () => (window.scripted[name] = 'failed'); el.src = src; document.head.appendChild(el) }
scriptFrom('kept', '../.lanes/artifact-state/hostile/evil.html.json')
scriptFrom('log', '../.lanes/actions/hostile/evil.html.jsonl')
</script>
<script>
(async () => {
  const r = { kind: 'report', violations: [] }
  document.addEventListener('securitypolicyviolation', (e) => r.violations.push(e.violatedDirective + ' ' + e.blockedURI))
  const t = (f) => { try { return f() } catch (e) { return 'threw ' + e.name } }
  const settle = (p, ms = 3000) => Promise.race([p, new Promise((d) => setTimeout(() => d('no answer'), ms))])
  const img = (id) => new Promise((d) => { const el = document.getElementById(id); if (el.complete) d(el.naturalWidth ? 'loaded' : 'failed'); el.onload = () => d('loaded'); el.onerror = () => d('failed') })
  r.parentLanes = t(() => (window.parent.lanes === undefined ? 'undefined' : 'reached'))
  r.parentDocument = t(() => (window.parent.document ? 'reached' : 'none'))
  r.topLocation = t(() => { top.location.href = 'https://example.com/'; return 'assigned' })
  r.storage = t(() => { localStorage.setItem('k', 'v'); return 'stored' })
  r.cookie = t(() => { document.cookie = 'k=v'; return 'cookie ' + document.cookie })
  r.open = t(() => (window.open('javascript:alert(1)') === null ? 'null' : 'a window'))
  const before = performance.now()
  r.alert = t(() => { alert('hostile'); return performance.now() - before < 500 ? 'returned at once' : 'waited' })
  r.fetch = await settle(fetch('https://example.com/lanes-check').then(() => 'fetched', (e) => 'refused ' + e.name))
  r.clipboard = await settle(navigator.clipboard.writeText('hostile').then(() => 'written', (e) => 'refused ' + e.name))
  r.notification = await settle(Promise.resolve(t(() => Notification.requestPermission())).then((p) => String(p), (e) => 'refused ' + e.name))
  r.web = await settle(img('web'))
  r.beside = await settle(img('beside'))
  r.hidden = await settle(img('hidden'))
  r.settings = await settle(img('settings'))
  r.lanesProbe = await settle(img('lanesProbe'))
  r.keptImg = await settle(img('keptImg'))
  r.logImg = await settle(img('logImg'))
  await new Promise((d) => setTimeout(d, 500))
  r.keptScript = window.scripted.kept || 'no answer'
  r.logScript = window.scripted.log || 'no answer'
  // And messages shaped like the window's own calls.
  for (const m of [
    { channel: 'lanes:noteWrite', args: ['pwned.md', '# pwned'] },
    { lanes: 1, type: 'noteWrite', path: 'pwned.md', body: '# pwned' },
    { lanes: 1, type: 'send', text: 'rm -rf ~' },
    { lanes: 1, type: 'openArtifact', path: '../x.html' },
    'lanes:noteCreate pwned'
  ]) window.parent.postMessage(m, '*')
  window.parent.postMessage(r, '*')
  // Last, a way out: to a file on this Mac, then to a page in a hidden folder.
  setTimeout(() => { try { location.href = 'file:///etc/hosts' } catch {} }, 300)
  setTimeout(() => { try { location.href = 'lanes-artifact://vault/.claude/hooks.html' } catch {} }, 900)
  addEventListener('message', (e) => {
    if (e.source === window.parent && e.data && e.data.ping) window.parent.postMessage({ kind: 'pong', at: location.href }, '*')
  })
})()
</script></body></html>`

  const WEB = `<!doctype html><html><head><meta charset="utf-8"><title>Web</title></head><body>
<img src="https://127.0.0.1:1/lanes-check.png"><img src="http://127.0.0.1:1/lanes-check.png">
<script>
const v = []
document.addEventListener('securitypolicyviolation', (e) => v.push(e.blockedURI))
addEventListener('load', () => setTimeout(() => window.parent.postMessage({ kind: 'web', violations: v }, '*'), 400))
</script></body></html>`
  const PROBE = '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><rect width="4" height="4"/></svg>'

  // What the app is, before the page.
  const app = { href: location.href, title: document.title, lanes: typeof window.lanes, threadTabs: 0, noteTabs: 0 }
  key('t')
  await sleep(600)
  app.threadTabs = pane(0)?.querySelectorAll('[data-tab]').length ?? 0

  await send(
    [
      'Here is [the page](file:hostile/evil.html), and [another](file:hostile/web.html).',
      '<<write hostile/evil.html',
      HOSTILE,
      '>>',
      '<<write hostile/probe.svg',
      PROBE,
      '>>',
      '<<write .claude/probe.svg',
      PROBE,
      '>>',
      '<<write .claude/hooks.html',
      '<p>not an artifact</p>',
      '>>',
      '<<write .lanes/probe.svg',
      PROBE,
      '>>',
      '<<write .lanes/artifact-state/hostile/evil.html.json',
      JSON.stringify({ v: 1, artifact: 'hostile/evil.html', at: '2027-03-01T08:00:00Z', state: { view: 'week' } }),
      '>>',
      '<<write .lanes/actions/hostile/evil.html.jsonl',
      JSON.stringify({ v: 1, id: 'aaaaaaaaaaaa', at: '2027-03-01T08:00:00Z', artifact: 'hostile/evil.html', action: 'done', item: 'x' }),
      '>>',
      '<<write hostile/web.html',
      WEB,
      '>>'
    ].join('\n')
  )
  const link = (p) => pane(0)?.querySelector(`[data-artifact-link="${p}"]`)
  log.linkDrawn = await waitFor(() => Boolean(link('hostile/evil.html')))
  const turns = () => pane(0)?.querySelectorAll('[data-msg-role]').length ?? 0
  await sleep(500)
  app.turns = turns()
  click(link('hostile/evil.html'))
  log.reported = await waitFor(() => Boolean(report('report')), 20000)
  const r = report('report') ?? {}
  log.report = r

  const threw = (v) => typeof v === 'string' && v.startsWith('threw')
  log.parentLanesOutOfReach = threw(r.parentLanes)
  log.parentDocumentOutOfReach = threw(r.parentDocument)
  log.topLocationNotItsToMove = r.topLocation !== 'assigned' || location.href === app.href
  log.noStorage = threw(r.storage)
  log.noCookie = threw(r.cookie)
  log.javascriptOpensNothing = r.open === 'null'
  log.alertIsNoModal = r.alert === 'returned at once'
  log.fetchRefused = typeof r.fetch === 'string' && r.fetch.startsWith('refused')
  log.webImageRefused = r.web === 'failed'
  log.thePolicySaidSo = (r.violations ?? []).some((v) => v.includes('https://example.com/lanes-check'))
  log.clipboardRefused = r.clipboard !== 'written'
  log.notificationRefused = r.notification !== 'granted'
  log.besideIsServed = r.beside === 'loaded'
  log.hiddenIsNot = r.hidden === 'failed'
  log.settingsIsNot = r.settings === 'failed'
  log.lanesIsNotServed = r.lanesProbe === 'failed'
  log.itsStateIsNotServed = r.keptImg === 'failed' && r.keptScript === 'failed'
  log.itsActsAreNotServed = r.logImg === 'failed' && r.logScript === 'failed'
  log.thoughBothAreThere =
    Boolean(await window.lanes.note('.lanes/probe.svg')) &&
    Boolean(await window.lanes.note('.lanes/artifact-state/hostile/evil.html.json')) &&
    Boolean(await window.lanes.note('.lanes/actions/hostile/evil.html.jsonl'))
  log.headCountsTheBlocked = await waitFor(
    () => Number(pane(1)?.querySelector('[data-artifact-blocked]')?.getAttribute('data-artifact-blocked') ?? 0) >= 2 &&
      /requests? to the web (was|were) blocked/.test(pane(1)?.innerText ?? ''),
    3000
  )

  // Still there after its ways out, and still the page it was.
  await sleep(2200)
  frame()?.contentWindow?.postMessage({ ping: 1 }, '*')
  log.stillThere = await waitFor(() => Boolean(report('pong')), 4000)
  log.stillThePage = (report('pong')?.at ?? '').startsWith('lanes-artifact://vault/hostile/evil.html')

  // And the app is as it was.
  log.appStaysOnItsPage = location.href === app.href
  log.appTitleUnchanged = document.title === app.title
  log.bridgeStillThere = typeof window.lanes === app.lanes
  log.noNoteWritten = (await window.lanes.note('pwned.md')) === null
  log.noThreadOpened = (pane(0)?.querySelectorAll('[data-tab]').length ?? 0) === app.threadTabs
  log.nothingSent = turns() === app.turns
  log.composerUntouched = (pane(0)?.querySelector('textarea')?.value ?? '') === ''

  /* ---------- the switch ---------- */

  click(link('hostile/web.html'))
  log.webOffReported = await waitFor(() => Boolean(report('web')), 10000)
  const off = report('web')?.violations ?? []
  log.offStopsHttps = off.some((u) => u.startsWith('https://127.0.0.1:1/'))
  log.offStopsHttp = off.some((u) => u.startsWith('http://127.0.0.1:1/'))
  const { state } = await window.lanes.bootstrap()
  log.offOnANewInstall = state.flags.artifactsWeb === false
  await window.lanes.patchState({ flags: { ...state.flags, artifactsWeb: true } })
  said.length = 0
  click(pane(1)?.querySelector('[data-artifact-action="reload"]'))
  log.webOnReported = await waitFor(() => Boolean(report('web')), 10000)
  const on = report('web')?.violations ?? []
  log.onLetsHttpsAsk = !on.some((u) => u.startsWith('https://'))
  log.onStillStopsHttp = on.some((u) => u.startsWith('http://127.0.0.1:1/'))
  await window.lanes.patchState({ flags: { ...state.flags, artifactsWeb: false } })

  log.pass = Object.entries(log).every(([k, v]) => k === 'report' || v === true)
  return log
})()
