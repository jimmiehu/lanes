// AN ARTIFACT FOLLOWS ITS FILE — and a file beside it — scrolled where it was.
//
// While an artifact is on screen the window asks main, once a second, for the
// newest mtime of its page and of every file main served for it; a change that
// has held for 300 ms reloads the frame, and the agent puts the page back where
// it was scrolled to. So:
//
//  - the page rewritten from outside — no tool row, no turn around it — is on
//    screen within two seconds of the write, at the place it was scrolled to;
//  - so is a change to the stylesheet beside it, which the page itself never
//    changed: the stylesheet is one of the files it loaded.
//
// What is on screen is read from inside the frame the only way the window can:
// the page's own script names itself after what it shows — its version and the
// colour its stylesheet gives its text — and its agent says so; where it is
// scrolled, its agent says too. Two seconds are counted from the file's own
// mtime.
//
// Wants the `artifact` stand-in CLI, whose `<<later ms path` writes a file that
// long after the turn with nothing to say it did (see checks/README.md), the
// sample vault and a fresh state. Red before: there were no artifacts.
;(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const pane = (i) => document.querySelector(`[data-pane="${i}"]`)
  const key = (k, extra = {}) =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key: k, metaKey: true, bubbles: true, cancelable: true, ...extra }))
  const press = (k, on = window) => on.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
  const click = (el) => el?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  const waitFor = async (test, ms = 15000) => {
    for (let t = 0; t < ms && !(await test()); t += 50) await sleep(50)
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
  /** The page's newest mtime, as main reckons it — none where there is no such question to ask. */
  const mtime = async (p) => (typeof window.lanes.artifactMtime === 'function' ? window.lanes.artifactMtime(p) : null)
  // What the page is called is its tab's to say (the head is one line with
  // no title since 9 Dec 2026): the tab follows the page's <title>.
  const head = () => (pane(1)?.querySelector('[data-tab-on="1"]')?.getAttribute('title') ?? '').replace(/\s+/g, ' ')
  /** What the agent inside the frame has said, as it arrived. */
  const heard = []
  window.addEventListener('message', (e) => {
    const f = frame()
    if (f && e.source === f.contentWindow && e.data?.lanes === 1) heard.push({ at: Date.now(), ...e.data })
  })
  const titled = (s) => heard.find((m) => (m.type === 'title' || m.type === 'hello') && m.title.includes(s))
  const scrolledTo = (y, after) => heard.find((m) => m.type === 'scroll' && m.at >= after && Math.abs(m.y - y) <= 2)

  const PATH = 'reload/page.html'
  const page = (v) =>
    [
      '<!doctype html><html><head><meta charset="utf-8"><title>Reload</title>',
      '<link rel="stylesheet" href="page.css">',
      "<script>addEventListener('load', () => { document.title = 'Reload · " + v + " · ' + getComputedStyle(document.body).color })</script>",
      '</head><body>',
      `<h1>Reload ${v}</h1>`,
      ...Array.from({ length: 160 }, (_, i) => `<p>Line ${i + 1} of a page tall enough to scroll.</p>`),
      '</body></html>'
    ].join('\n')
  const css = (rgb) => `body { color: rgb(${rgb}); }`
  const log = {}
  await sleep(2000)

  key('t')
  await sleep(600)
  await send(
    [
      'The [page](file:reload/page.html).',
      `<<write ${PATH}`,
      page('V1'),
      '>>',
      '<<write reload/page.css',
      css('10, 20, 30'),
      '>>'
    ].join('\n')
  )
  const link = () => pane(0)?.querySelector(`[data-artifact-link="${PATH}"]`)
  log.linkDrawn = await waitFor(() => Boolean(link()))
  click(link())
  log.firstDrawn = await waitFor(() => Boolean(titled('Reload · V1 · rgb(10, 20, 30)')), 10000)

  // Down the page, where a reader would be when the change comes.
  const Y = 900
  frame()?.contentWindow?.postMessage({ lanes: 1, type: 'scrollTo', x: 0, y: Y }, '*')
  log.scrolledDown = await waitFor(() => Boolean(scrolledTo(Y, 0)), 5000)

  /**
   * A file changed from outside, and how long the page took to show it:
   * from the file's own mtime to the agent saying the page shows it.
   */
  const outside = async (directive, shows, tag) => {
    const was = await mtime(PATH)
    await send(['Later.', directive, '>>'].join('\n'))
    const changed = await waitFor(async () => {
      const m = await mtime(PATH)
      return m !== null && was !== null && m > was + 1
    }, 15000)
    const at = await mtime(PATH)
    const drawn = await waitFor(() => Boolean(titled(shows)), 6000)
    const msg = titled(shows)
    log[`${tag}: written from outside`] = changed
    log[`${tag}: ms from the write to the screen`] = msg && at ? msg.at - Math.round(at) : null
    log[`${tag}: on screen within two seconds`] = drawn && msg && at ? msg.at - at < 2000 : false
    log[`${tag}: the head says it`] = await waitFor(() => head().includes(shows), 3000)
    log[`${tag}: scrolled where it was`] = await waitFor(() => Boolean(msg && scrolledTo(Y, msg.at - 50)), 3000)
  }

  await outside(`<<later 1500 ${PATH}\n${page('V2')}`, 'Reload · V2 · rgb(10, 20, 30)', 'the page')
  await outside(`<<later 1500 reload/page.css\n${css('200, 100, 50')}`, 'Reload · V2 · rgb(200, 100, 50)', 'the stylesheet beside it')

  log.pass = Object.entries(log).every(([k, v]) => k.includes(' ms ') || v === true)
  return log
})()
