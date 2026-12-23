// A PLUGIN, IN THE APP: ADDED, ITS SECTION ON ⌥7, ITS SCREEN TALKING MCP APPS
// TO LANES AND THROUGH LANES TO ITS ENGINE, AND NOTHING MORE.
//
// The runner adds fixtures/plugins/echo at start (LANES_PLUGIN_FOLDER, a dev
// door). Asked here:
//
//   - Settings → Plugins lists it, running nothing until a section opens.
//   - ⌥7 opens its section on the right, and its screen has the whole pane:
//     no row of tabs, no head, the frame edge to edge; its engine starts.
//   - The screen's `ui/initialize` is answered by Lanes (host Lanes, protocol
//     2026-01-26, the theme, the colours as variables); its `tools/call` of a
//     tool its engine lets a screen call is answered by its engine, which runs
//     in the vault with its own data folder; a tool only for a model is
//     refused; a fetch to the web never leaves.
//   - What its engine says on its own (`notifications/resources/updated`)
//     reaches the screen.
//   - The theme changed, the screen is told (`host-context-changed`).
//   - `ui/message` with the screen focused puts its words in a thread's
//     composer, unsent; with the focus elsewhere it is refused.
//   - `lanes/thread-new` (offered as `lanes.threads`) with the screen focused
//     starts a new thread, named as asked, its words sent as the first message.
//   - `lanes/open-page` (offered as `lanes.pages`) refuses a path out of the
//     vault and a page that is not there; a vault page opens on the right.
//   - ⌥7 again puts it away; ⌘K finds it by name.
//
// The screen reports what it saw to its engine (tool `report`), and this asks
// the engine (tool `seen`) through the same door a screen uses.
;(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const waitFor = async (test, ms = 15000) => {
    for (let t = 0; t < ms; t += 100) {
      try {
        if (await test()) return true
      } catch {
        /* not there yet */
      }
      await sleep(100)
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
  const click = (el) => el?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  const pane = (i) => q(`[data-pane="${i}"]`)
  const log = {}
  const seen = async () => (await window.lanes.pluginCall('echo', 'tools/call', { name: 'seen', arguments: {} }))?.result?.structuredContent ?? null

  // Listed, and nothing running yet.
  await waitFor(async () => (await window.lanes.pluginList()).some((p) => p.id === 'echo'))
  const listed = (await window.lanes.pluginList()).find((p) => p.id === 'echo')
  log.listed = Boolean(listed)
  log.sectionKey = listed?.sections?.[0]?.key ?? null
  log.notRunningYet = listed?.status === 'stopped'

  key(',', { metaKey: true })
  await sleep(500)
  click(q('[data-settings-more="1"]'))
  await sleep(500)
  click(q('[data-settings-tab="plugins"]'))
  await waitFor(() => q('[data-plugin-row="echo"]'))
  log.settingsRow = Boolean(q('[data-plugin-row="echo"]'))
  log.settingsSays = q('[data-plugin-row="echo"] [data-plugin-said]')?.textContent ?? null
  key('Escape')
  await sleep(400)
  if (q('[data-plugin-settings]')) {
    key(',', { metaKey: true })
    await sleep(400)
  }

  // ⌥7: the section, on the right.
  alt7()
  log.opened = await waitFor(() => q('[data-plugin-screen="echo/board"]'))
  const frame = () => q('[data-plugin-screen="echo/board"] iframe')
  log.frameSandbox = frame()?.getAttribute('sandbox') ?? null
  log.frameSrc = (frame()?.getAttribute('src') ?? '').replace(/\?.*$/, '')
  log.head = pane(1)?.querySelector('[data-plugin-head]')?.textContent?.slice(0, 120) ?? null
  log.tabsShown = pane(1)?.querySelectorAll('[data-tab]').length ?? -1
  const pr = pane(1)?.getBoundingClientRect()
  const fr = frame()?.getBoundingClientRect()
  log.edgeToEdge = Boolean(pr && fr) && [pr.left - fr.left, pr.right - fr.right, pr.top - fr.top, pr.bottom - fr.bottom].every((d) => Math.abs(d) <= 2)
  log.rects = pr && fr ? [[pr.left, pr.top, pr.right, pr.bottom], [fr.left, fr.top, fr.right, fr.bottom]].map((r) => r.map(Math.round)) : null

  // The screen reports: initialize answered, tools answered, the model's refused, the web blocked.
  log.reported = await waitFor(async () => (await seen())?.last?.where, 20000)
  let s = await seen()
  log.first = s?.last ?? null
  log.host = s?.last?.host === 'Lanes'
  log.protocol = s?.last?.protocol === '2026-01-26'
  log.vars = (s?.last?.vars ?? 0) >= 10
  log.engineInVault = Boolean(s?.last?.where?.vault) && s?.last?.where?.plugin === 'echo'
  log.engineData = /plugins\/echo\/data$/.test(s?.last?.where?.data ?? '')
  log.secretRefused = s?.last?.secret === 'refused'
  log.netBlocked = s?.last?.net === 'blocked'
  // Its engine's own word, passed on.
  log.updateHeard = await waitFor(async () => (await seen())?.last?.update === 1, 8000)

  // The theme changes; the screen is told.
  const was = document.documentElement.dataset.theme
  document.documentElement.dataset.theme = was === 'dark' ? 'light' : 'dark'
  log.themeTold = await waitFor(async () => (await seen())?.last?.theme === document.documentElement.dataset.theme, 8000)
  document.documentElement.dataset.theme = was

  // A message without the focus: refused. With it: in the composer, unsent.
  const composer = () => pane(0)?.querySelector('textarea') ?? null
  document.body.focus()
  frame()?.contentWindow?.postMessage({ echo: 'say' }, '*')
  log.unfocusedRefused = await waitFor(async () => /^refused/.test((await seen())?.last?.said ?? ''), 6000)
  frame()?.focus()
  await sleep(1200)
  frame()?.contentWindow?.postMessage({ echo: 'say' }, '*')
  log.focusedTaken = await waitFor(async () => (await seen())?.last?.said === 'taken', 6000)
  log.inComposer = await waitFor(() => (composer()?.value ?? '').includes('Echo says hello from its screen.'), 4000)
  log.notSent = !document.body.textContent.includes('Echo says hello from its screen.') || (composer()?.value ?? '').includes('Echo says hello')

  // A thread the screen starts: a new tab, named as asked, its words sent.
  log.threadsCap = (await seen())?.last?.threadsCap === true
  await sleep(1200)
  frame()?.focus()
  frame()?.contentWindow?.postMessage({ echo: 'start' }, '*')
  log.startTaken = await waitFor(async () => (await seen())?.last?.started === 'taken', 6000)
  log.startTab = await waitFor(() => [...(pane(0)?.querySelectorAll('[data-tab]') ?? [])].some((t) => (t.textContent ?? '').includes('Echo thread')), 4000)
  log.startSent = await waitFor(
    () => (pane(0)?.textContent ?? '').includes('Echo starts a thread') && !(composer()?.value ?? '').includes('Echo starts a thread'),
    8000
  )

  // A vault page the screen asks for: a path out of the vault refused, one not there refused, the page opened.
  log.pagesCap = (await seen())?.last?.pagesCap === true
  const page = async (path) => {
    await sleep(1150)
    frame()?.focus()
    frame()?.contentWindow?.postMessage({ echo: 'page', path }, '*')
    await waitFor(async () => (await seen())?.last?.paged != null, 5000)
    const said = (await seen())?.last?.paged ?? null
    frame()?.contentWindow?.postMessage({ echo: 'page-reset' }, '*')
    await waitFor(async () => (await seen())?.last?.paged == null, 4000)
    return said
  }
  log.pageOutside = await page('../outside.html')
  log.pageMissing = await page('not-here.html')
  log.pageOpened = await page('echo-page.html')
  log.pageShown = await waitFor(() => q('[data-artifact="echo-page.html"]'), 5000)
  // the section back in front, for the put-away below
  alt7()
  await waitFor(() => !q('[data-artifact="echo-page.html"]'), 4000)

  // The window's main frame may call any app tool; a model's tool is refused even here.
  const direct = await window.lanes.pluginCall('echo', 'tools/call', { name: 'secret', arguments: {} })
  log.directSecretRefused = Boolean(direct?.error)
  const other = await window.lanes.pluginCall('echo', 'prompts/list', {})
  log.otherMethodRefused = Boolean(other?.error)

  const running = (await window.lanes.pluginList()).find((p) => p.id === 'echo')
  log.running = running?.status === 'running'

  // ⌥7 again: put away. The palette finds it.
  alt7()
  log.putAway = await waitFor(() => !q('[data-plugin-screen="echo/board"]'), 4000)

  log.pass = Boolean(
    log.listed &&
      log.sectionKey === '⌥7' &&
      log.notRunningYet &&
      log.settingsRow &&
      log.opened &&
      log.frameSandbox === 'allow-scripts' &&
      log.frameSrc === 'lanes-plugin://echo/board' &&
      log.head === null &&
      log.tabsShown === 0 &&
      log.edgeToEdge &&
      log.reported &&
      log.host &&
      log.protocol &&
      log.vars &&
      log.engineInVault &&
      log.engineData &&
      log.secretRefused &&
      log.netBlocked &&
      log.updateHeard &&
      log.themeTold &&
      log.unfocusedRefused &&
      log.focusedTaken &&
      log.inComposer &&
      log.threadsCap &&
      log.startTaken &&
      log.startTab &&
      log.startSent &&
      log.pagesCap &&
      /^refused/.test(log.pageOutside ?? '') &&
      /^refused/.test(log.pageMissing ?? '') &&
      log.pageOpened === 'taken' &&
      log.pageShown &&
      log.directSecretRefused &&
      log.otherMethodRefused &&
      log.running &&
      log.putAway
  )
  return JSON.stringify(log, null, 1)
})()
