// THE TWO-FINGER SWIPE, MADE OVER A PAGE.
//
// An artifact's page is a frame of its own, and a wheel turned over it never
// reaches the window: a swipe made with the pointer over a page — which is
// where the pointer is, most of the time, when the page has the right pane
// and the left of the window is folded away — did nothing at all. The page's
// agent now passes the wheel on, once the page has had its turn, and the
// window reads it with its own.
//
// A page on the right, a thread beside it and the rail open; the pointer on
// the page. Real wheels, turned there through the debugger with the time each
// was made (`lanes-check:wheel <x> <y> <dx> <dy> <ms>`):
//
//  - left folds the thread pane, left again the rail; right brings the rail
//    back, and a second right, straight after the first while its glide is
//    still running, the thread pane;
//  - over a strip on the page that scrolls sideways, the strip keeps the
//    swipe while it has room to go, and nothing folds;
//  - a vertical scroll of the page folds nothing;
//  - and a page that says a swipe on its own, with the pointer somewhere
//    else, folds nothing either.
//
// Wants the `artifact` stand-in CLI, the sample vault and a fresh state. Red
// before: nothing folded or came back from over the page.
;(async () => {
  let clock = Date.now()
  const sleep = (ms) => {
    clock += ms
    return new Promise((r) => setTimeout(r, ms))
  }
  const pane = (i) => document.querySelector(`[data-pane="${i}"]`)
  const key = (k, extra = {}) =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key: k, metaKey: true, bubbles: true, cancelable: true, ...extra }))
  const press = (k, on = window) => on?.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
  const click = (el) => el?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  const waitFor = async (test, ms = 10000) => {
    for (let t = 0; t < ms && !(await test()); t += 50) await new Promise((r) => setTimeout(r, 50))
    return Boolean(await test())
  }
  const send = async (text) => {
    const c = pane(0)?.querySelector('textarea')
    if (!c) return false
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(c, text)
    c.dispatchEvent(new Event('input', { bubbles: true }))
    await sleep(200)
    press('Enter', c)
    return true
  }
  const frame = () => document.querySelector('iframe[data-artifact-frame]')
  const shown = () => document.querySelector('[data-artifact]')?.getAttribute('data-artifact') ?? null
  const railShown = () => document.querySelector('[data-rail-shell]')?.getAttribute('data-rail-shell') === 'open'
  const panes = () => [...document.querySelectorAll('[data-pane]')].map((p) => p.dataset.pane).join(',')
  const where = () => `${railShown() ? 'rail' : 'no rail'} · ${panes()}`

  /** What the page says of itself: its title, which its script sets to the strip's place. */
  const said = []
  window.addEventListener('message', (e) => {
    const f = frame()
    if (!f || e.source !== f.contentWindow || e.data?.lanes !== 1) return
    if (e.data.type === 'title' || e.data.type === 'hello') said.push(e.data.title)
    if (e.data.type === 'wheel') raw.push(e.data)
  })
  /** Every wheel the page's agent said, taken or not. */
  const raw = []
  /** And every wheel a page handed the window. */
  const handed = []
  window.addEventListener('lanes:page-wheel', (e) => handed.push(e.detail))

  /** A real wheel at a point, made `ms` after the last one. */
  const wheel = async (x, y, dx, dy = 0, ms = 8) => {
    clock += ms
    console.log(`lanes-check:wheel ${Math.round(x)} ${Math.round(y)} ${dx} ${dy} ${Math.round(clock)}`)
    await new Promise((r) => setTimeout(r, ms))
  }
  /** A swipe at a point: fingers speeding up, then the glide, cut after `glide` frames. */
  const swipe = async (at, sign, { glide = 30, dy = 0 } = {}) => {
    for (let k = 1; k <= 8; k += 1) await wheel(at.x, at.y, (sign * 30 * k) / 8, dy ? (dy * k) / 8 : 0)
    for (let k = 1; k <= glide; k += 1) await wheel(at.x, at.y, Math.round(sign * 30 * 0.95 ** k), dy ? Math.round(dy * 0.95 ** k) : 0)
  }
  const settle = async () => {
    await sleep(700)
    return where()
  }
  /** A point on the page, in the window: `fx`, `fy` its share of the frame across and down. */
  const on = (fx, fy) => {
    const r = frame().getBoundingClientRect()
    return { x: r.left + r.width * fx, y: r.top + r.height * fy }
  }

  const page = [
    '<!doctype html><html><head><meta charset="utf-8"><title>Swipe page</title></head>',
    '<body style="margin:0;padding:24px;font:14px sans-serif">',
    '<h1>A page Claude wrote</h1>',
    '<div id="strip" style="overflow-x:auto;width:60%;height:120px;margin:20px 0;border:1px solid #888">',
    '<div style="width:3000px;height:100px;background:linear-gradient(90deg,#ddd,#444)"></div></div>',
    '<div style="height:3000px"></div>',
    '<script>',
    "const strip = document.getElementById('strip');",
    "addEventListener('load', () => { const b = strip.getBoundingClientRect(); document.title = 'strip at ' + Math.round(b.left + 60) + ' ' + Math.round(b.top + 60) });",
    "strip.addEventListener('scroll', () => { document.title = 'strip ' + Math.round(strip.scrollLeft) });",
    '</script></body></html>'
  ].join('')

  const log = {}
  await sleep(2000)
  key('t')
  await sleep(600)
  await send(['A page: [the page](file:swipe/page.html).', '<<write swipe/page.html', page, '>>'].join('\n'))
  const link = () => pane(0)?.querySelector('[data-artifact-link="swipe/page.html"]')
  log.linkDrawn = await waitFor(() => Boolean(link()))
  if (!log.linkDrawn) return JSON.stringify({ ...log, pass: false })
  click(link())
  log.opened = await waitFor(() => shown() === 'swipe/page.html' && said.length > 0, 10000)
  await sleep(800)
  log.atStart = where()

  /* ---------- over the page: fold, fold, back, back ---------- */

  // Low on the page, clear of the strip.
  const clear = () => on(0.5, 0.8)
  const steps = [where()]
  await swipe(clear(), 1)
  steps.push(await settle())
  await swipe(clear(), 1)
  steps.push(await settle())
  // Right, and right again 30 ms after its glide was cut.
  await swipe(clear(), -1, { glide: 12 })
  await sleep(30)
  await swipe(clear(), -1)
  steps.push(await settle())
  log.steps = steps
  log.wheelsSaid = raw.length
  log['the page passed its wheels on'] = handed.length > 0
  log['over the page: left, left, then right twice in quick succession'] =
    steps.join(' | ') === ['rail · 0,1', 'rail · 1', 'no rail · 1', 'rail · 0,1'].join(' | ')

  /* ---------- the strip keeps its swipe ---------- */

  const before = where()
  // Where the strip is, as the page said it on load, in the window.
  const placed = said.map((t) => /^strip at (\d+) (\d+)$/.exec(t ?? '')).find(Boolean)
  const box = frame().getBoundingClientRect()
  const strip = placed ? { x: box.left + Number(placed[1]), y: box.top + Number(placed[2]) } : on(0.3, 0.15)
  log.stripPlaced = Boolean(placed)
  await swipe(strip, 1)
  log.afterStrip = await settle()
  log.stripSaid = said[said.length - 1]
  log['the strip scrolled'] = /^strip [1-9]/.test(said[said.length - 1] ?? '')
  log['and nothing folded'] = log.afterStrip === before

  /* ---------- a vertical scroll folds nothing ---------- */

  await swipe(clear(), 0.2, { dy: 60 })
  log.afterVertical = await settle()
  log['a vertical scroll folds nothing'] = log.afterVertical === before

  /* ---------- a page that says a swipe, unseen ---------- */

  // The pointer over the thread pane, and the page saying wheels on its own:
  // posted in the envelope, as any script of the page's could.
  const threads = pane(0)?.getBoundingClientRect()
  await wheel(threads.left + 40, threads.top + threads.height / 2, 0, 1)
  await sleep(300)
  const n = handed.length
  // A frame cannot be scripted from the window (no same origin), so the
  // page's lie is made the way it would arrive: a message from its window.
  for (let k = 0; k < 20; k += 1) {
    window.dispatchEvent(new MessageEvent('message', { data: { lanes: 1, type: 'wheel', dx: 40, dy: 0, at: Date.now(), taken: false }, source: frame().contentWindow }))
    await sleep(16)
  }
  log.afterLie = await settle()
  log['the window was handed them'] = handed.length > n
  log['a page saying a swipe unseen folds nothing'] = log.afterLie === before

  log.pass =
    log.opened &&
    log.atStart === 'rail · 0,1' &&
    log['the page passed its wheels on'] &&
    log['over the page: left, left, then right twice in quick succession'] &&
    log['the strip scrolled'] &&
    log['and nothing folded'] &&
    log['a vertical scroll folds nothing'] &&
    log['a page saying a swipe unseen folds nothing']
  return JSON.stringify(log, null, 1)
})()
