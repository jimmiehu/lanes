// NEXT, THE FIRST PLUGIN, IN THE APP: ITS SECTION ON ⌥7 DRAWS A DAY, AND A
// PERSON'S KEYS ON IT BECOME ACTS IN THE READER'S LOG.
//
// The runner makes a vault of made-up to-dos for today (the plugin's own
// tests/make_vault.py) and adds the plugin folder from its checkout beside this
// one (LANES_PLUGIN_FOLDER); without that checkout the check is SKIPped.
// Asked here:
//
//   - Settings → Plugins lists Next with its section on ⌥7, nothing running.
//   - ⌥7 opens it on the right; its engine starts in the vault and reads the
//     day (tool `screen_model` answers with today's to-dos and the lanes).
//   - A real press on the screen, then a real S: the next to-do on the plan is
//     open, and the screen keeps that in its desk (tool `desk`, `going`).
//   - A real D: that to-do is done, as one `done` line in the reader's log
//     `.lanes/actions/<the page>.jsonl`, with the to-do's title, and
//     tool `acts` lists it waiting for the reader.
//   - A real press on its Pulse pill: Lanes runs the plugin's `pulse` ritual
//     (`/pulse`) in a thread of its own, behind the one in front, and the
//     ritual stands `done` when the stand-in has answered.
//   - Its screen has the whole pane: no row of tabs, no head, the frame edge
//     to edge.
//   - A real press on its window button: Next in a window of its own (its
//     screen up there, a strip to move it by), and gone from the pane. Words
//     its screen hands over from there land in the thread pane's composer. ⌥7
//     in the app's window brings that window forward rather than a second
//     copy. Sized narrow, a real press on its button there puts it back in
//     the pane, and the window closes.
//   - ⌥7 again puts it away; the desk is kept. ⇧⌥7 sends it to its window.
//
// The shot is the section with the to-do open and done.
;(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const waitFor = async (test, ms = 15000) => {
    for (let t = 0; t < ms; t += 150) {
      try {
        if (await test()) return true
      } catch {
        /* not there yet */
      }
      await sleep(150)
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
  const call = async (name, args = {}) => (await window.lanes.pluginCall('next', 'tools/call', { name, arguments: args }))?.result ?? null
  const log = {}

  await waitFor(async () => (await window.lanes.pluginList()).some((p) => p.id === 'next'))
  const listed = (await window.lanes.pluginList()).find((p) => p.id === 'next')
  log.listed = Boolean(listed)
  log.sectionKey = listed?.sections?.[0]?.key ?? null
  log.notRunningYet = listed?.status === 'stopped'

  // ⌥7: the section, and its engine reading the day.
  alt7()
  log.opened = await waitFor(() => q('[data-plugin-screen="next/today"] iframe'))
  const frame = () => q('[data-plugin-screen="next/today"] iframe')
  log.frameSrc = (frame()?.getAttribute('src') ?? '').replace(/\?.*$/, '')
  log.engineRunning = await waitFor(async () => (await window.lanes.pluginList()).find((p) => p.id === 'next')?.status === 'running', 15000)
  const model = (await call('screen_model'))?.structuredContent ?? null
  const items = model?.model?.next?.items ?? model?.next?.items ?? []
  log.dayRead = items.length
  log.lanes = (model?.model?.n2?.projects ?? model?.n2?.projects ?? []).map((p) => p.lane)
  // Let the screen draw what the engine gave it.
  await sleep(2500)

  // A press on the screen's head, where nothing acts, gives it the keys.
  const r = frame()?.getBoundingClientRect()
  log.frameSize = r ? `${Math.round(r.width)}x${Math.round(r.height)}` : null
  if (r) console.log(`lanes-check:press ${Math.round(r.left + r.width * 0.55)} ${Math.round(r.top + 62)}`)
  await sleep(900)

  // S: the next on the plan is open.
  console.log('lanes-check:key s')
  log.started = await waitFor(async () => ((await call('desk'))?.structuredContent?.desk?.going ?? []).length > 0, 8000)
  const desk = (await call('desk'))?.structuredContent?.desk ?? {}
  log.going = desk.going ?? null
  const first = log.going?.[0] ?? null
  log.startedTitle = items.find((i) => i.id === first || i.key === first)?.title ?? null
  await sleep(600)

  // D: it is done, and the reader's log has one line for it.
  console.log('lanes-check:key d')
  const doneLine = async () => Object.values((await call('acts'))?.structuredContent?.acts ?? {}).find((a) => a.item === first && a.action === 'done')
  log.doneAct = await waitFor(async () => Boolean(await doneLine()), 8000)
  const act = await doneLine()
  log.act = act ?? null
  log.actWaiting = act?.state === 'waiting'
  log.actLabel = act?.label ?? null
  await sleep(1200)

  // The Pulse pill (just left of the theme switch at the head's right end), pressed: the ritual runs in a thread of its own.
  const tabs = () => [...(pane(0)?.querySelectorAll('[data-tab]') ?? [])].map((t) => t.textContent.replace(/×$/, '').trim())
  log.ritualsListed = ((await window.lanes.pluginList()).find((p) => p.id === 'next')?.rituals ?? []).map((x) => x.id)
  // Its screen has the whole pane: no tabs, no head, the frame edge to edge.
  log.tabsOverIt = pane(1)?.querySelectorAll('[data-tab]').length ?? -1
  log.headOverIt = Boolean(pane(1)?.querySelector('[data-plugin-head]'))
  const pr = pane(1)?.getBoundingClientRect()
  const fr = frame()?.getBoundingClientRect()
  log.edgeToEdge = Boolean(pr && fr) && [pr.left - fr.left, pr.right - fr.right, pr.top - fr.top, pr.bottom - fr.bottom].every((d) => Math.abs(d) <= 2)
  // The pill sits left of the window button and the theme switch, at the head's right end.
  const r2 = frame()?.getBoundingClientRect()
  if (r2) console.log(`lanes-check:press ${Math.round(r2.right - 135)} ${Math.round(r2.top + 30)}`)
  log.pulseRan = await waitFor(async () => (await window.lanes.pluginRituals('next')).find((x) => x.id === 'pulse')?.state === 'done', 20000)
  log.pulse = (await window.lanes.pluginRituals('next')).find((x) => x.id === 'pulse') ?? null
  log.pulseTab = tabs().some((t) => t.startsWith('Next · Pulse'))
  log.tabs = tabs()
  await sleep(1500)

  // Its window button (left of the theme switch): Next in a window of its own, its place in the pane let go.
  const probe = async () => (await window.lanes.devPluginWindow('probe', 'next', 'today')) ?? {}
  const r3 = frame()?.getBoundingClientRect()
  if (r3) console.log(`lanes-check:press ${Math.round(r3.right - 66)} ${Math.round(r3.top + 30)}`)
  log.windowOpen = await waitFor(async () => (await probe()).open === true, 8000)
  log.paneLetGo = await waitFor(() => !q('[data-plugin-screen="next/today"]'), 4000)
  log.windowReady = await waitFor(async () => (await probe()).page?.ready === '1', 15000)
  const w1 = await probe()
  log.window = w1
  log.windowFrame = String(w1.page?.frame ?? '').replace(/\?.*$/, '') === 'lanes-plugin://next/today'
  log.windowDrag = w1.page?.drag === true
  const [ix, iy, iw, ih] = w1.page?.frameRect ?? []
  log.windowEdge = ix === 0 && iy === 0 && iw === w1.page?.inner?.[0] && ih === w1.page?.inner?.[1]
  // Words its screen hands over from there: in the thread pane's composer, unsent.
  await window.lanes.devPluginWindow('say', 'next', 'today', 'From the Next window.')
  log.sayLanded = await waitFor(() => [...(pane(0)?.querySelectorAll('textarea') ?? [])].some((x) => x.value.includes('From the Next window.')), 5000)
  // ⌥7 here: that window comes forward, and no second Next opens in the pane.
  alt7()
  await sleep(1500)
  log.alt7KeptWindow = !q('[data-plugin-screen="next/today"]') && (await probe()).open === true
  await window.lanes.devPluginWindow('shot', 'next', 'today', 'window')
  // Narrow, and its button there (left of the theme switch, in a 60 px head): back in the pane.
  await window.lanes.devPluginWindow('size', 'next', 'today', 600, 720)
  await sleep(1800)
  const w2 = await probe()
  log.windowSized = w2.page?.inner ?? null
  await window.lanes.devPluginWindow('shot', 'next', 'today', 'window-narrow')
  await window.lanes.devPluginWindow('press', 'next', 'today', (w2.page?.inner?.[0] ?? 600) - 66, 30)
  log.windowClosed = await waitFor(async () => (await probe()).open === false, 8000)
  log.backInPane = await waitFor(() => q('[data-plugin-screen="next/today"] iframe'), 6000)
  await sleep(2000)

  // ⌥7 again: put away; the desk stays.
  alt7()
  log.putAway = await waitFor(() => !q('[data-plugin-screen="next/today"]'), 4000)
  log.deskKept = Array.isArray((await call('desk'))?.structuredContent?.desk?.going)
  // ⇧⌥7: to its window, straight from the key.
  key('⁄', { code: 'Digit7', altKey: true, shiftKey: true })
  log.shiftAlt7 = await waitFor(async () => (await probe()).open === true, 8000)
  await waitFor(async () => (await probe()).page?.ready === '1', 15000)
  // Its button, once the screen has read the day (until then a veil covers it): back in the pane.
  for (let tries = 0; tries < 4 && !frame(); tries++) {
    await sleep(1500)
    const w3 = await probe()
    await window.lanes.devPluginWindow('press', 'next', 'today', (w3.page?.inner?.[0] ?? 600) - 66, 30)
    await waitFor(() => frame(), 3000)
  }
  log.backAgain = await waitFor(() => frame(), 3000)
  await sleep(2500)

  log.pass = Boolean(
    log.listed &&
      log.sectionKey === '⌥7' &&
      log.notRunningYet &&
      log.opened &&
      log.frameSrc === 'lanes-plugin://next/today' &&
      log.engineRunning &&
      log.dayRead >= 10 &&
      log.lanes.join(',') === 'Alpha,Beta,Gamma,Home' &&
      log.started &&
      log.startedTitle &&
      log.doneAct &&
      log.actWaiting &&
      log.actLabel === log.startedTitle &&
      log.ritualsListed.join() === 'pulse,morning' &&
      log.pulseRan &&
      log.pulseTab &&
      log.tabsOverIt === 0 &&
      !log.headOverIt &&
      log.edgeToEdge &&
      log.windowOpen &&
      log.paneLetGo &&
      log.windowReady &&
      log.windowFrame &&
      log.windowDrag &&
      log.windowEdge &&
      log.sayLanded &&
      log.alt7KeptWindow &&
      log.windowClosed &&
      log.backInPane &&
      log.putAway &&
      log.deskKept &&
      log.shiftAlt7 &&
      log.backAgain
  )
  return JSON.stringify(log, null, 1)
})()
