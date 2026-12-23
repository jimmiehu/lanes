// A PLUGIN'S RITUALS: PROMPTS IT BRINGS, WHICH LANES RUNS IN THREADS OF THEIR
// OWN — BY HAND FROM ITS SCREEN, OR ON A SCHEDULE THE PERSON SWITCHES ON.
//
// The runner adds fixtures/plugins/echo at start (LANES_PLUGIN_FOLDER). Its
// manifest names one ritual, `tidy` (every hour from 6:00 to 22:00), and one
// that does not read and is left out. Asked here, through its screen:
//
//   - Lanes says it offers rituals (`hostCapabilities.lanes.rituals`), and
//     `lanes/rituals` lists `tidy`: not run yet, its schedule off and said in
//     words (`DAILY 06:00–22:00 · EVERY 1 H`).
//   - `lanes/ritual-run` without the focus is refused; with it, the run starts
//     in a thread of its own, put behind the thread in front (`Echo · Tidy`),
//     and the screen is told `running`, then `done`, as it goes.
//   - `lanes/ritual-schedule` {on} switches its schedule on: the next slot is
//     said, and Settings → Plugins' list carries the ritual.
//   - `lanes/ritual-open` brings its thread to the front.
//
// Wants the `ok` stand-in CLI (a turn that answers at once).
;(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const waitFor = async (test, ms = 15000) => {
    for (let t = 0; t < ms; t += 120) {
      try {
        if (await test()) return true
      } catch {
        /* not there yet */
      }
      await sleep(120)
    }
    try {
      return Boolean(await test())
    } catch {
      return false
    }
  }
  const q = (s, root = document) => root.querySelector(s)
  const key = (k, extra = {}) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...extra }))
  const alt7 = () => key('¶', { code: 'Digit7', altKey: true })
  const pane = (i) => q(`[data-pane="${i}"]`)
  const tabs = () => [...(pane(0)?.querySelectorAll('[data-tab]') ?? [])]
  const label = (t) => (t?.textContent ?? '').replace(/×$/, '').trim()
  const onTab = () => pane(0)?.querySelector('[data-tab-on="1"]')
  const frame = () => q('[data-plugin-screen="echo/board"] iframe')
  const seen = async () => (await window.lanes.pluginCall('echo', 'tools/call', { name: 'seen', arguments: {} }))?.result?.structuredContent?.last ?? null
  const screen = (what, extra = {}) => frame()?.contentWindow?.postMessage({ echo: 'ritual', what, ...extra }, '*')
  const answer = async (tag) => (await seen())?.ritual?.[tag]
  const log = {}

  await waitFor(async () => (await window.lanes.pluginList()).some((p) => p.id === 'echo'))
  const listed = (await window.lanes.pluginList()).find((p) => p.id === 'echo')
  log.manifestRituals = (listed?.rituals ?? []).map((r) => r.id)

  alt7()
  log.opened = await waitFor(() => frame())
  log.reported = await waitFor(async () => (await seen())?.where, 20000)
  log.cap = (await seen())?.ritualsCap === true

  // How it stands, before anything ran.
  screen('list', { tag: 'list0' })
  log.listed = await waitFor(async () => (await answer('list0'))?.rituals, 6000)
  const first = (await answer('list0'))?.rituals?.[0] ?? null
  log.first = first
  log.idle = first?.id === 'tidy' && first?.state === 'idle' && first?.thread === null
  log.says = first?.schedule?.says ?? null
  log.off = first?.schedule?.on === false

  // Without the focus: refused.
  document.body.focus()
  screen('run', { tag: 'run0' })
  log.unfocused = await waitFor(async () => /^refused/.test(String((await answer('run0')) ?? '')), 6000)
  log.unfocusedSaid = await answer('run0')

  // With it: a run, in a thread behind the one in front.
  const frontBefore = label(onTab())
  frame()?.focus()
  await sleep(1200)
  screen('run', { tag: 'run1' })
  log.ran = await waitFor(async () => (await answer('run1'))?.ok === true, 8000)
  log.runSaid = await answer('run1')
  log.heardRunning = await waitFor(async () => ((await seen())?.heard ?? []).includes('tidy:running'), 8000)
  log.heardDone = await waitFor(async () => ((await seen())?.heard ?? []).includes('tidy:done'), 20000)
  log.heard = (await seen())?.heard ?? null
  log.tab = await waitFor(() => tabs().some((t) => label(t).startsWith('Echo · Tidy')), 6000)
  log.tabs = tabs().map(label)
  log.behind = label(onTab()) === frontBefore

  screen('list', { tag: 'list1' })
  await waitFor(async () => (await answer('list1'))?.rituals, 6000)
  const after = (await answer('list1'))?.rituals?.[0] ?? null
  log.after = after
  log.doneWithThread = after?.state === 'done' && typeof after?.thread === 'string' && typeof after?.finishedAt === 'number'

  // Its schedule, switched on: the next slot is said.
  frame()?.focus()
  await sleep(1100)
  screen('on', { tag: 'on' })
  log.switched = await waitFor(async () => (await answer('on'))?.ok === true, 6000)
  log.heardOn = await waitFor(async () => (await seen())?.rituals?.[0]?.schedule?.on === true, 6000)
  log.next = (await seen())?.rituals?.[0]?.schedule?.next ?? null
  log.nextSoon = typeof log.next === 'number' && log.next > Date.now() && log.next - Date.now() <= 24 * 3600_000

  // Its thread, to the front.
  frame()?.focus()
  await sleep(1100)
  screen('open', { tag: 'open' })
  log.openSaid = await waitFor(async () => (await answer('open'))?.ok === true, 6000)
  log.inFront = await waitFor(() => label(onTab()).startsWith('Echo · Tidy'), 4000)

  // And off again, as it was.
  frame()?.focus()
  await sleep(1100)
  screen('off', { tag: 'off' })
  log.offAgain = await waitFor(async () => (await seen())?.rituals?.[0]?.schedule?.on === false, 6000)

  log.pass = Boolean(
    log.manifestRituals.join() === 'tidy' &&
      log.opened &&
      log.cap &&
      log.idle &&
      log.says === 'DAILY 06:00–22:00 · EVERY 1 H' &&
      log.off &&
      log.unfocused &&
      log.ran &&
      log.heardRunning &&
      log.heardDone &&
      log.tab &&
      log.behind &&
      log.doneWithThread &&
      log.switched &&
      log.heardOn &&
      log.nextSoon &&
      log.openSaid &&
      log.inFront &&
      log.offAgain
  )
  return JSON.stringify(log, null, 1)
})()
