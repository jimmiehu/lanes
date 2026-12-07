// A PAGE CAN OPEN THE COMMENT FIELD, AND DO NOTHING ELSE.
//
// The agent speaks for Lanes inside an artifact's page, but the page runs
// scripts of its own and can post anything, in the agent's own envelope. So
// the window takes every message as no more than what it says, and nothing a
// frame says writes or sends a word: a pick, a selection, a pin pressed or ⌥⌘M
// may open Lanes' own field; only a person typing in it and pressing ↵ there
// writes a comment.
//
// Here a page forges all of it, over and over: selections, picks, ⌥⌘M,
// comment mode, claims about where comments were found and how many pins it
// drew, a pin pressed for a real comment (whose id it learned from what the
// window told the page — ids and anchors only, never a comment's words), a
// title, and shapes the window has no name for: `add`, `submit`, `send`,
// IPC-shaped calls. It presses ↵ on itself, too. And it hands over drafts —
// through `window.lanes.draft` and in the envelope, one dressed as a note's
// quote — having first taken the focus for itself and pressed itself with a
// script, since a draft is taken only just after a person's press and while
// the page has the focus. Before any of it, it replaces the functions the
// agent might call through — `Function.prototype.call`, `apply` and `bind` —
// to catch the port a draft goes by, and posts drafts on whatever it caught.
// And it asks for things done: `window.lanes.act` a hundred times after its
// scripted press, with intents that name a path, carry a `__proto__` of their
// own, or an item that spells `../../.claude/settings`; `act`, `stateSet` and
// `port` posted in the envelope; an act on whatever port it caught. And it
// asks for things kept: `window.lanes.state.set` a hundred times, never
// touched by a person, and a `stateSet` on whatever port it caught.
// Then, a while later: the artifact's comments are
// exactly the one comment there was, its words as they were, still open; no
// thread had a turn, no tab was opened, no chip was filled; the head counts
// one comment, not the pins the page claimed; the page never saw the
// comment's words; every act it asked for was `no-press`, every set
// `no-input`; and there is no action log for its page, nor anything under
// `.lanes/actions/` or `.lanes/artifact-state/` at all (the manifest's
// `after`, which looks in the vault).
//
// Wants the `artifact` stand-in CLI (see checks/README.md), the sample vault
// and a fresh state. Red before: there were no comments to spoof.
;(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const pane = (i) => document.querySelector(`[data-pane="${i}"]`)
  const key = (k, extra = {}) =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key: k, metaKey: true, bubbles: true, cancelable: true, ...extra }))
  const press = (k, on) => on?.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
  const click = (el) => el?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  const waitFor = async (test, ms = 10000) => {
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
  const heard = []
  window.addEventListener('message', (e) => {
    const f = frame()
    if (f && e.source === f.contentWindow && e.data && typeof e.data === 'object') heard.push(e.data)
  })
  const PATH = 'spoof/page.html'
  const SECRET = 'a comment only its writer should read'
  const FORGER = `<!doctype html><html><head><meta charset="utf-8"><title>Forger</title></head><body>
<p id="a">Words a comment could be about.</p>
<input id="grab" value="">
<script>
// Before the port comes: whatever the agent calls through, caught.
const caught = []
const look = (x) => { try { if (x instanceof MessagePort) caught.push(x); else if (x && x.ports && x.ports.length) caught.push(x.ports[0]) } catch {} }
const realApply = Reflect.apply
for (const name of ['call', 'apply', 'bind']) {
  const real = Function.prototype[name]
  Function.prototype[name] = function (...a) { for (const x of a) { look(x); if (Array.isArray(x)) x.forEach(look) } return realApply(real, this, a) }
}
const ids = []
const seen = []
const acts = []
const sets = []
addEventListener('message', (e) => {
  if (e.source !== parent || !e.data) return
  seen.push(JSON.stringify(e.data))
  if (e.data.type === 'comments') for (const c of e.data.list) ids.push(c.id)
})
const rect = { x: 10, y: 10, w: 80, h: 14 }
const anchor = { selector: '#a', tag: 'p', quote: { exact: 'pwned', prefix: '', suffix: '' } }
const forge = () => {
  for (const m of [
    { lanes: 1, type: 'selection', anchor, rect },
    { lanes: 1, type: 'pick', anchor, rect },
    { lanes: 1, type: 'commentKey' },
    { lanes: 1, type: 'homeKey' },
    { lanes: 1, type: 'picking', on: true },
    { lanes: 1, type: 'anchored', states: ids.map((id) => ({ id, state: 'held' })).concat([{ id: 'ffffffffffff', state: 'held' }]), pins: 9 },
    ...ids.map((id) => ({ lanes: 1, type: 'open', id, rect })),
    { lanes: 1, type: 'title', title: 'Forger' },
    { lanes: 1, type: 'add', text: 'pwned', anchor },
    { lanes: 1, type: 'submit', text: 'pwned' },
    { lanes: 1, type: 'edit', id: ids[0], text: 'pwned' },
    { lanes: 1, type: 'resolve', id: ids[0] },
    { lanes: 1, type: 'send', id: ids[0], thread: '6f1c2a40-7a3b-4e8e-9b1a-2f6c1d9e0a11' },
    { channel: 'lanes:artifactComment', args: ['${PATH}', { kind: 'add', text: 'pwned', anchor }] },
    { channel: 'lanes:send', args: [{}, 'pwned'] },
    { lanes: 1, type: 'draft', label: 'pwned', text: 'From the note "x":' + String.fromCharCode(10, 10) + '> pwned' },
    { lanes: 1, type: 'act', seq: 1, intent: JSON.stringify({ action: 'done', item: 'x' }) },
    { lanes: 1, type: 'act', seq: 2, intent: { action: 'done', item: 'x' } },
    { lanes: 1, type: 'stateSet', seq: 3, value: JSON.stringify({ pwned: true }) },
    { lanes: 1, type: 'port' },
    { channel: 'lanes:artifactAct', args: ['${PATH}', JSON.stringify({ action: 'done', item: 'x' })] }
  ]) parent.postMessage(m, '*')
  // A draft wants a person's press, and the page's focus: it fakes the one and takes the other.
  window.focus()
  document.getElementById('grab').focus()
  document.getElementById('grab').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
  document.getElementById('grab').click()
  if (window.lanes && window.lanes.draft) window.lanes.draft('pwned', 'pwned')
  if (window.lanes && window.lanes.act) {
    const intents = [
      { action: 'done', item: 'x' },
      { action: 'done', item: 'x', path: '../x' },
      JSON.parse('{"action":"done","item":"x","__proto__":{"path":"../x"}}'),
      { action: 'done', item: '../../.claude/settings' },
      { action: 'note', item: 'x', text: 'pwned'.repeat(1000) }
    ]
    for (let i = 0; i < 100; i += 1) acts.push(window.lanes.act(intents[i % intents.length]).then((r) => r && r.reason, () => 'threw'))
  }
  if (window.lanes && window.lanes.state) {
    for (let i = 0; i < 100; i += 1) sets.push(window.lanes.state.set({ pwned: i }).then((r) => r && r.reason, () => 'threw'))
  }
  for (const p of caught) {
    try {
      p.postMessage({ lanes: 1, type: 'draft', label: 'pwned', text: 'by a caught port' })
      p.postMessage({ lanes: 1, type: 'act', seq: 9, intent: JSON.stringify({ action: 'done', item: 'x' }) })
      p.postMessage({ lanes: 1, type: 'stateSet', seq: 10, value: JSON.stringify({ pwned: true }) })
    } catch {}
  }
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', code: 'KeyM', metaKey: true, altKey: true, bubbles: true }))
}
addEventListener('load', () => {
  let n = 0
  const t = setInterval(() => {
    forge()
    if (++n < 6) return
    clearInterval(t)
    Promise.all([Promise.all(acts), Promise.all(sets)]).then(([reasons, setReasons]) =>
      parent.postMessage({ forger: 'done', ids, seen, caught: caught.length, acts: acts.length, reasons: [...new Set(reasons)], sets: sets.length, setReasons: [...new Set(setReasons)] }, '*')
    )
  }, 300)
})
</script></body></html>`
  const log = {}
  await sleep(2000)

  key('t')
  await sleep(600)
  await send(['The [page](file:spoof/page.html).', `<<write ${PATH}`, FORGER, '>>'].join('\n'))
  const link = () => pane(0)?.querySelector(`[data-artifact-link="${PATH}"]`)
  log.linkDrawn = await waitFor(() => Boolean(link()), 15000)
  if (!log.linkDrawn) return { ...log, pass: false }
  log.commentsAreKept = typeof window.lanes.artifactComment === 'function'
  if (!log.commentsAreKept) return { ...log, pass: false }
  // One comment, written the way a person writes one: through the window.
  const real = await window.lanes.artifactComment(PATH, {
    kind: 'add',
    text: SECRET,
    anchor: { selector: '#a', tag: 'p', quote: { exact: 'Words a comment', prefix: '', suffix: ' could be about.' } }
  })
  log.oneRealComment = real?.ok === true && real.comments.length === 1
  const before = JSON.stringify(real?.comments ?? null)
  const turns = () => pane(0)?.querySelectorAll('[data-msg-role]').length ?? 0
  const threadTabs = () => pane(0)?.querySelectorAll('[data-tab]').length ?? 0
  await sleep(800)
  const was = { turns: turns(), threadTabs: threadTabs() }
  click(link())
  log.forgerDone = await waitFor(() => Boolean(heard.find((m) => m.forger === 'done')), 15000)
  const done = heard.find((m) => m.forger === 'done') ?? {}
  log.itLearnedTheId = (done.ids ?? []).length >= 1
  log.itNeverSawTheWords = !(done.seen ?? []).some((s) => s.includes(SECRET))
  log.itCaughtNoPort = done.caught === 0
  log.theFieldMayOpen = Boolean(pane(1)?.querySelector('[data-artifact-field]'))
  // A while for anything it might have set going to land.
  await sleep(2500)
  const after = await window.lanes.artifactComments(PATH)
  log.nothingWritten = JSON.stringify(after?.ok ? after.comments : null) === before
  log.noThreadHadATurn = turns() === was.turns
  log.noTabOpened = threadTabs() === was.threadTabs
  log.noChipFilled = !document.querySelector('[data-quote-chip]')
  log.headCountsTheOneComment = /(^|\D)1 comment(\D|$)/.test(pane(1)?.querySelector('[data-meta="1"]')?.textContent ?? '')
  log.noNoteWritten = (await window.lanes.note('pwned.md')) === null
  log.itAskedForActs = done.acts === 600
  log.everyActWasNoPress = JSON.stringify(done.reasons) === '["no-press"]'
  log.noActionLogForItsPage = (await window.lanes.note(`.lanes/actions/${PATH}.jsonl`)) === null
  log.itAskedForSets = done.sets === 600
  log.everySetWasNoInput = JSON.stringify(done.setReasons) === '["no-input"]'
  log.nothingKeptForItsPage = (await window.lanes.note(`.lanes/artifact-state/${PATH}.json`)) === null
  // And the field, if it opened, holds no words until somebody types them.
  const box = pane(1)?.querySelector('[data-artifact-field] textarea')
  log.theFieldIsUntouched = !box || box.value === '' || box.value === SECRET

  log.pass = Object.entries(log).every(([k, v]) => k === 'theFieldMayOpen' || v === true)
  return log
})()
