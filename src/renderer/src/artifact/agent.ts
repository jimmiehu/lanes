import {
  AROUND,
  COMMENTS_MAX,
  INTENT_MAX,
  STATE_MAX,
  SNIPPET_MAX,
  findQuote,
  windowKeyOf,
  type AnchorState,
  type ArtifactAnchor,
  type WindowMessage
} from '../../../shared/artifacts'
import { scrollsSideways } from '../lib/swipe'

/**
 * THE AGENT — the script Lanes puts first in every artifact's page, and the
 * only thing in that page that speaks for Lanes.
 *
 * It runs inside the artifact's frame, sandboxed with the page: no origin of
 * its own, no bridge, no preload. All it can do is post messages to the window
 * the frame sits in, in one envelope (`{ lanes: 1, type, … }`), and take the
 * window's few replies — and hand over a draft or an act by the one port the
 * window gives it, which the page never holds, and hear on it how the page's
 * acts stand. The window believes none of it beyond what `readAgentMessage`
 * reads, and acts on none of it beyond showing it — at most opening its own
 * comment field, putting a draft in a thread's chip, or having main write an
 * act down in the page's own log: the page runs scripts of its own and can
 * post anything it likes, in the same envelope, so nothing here is a
 * credential, and nothing it says in the envelope writes or sends a word.
 *
 * What it says: what the page is called; where it is scrolled; what its
 * policy refused; the words selected, and the element picked in comment mode,
 * each with the anchor a comment on it would keep; where the thing a new
 * comment is about is now; where each of the artifact's comments was found
 * again; a pin pressed; ⌥⌘M pressed in the page; a wheel turned sideways
 * over it; and, through what the agent
 * gives the page — `window.lanes.draft`, `act`, `onStatus`, `onHome` and
 * `state` — words the page hands over and what it asks done, each only just
 * after a person's press, and what it keeps, once a person touched it. Told
 * it, on the port: how its acts stand, and the home chip pressed.
 * What it draws — the words a comment is about, washed, and a pin beside
 * them — it draws in a closed shadow root of its own, over the page and out of
 * its reach.
 *
 * Built by main's bundle into one script (`agentScript` in
 * electron.vite.config.ts) and served as `lanes-artifact://lanes/agent.js`.
 */
;(() => {
  const here = window as Window & { __lanesAgent?: true }
  // Once per document, and only in a frame: a page opened some other way has
  // nobody to talk to.
  if (here.__lanesAgent || window.parent === window) return
  here.__lanesAgent = true
  const parent = window.parent
  const post = parent.postMessage.bind(parent)
  // Taken now, before any script of the page's runs, so nothing the page does
  // to the prototypes later reaches what a draft is handed over with: the
  // fields of the message that brings the port, the port's own post, and the
  // clock a press is timed by. Each is bound to `call` now, too, and called
  // as a plain function: `getter.call(e)` looks `call` up on
  // `Function.prototype` when it runs, and a page that has put its own there
  // by then is handed the message that brings the port, and the port.
  const uncurry = <A extends unknown[], R>(fn: (...a: A) => R): ((self: unknown, ...a: A) => R) =>
    Function.prototype.call.bind(fn) as (self: unknown, ...a: A) => R
  const getter = (proto: object, name: string): ((self: unknown) => unknown) =>
    uncurry(Object.getOwnPropertyDescriptor(proto, name)?.get as () => unknown)
  const dataOf = getter(MessageEvent.prototype, 'data')
  const sourceOf = getter(MessageEvent.prototype, 'source')
  const portsOf = getter(MessageEvent.prototype, 'ports')
  const stopHere = uncurry(Event.prototype.stopImmediatePropagation)
  const portPost = uncurry(MessagePort.prototype.postMessage as (message: unknown) => void)
  const portOn = uncurry(MessagePort.prototype.addEventListener as (type: string, fn: (e: Event) => void) => void)
  const portStart = uncurry(MessagePort.prototype.start)
  const stringify = JSON.stringify
  const freeze = Object.freeze
  const later = window.setTimeout.bind(window)
  const isList = Array.isArray
  const P = Promise
  const clock = Date.now
  const say = (msg: Record<string, unknown>): void => post({ lanes: 1, ...msg }, '*')
  const box = (r: DOMRect): { x: number; y: number; w: number; h: number } => ({ x: r.left, y: r.top, w: r.width, h: r.height })

  /* ---------- what the page is called ---------- */

  let told: string | null = null
  const tellTitle = (type: 'hello' | 'title'): void => {
    const title = document.title.trim()
    if (type === 'title' && title === told) return
    told = title
    say({ type, title })
  }

  /* ---------- the page's text, as one string ---------- */

  const root = (): HTMLElement => document.body ?? document.documentElement
  /**
   * Every text node under the page's body, in order, and where each starts in
   * the text they make together — the string a quote is searched in, and the
   * one a Range's `toString` agrees with.
   */
  const flat = (): { text: string; nodes: Text[]; starts: number[] } => {
    const nodes: Text[] = []
    const starts: number[] = []
    let text = ''
    const walk = document.createTreeWalker(root(), NodeFilter.SHOW_TEXT)
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      starts.push(text.length)
      nodes.push(n as Text)
      text += (n as Text).data
    }
    return { text, nodes, starts }
  }
  /** How much of the page's text comes before a point in it. */
  const before = (node: Node, offset: number): number => {
    const r = document.createRange()
    r.setStart(root(), 0)
    try {
      r.setEnd(node, offset)
    } catch {
      return 0
    }
    return r.toString().length
  }
  /** The page's text from `from` to `to`, as a Range. */
  const rangeAt = (f: ReturnType<typeof flat>, from: number, to: number): Range | null => {
    const at = (pos: number): [Text, number] | null => {
      for (let i = f.nodes.length - 1; i >= 0; i -= 1) {
        if (f.starts[i] <= pos) return [f.nodes[i], Math.min(pos - f.starts[i], f.nodes[i].data.length)]
      }
      return null
    }
    const a = at(from)
    const b = at(to)
    if (!a || !b) return null
    const r = document.createRange()
    r.setStart(a[0], a[1])
    r.setEnd(b[0], b[1])
    return r
  }

  /* ---------- a selector, short and unique ---------- */

  const only = (sel: string, el: Element): boolean => {
    try {
      const all = document.querySelectorAll(sel)
      return all.length === 1 && all[0] === el
    } catch {
      return false
    }
  }
  /**
   * The element by its own unique `id`; else by a `data-*` attribute only it
   * has; else by its place among its kind, up to the nearest ancestor with a
   * unique id, or the body.
   */
  const selectorFor = (el: Element): string => {
    const tag = el.tagName.toLowerCase()
    if (el.id && only(`#${CSS.escape(el.id)}`, el)) return `#${CSS.escape(el.id)}`
    for (const a of [...el.attributes]) {
      if (!a.name.startsWith('data-') || a.value.length > 80) continue
      const sel = `${tag}[${a.name}="${CSS.escape(a.value)}"]`
      if (only(sel, el)) return sel
    }
    const parts: string[] = []
    for (let cur: Element | null = el; cur && cur !== document.documentElement; cur = cur.parentElement) {
      if (cur !== el && cur.id && only(`#${CSS.escape(cur.id)}`, cur)) {
        parts.unshift(`#${CSS.escape(cur.id)}`)
        break
      }
      const kind = cur.tagName.toLowerCase()
      const kin = cur.parentElement ? [...cur.parentElement.children].filter((c) => c.tagName === cur!.tagName) : [cur]
      parts.unshift(kin.length > 1 ? `${kind}:nth-of-type(${kin.indexOf(cur) + 1})` : kind)
    }
    return parts.join(' > ')
  }

  /* ---------- what a new comment would be about ---------- */

  /** The words or the element a comment is being written about, followed as the page scrolls. */
  let target: { range: Range } | { el: Element } | null = null
  const targetRect = (): DOMRect | null =>
    target ? ('range' in target ? target.range.getBoundingClientRect() : target.el.getBoundingClientRect()) : null

  let selTimer = 0
  let hadSelection = false
  const tellSelection = (): void => {
    const sel = getSelection()
    const r = sel && sel.rangeCount && !sel.isCollapsed ? sel.getRangeAt(0) : null
    const exact = r ? r.toString() : ''
    if (!r || !exact.trim() || host.contains(r.commonAncestorContainer)) {
      if (hadSelection) say({ type: 'selection', anchor: null })
      hadSelection = false
      return
    }
    const f = flat()
    const at = before(r.startContainer, r.startOffset)
    const common = r.commonAncestorContainer
    const el = common.nodeType === 1 ? (common as Element) : (common.parentElement ?? root())
    const anchor: ArtifactAnchor = {
      selector: selectorFor(el),
      tag: el.tagName.toLowerCase(),
      quote: {
        exact,
        prefix: f.text.slice(Math.max(0, at - AROUND), at),
        suffix: f.text.slice(at + exact.length, at + exact.length + AROUND)
      }
    }
    target = { range: r.cloneRange() }
    hadSelection = true
    const rect = r.getClientRects()[0] ?? r.getBoundingClientRect()
    say({ type: 'selection', anchor, rect: box(rect) })
  }
  document.addEventListener('selectionchange', () => {
    window.clearTimeout(selTimer)
    selTimer = window.setTimeout(tellSelection, 150)
  })

  /* ---------- comment mode: an element picked ---------- */

  let picking = false
  let hovering: Element | null = null
  const ours = (e: Event): boolean => e.composedPath().includes(host)
  const setPicking = (on: boolean, tell: boolean): void => {
    if (picking === on) return
    picking = on
    hovering = null
    drawHover()
    if (tell) say({ type: 'picking', on })
  }
  const pick = (t: EventTarget | null): void => {
    let el = t instanceof Element ? t : t instanceof Node ? t.parentElement : null
    if (!el || el === document.documentElement) el = root()
    const snippet = (el.textContent ?? '').replace(/^\s+/, '').slice(0, SNIPPET_MAX)
    target = { el }
    setPicking(false, true)
    say({
      type: 'pick',
      anchor: { selector: selectorFor(el), tag: el.tagName.toLowerCase(), quote: { exact: snippet, prefix: '', suffix: '' } },
      rect: box(el.getBoundingClientRect())
    })
  }
  // While picking, the page has no say in what a press does: every press is
  // taken here first, on the way down, and the click is the pick.
  for (const kind of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'auxclick', 'contextmenu']) {
    window.addEventListener(
      kind,
      (e) => {
        if (!picking || ours(e)) return
        e.preventDefault()
        e.stopImmediatePropagation()
        if (kind === 'click') pick(e.target)
      },
      true
    )
  }
  window.addEventListener(
    'mousemove',
    (e) => {
      if (!picking || ours(e)) return
      const el = e.target instanceof Element ? e.target : null
      if (el === hovering) return
      hovering = el
      drawHover()
    },
    true
  )
  window.addEventListener(
    'keydown',
    (e) => {
      if (picking && e.key === 'Escape') {
        e.preventDefault()
        e.stopImmediatePropagation()
        setPicking(false, true)
        return
      }
      // ⌥⌘M, as in the window: the caret is in the page, so the window
      // cannot hear it. Said, and nothing more — the window decides.
      if (e.metaKey && e.altKey && !e.ctrlKey && !e.shiftKey && e.code === 'KeyM') {
        e.preventDefault()
        e.stopImmediatePropagation()
        say({ type: 'commentKey' })
        return
      }
      // ⌥4, home, the same way: said, and the window decides. Typed on the
      // page, it is a key on the page and counts as one for what it keeps —
      // counted here, since it stops before the touch below would hear it.
      if (e.altKey && !e.metaKey && !e.ctrlKey && !e.shiftKey && e.code === 'Digit4') {
        e.preventDefault()
        e.stopImmediatePropagation()
        if (e.isTrusted) touched = true
        say({ type: 'homeKey' })
      }
    },
    true
  )
  // The window's own keys — ⌘K, ⌘1–9, ⌃⇥, ⌥1–3, ⌥5, ⌥⇥ — said once the page
  // has had its turn and not taken them: looked at after the whole of the
  // keydown has gone through the page, and said only when none of its own
  // handlers called preventDefault. A page with a ⌘K of its own keeps it. The
  // ⌥ ones stay in a field, where they type a character.
  window.addEventListener('keydown', (e) => {
    const el = document.activeElement as HTMLElement | null
    const typing =
      el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || Boolean(el?.isContentEditable)
    const key = windowKeyOf(e, typing)
    if (!key) return
    setTimeout(() => {
      if (!e.defaultPrevented) say({ type: 'key', key })
    }, 0)
  })

  /*
   * A wheel turned sideways over the page — the two-finger swipe that folds
   * the left of the window away and brings it back — passed on to the window,
   * which hears none of what is turned over a frame by itself. Once the page
   * has had its turn, as a key is: said with whether the page took it, by a
   * handler of its own or by something under the pointer that can still
   * scroll that way, so the window can tell where the swipe ends either way.
   * A person's wheel only; and when it was made, by the event's own stamp.
   */
  window.addEventListener(
    'wheel',
    (e) => {
      if (!e.isTrusted || !e.deltaX) return
      const dx = e.deltaX
      const dy = e.deltaY
      const from = e.target
      const at = performance.timeOrigin + e.timeStamp
      later(() => say({ type: 'wheel', dx, dy, at, taken: e.defaultPrevented || scrollsSideways(from, dx) }), 0)
    },
    { passive: true }
  )

  /* ---------- what it draws: a layer of its own ---------- */

  const host = document.createElement('lanes-overlay')
  // Styles through the CSSOM, never a stylesheet: a page whose own policy
  // allows no inline style still lets these be set.
  const style = (el: HTMLElement, s: Partial<CSSStyleDeclaration>): HTMLElement => Object.assign(el.style, s) && el
  style(host, { all: 'initial', position: 'absolute', top: '0', left: '0', width: '0', height: '0', zIndex: '2147483647', pointerEvents: 'none', display: 'block' })
  const shade = host.attachShadow({ mode: 'closed' })
  const marks = style(document.createElement('div'), { position: 'absolute', top: '0', left: '0' })
  const hoverBox = style(document.createElement('div'), {
    position: 'absolute',
    display: 'none',
    outline: '2px solid rgba(20, 20, 20, .75)',
    outlineOffset: '1px',
    background: 'rgba(20, 20, 20, .06)',
    borderRadius: '2px'
  })
  shade.append(marks, hoverBox)
  const attach = (): void => {
    if (!host.isConnected) document.documentElement.append(host)
  }

  function drawHover(): void {
    const r = picking && hovering ? hovering.getBoundingClientRect() : null
    if (!r) {
      hoverBox.style.display = 'none'
      return
    }
    style(hoverBox, {
      display: 'block',
      left: `${r.left + scrollX}px`,
      top: `${r.top + scrollY}px`,
      width: `${r.width}px`,
      height: `${r.height}px`
    })
  }

  /* ---------- the artifact's comments, found again and pinned ---------- */

  let comments: { id: string; anchor: ArtifactAnchor; sent: boolean }[] = []
  /** Where each comment's anchor is on this page: a range of its words, or its element. */
  const found = new Map<string, { range: Range | null; el: Element | null }>()

  /**
   * Where a comment is now: its element by its selector, while that element's
   * text still holds the comment's words; else its words wherever they are in
   * the page, its prefix and suffix choosing between repeats; else nowhere —
   * loose.
   */
  const locate = (a: ArtifactAnchor, f: ReturnType<typeof flat>): { state: AnchorState; range: Range | null; el: Element | null } => {
    let el: Element | null = null
    try {
      el = document.querySelector(a.selector)
    } catch {
      el = null
    }
    const exact = a.quote.exact
    if (el && !host.contains(el) && (el.textContent ?? '').includes(exact)) {
      if (!exact) return { state: 'held', range: null, el }
      const base = before(el, 0)
      const i = findQuote(el.textContent ?? '', a.quote)
      return { state: 'held', range: rangeAt(f, base + i, base + i + exact.length), el }
    }
    if (exact.trim()) {
      const i = findQuote(f.text, a.quote)
      if (i >= 0) return { state: 'moved', range: rangeAt(f, i, i + exact.length), el: null }
    }
    return { state: 'loose', range: null, el: null }
  }

  const anchorAll = (): void => {
    const f = flat()
    found.clear()
    const states: { id: string; state: AnchorState }[] = []
    for (const c of comments) {
      const got = locate(c.anchor, f)
      states.push({ id: c.id, state: got.state })
      if (got.state !== 'loose') found.set(c.id, { range: got.range, el: got.el })
    }
    const pins = draw()
    say({ type: 'anchored', states, pins })
  }

  /** The words washed and a pin beside them, for every comment found. How many pins. */
  const draw = (): number => {
    attach()
    marks.replaceChildren()
    let pins = 0
    for (const c of comments) {
      const at = found.get(c.id)
      if (!at) continue
      const rects = at.range ? [...at.range.getClientRects()] : at.el ? [at.el.getBoundingClientRect()] : []
      const wash = c.sent ? 'rgba(120, 120, 120, .18)' : 'rgba(255, 196, 0, .3)'
      for (const r of rects) {
        if (!r.width && !r.height) continue
        marks.append(
          style(document.createElement('div'), {
            position: 'absolute',
            left: `${r.left + scrollX}px`,
            top: `${r.top + scrollY}px`,
            width: `${r.width}px`,
            height: `${r.height}px`,
            background: at.range ? wash : 'transparent',
            outline: at.range ? 'none' : `2px solid ${c.sent ? 'rgba(120,120,120,.5)' : 'rgba(230, 170, 0, .8)'}`,
            borderRadius: '2px'
          })
        )
      }
      const first = rects.find((r) => r.width || r.height)
      if (!first) continue
      const pin = style(document.createElement('div'), {
        position: 'absolute',
        left: `${first.right + scrollX + 2}px`,
        top: `${first.top + scrollY - 9}px`,
        width: '14px',
        height: '14px',
        borderRadius: '7px',
        background: c.sent ? '#8a8a8a' : '#1c1c1c',
        boxShadow: '0 0 0 2px #fff, 0 1px 3px rgba(0,0,0,.3)',
        pointerEvents: 'auto',
        cursor: 'pointer'
      })
      pin.addEventListener('click', (e) => {
        e.stopPropagation()
        e.preventDefault()
        say({ type: 'open', id: c.id, rect: box(first) })
      })
      marks.append(pin)
      pins += 1
    }
    return pins
  }

  /* ---------- the window's few words ---------- */

  let wanted: { x: number; y: number } | null = null
  const restore = (): void => {
    if (wanted) window.scrollTo(wanted.x, wanted.y)
  }
  window.addEventListener('message', (e: MessageEvent) => {
    if (e.source !== parent) return
    const m = e.data as Partial<WindowMessage> | null
    if (!m || m.lanes !== 1) return
    if (m.type === 'scrollTo') {
      const x = Number(m.x)
      const y = Number(m.y)
      if (!Number.isFinite(x) || !Number.isFinite(y)) return
      wanted = { x, y }
      restore()
      if (document.readyState !== 'complete') window.addEventListener('load', restore, { once: true })
    } else if (m.type === 'comments' && Array.isArray(m.list)) {
      comments = m.list.slice(0, COMMENTS_MAX)
      if (document.readyState !== 'loading') anchorAll()
    } else if (m.type === 'picking') {
      setPicking(Boolean(m.on), false)
    } else if (m.type === 'settled') {
      target = null
      getSelection()?.removeAllRanges()
      hadSelection = false
    } else if (m.type === 'reveal' && typeof m.id === 'string') {
      const at = found.get(m.id)
      const el = at?.range?.startContainer.parentElement ?? at?.el ?? null
      el?.scrollIntoView({ block: 'center' })
      const r = at?.range ? at.range.getClientRects()[0] : at?.el?.getBoundingClientRect()
      say({ type: 'open', id: m.id, rect: r ? box(r) : { x: 0, y: 0, w: 0, h: 0 } })
    }
  })
  window.addEventListener('wheel', () => (wanted = null), { passive: true })
  window.addEventListener('keydown', () => (wanted = null))

  /* ---------- where it is scrolled, and when it moves ---------- */

  let frame = 0
  const moved = (): void => {
    if (frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      say({ type: 'scroll', x: window.scrollX, y: window.scrollY })
      const r = targetRect()
      if (r) say({ type: 'target', rect: box(r) })
      drawHover()
    })
  }
  window.addEventListener('scroll', moved, { passive: true })
  // A page laid out again — the frame resized, an image loaded, a script
  // adding to it — moves what the marks were drawn over.
  let relay = 0
  const again = (): void => {
    window.clearTimeout(relay)
    relay = window.setTimeout(() => {
      if (comments.length) anchorAll()
      moved()
    }, 200)
  }
  window.addEventListener('resize', again)
  window.addEventListener('load', again)

  /* ---------- what the page hands over ---------- */

  /*
   * `window.lanes.draft(label, text)`: the page's words, for its thread's
   * composer, unsent — and only just after a person pressed somewhere on the
   * page. A press is the one thing no script can make (`isTrusted`, which a
   * page cannot redefine), so a page cannot hand words over on its own, nor by
   * taking the focus while somebody types elsewhere and catching their keys:
   * keys do not count, a press does.
   *
   * The words go to the window by a port of their own, which the window hands
   * this agent on every load and which the page never holds: the message that
   * brings it is taken here first, and goes no further. A draft posted in the
   * envelope like everything else is not taken. The window decides the rest:
   * once a second, while the page has the focus. Only a person sends.
   *
   * It answers whether the words were handed over. `window.lanes` is
   * replaceable, like anything else on the page's window: a page that wants a
   * `lanes` of its own may have one.
   */
  const PRESS_MS = 2000
  let pressed = -Infinity
  /**
   * The press an act may still use: the same press as `pressed`, used up by
   * the first act after it. One press, one act — a page cannot turn one click
   * into a burst of them.
   */
  let actPress = -Infinity
  window.addEventListener(
    'pointerdown',
    (e) => {
      if (!e.isTrusted) return
      pressed = clock()
      actPress = pressed
    },
    true
  )
  /**
   * Whether a person has touched the page on this load — pressed, typed or
   * scrolled with the wheel in it, or pressed the home chip with it in front:
   * what `state.set` waits for, so a page nobody has touched keeps nothing.
   * A key counts here, as it does not for an act: a filter is often typed.
   */
  let touched = false
  for (const kind of ['pointerdown', 'keydown', 'wheel']) {
    window.addEventListener(
      kind,
      (e) => {
        if (e.isTrusted) touched = true
      },
      { capture: true, passive: true }
    )
  }
  let port: MessagePort | null = null
  /** What the page asked on the port, waiting for the window's answer, by the number it went with. */
  let asked = 0
  const answers = new Map<number, (v: unknown) => void>()
  /** How the page's acts stand, as the window last said — null until it has. */
  let acts: readonly unknown[] | null = null
  /** The page's `onStatus` callbacks. */
  const hearing = new Set<(acts: unknown) => void>()
  /** The page's `onHome` callbacks. */
  const homing = new Set<() => void>()
  /** One callback told: one that throws is reported in the console, and stops no other. */
  const tellOne = (cb: (acts: unknown) => void): void => {
    try {
      cb(acts)
    } catch (err) {
      later(() => {
        throw err
      }, 0)
    }
  }
  /** Questions asked before the port came, sent when it does. */
  const waiting: (() => void)[] = []
  const heardOnPort = (e: Event): void => {
    const m = dataOf(e) as Partial<WindowMessage> | null
    if (!m || m.lanes !== 1) return
    if ((m.type === 'acted' || m.type === 'answer') && typeof m.seq === 'number') {
      const done = answers.get(m.seq)
      answers.delete(m.seq)
      done?.(m.result)
    } else if (m.type === 'status' && isList(m.acts)) {
      const list: unknown[] = []
      for (let i = 0; i < m.acts.length; i += 1) list[i] = freeze(m.acts[i])
      acts = freeze(list)
      for (const cb of [...hearing]) tellOne(cb)
    } else if (m.type === 'home') {
      // Home, asked for with this page in front: back to its top, which the
      // window keeps as its place, and its own way home run. Pressed in the
      // window, the chip or ⌥4, it counts as a touch — a person pressed
      // something for this page; a `homeKey` a page said does not.
      if (m.pressed === true) touched = true
      wanted = null
      window.scrollTo(0, 0)
      say({ type: 'scroll', x: 0, y: 0 })
      for (const cb of [...homing]) tellOne(cb)
    }
  }
  window.addEventListener(
    'message',
    (e) => {
      if (sourceOf(e) !== parent) return
      const m = dataOf(e) as Partial<WindowMessage> | null
      if (!m || m.lanes !== 1 || m.type !== 'port') return
      port = (portsOf(e) as readonly MessagePort[])[0] ?? null
      stopHere(e)
      if (!port) return
      portOn(port, 'message', heardOnPort)
      portStart(port)
      for (const send of waiting.splice(0)) send()
    },
    true
  )
  /** How long a question waits for the port to come, and then for its answer. */
  const PORT_WAIT_MS = 5000
  const ANSWER_MS = 10000
  const refusal = (reason: string): Readonly<Record<string, unknown>> => freeze({ ok: false, reason })
  /** An answer at once — made with the Promise taken before the page ran, not its `resolve`, which a page can replace. */
  const settle = (v: unknown): Promise<unknown> => new P((done) => done(v))
  /**
   * One question for the window, on the port: sent once the port is there —
   * a page's own script runs before the window has handed it one — and
   * answered by the number it went with. No port within 5 s is `not-ready`;
   * no answer within 10 s, `failed`.
   */
  const ask = (msg: Record<string, unknown>, read?: (answer: unknown) => unknown): Promise<unknown> =>
    new P((settled) => {
      // The answer, made what the page is told before it is told it.
      const done = (v: unknown): void => settled(read ? read(v) : v)
      asked += 1
      const n = asked
      let sent = false
      const send = (): void => {
        if (sent || !port) return
        sent = true
        answers.set(n, done)
        portPost(port, { lanes: 1, ...msg, seq: n })
        later(() => {
          if (answers.delete(n)) done(refusal('failed'))
        }, ANSWER_MS)
      }
      if (port) send()
      else {
        waiting.push(send)
        later(() => {
          if (sent) return
          sent = true
          done(refusal('not-ready'))
        }, PORT_WAIT_MS)
      }
    })

  /*
   * `window.lanes.act(intent)`: one thing the page asks done, written down by
   * Lanes in the artifact's action log for whatever reads it — never done by
   * Lanes, never sent to a thread. Only just after a person's press on the
   * page, as a draft, and one act to a press. The intent goes as a string of
   * JSON, made by the `JSON.stringify` taken before the page ran, and main
   * reads it as an intent or refuses it, saying which field. It answers
   * `{ ok, id, at }` or `{ ok: false, reason, field? }`.
   */
  const act = (intent: unknown): Promise<unknown> => {
    if (clock() - actPress > PRESS_MS) return settle(refusal('no-press'))
    actPress = -Infinity
    let json: unknown
    try {
      json = stringify(intent)
    } catch {
      json = undefined
    }
    if (typeof json !== 'string') return settle(refusal('invalid'))
    if (json.length > INTENT_MAX) return settle(refusal('too-long'))
    return ask({ type: 'act', intent: json })
  }

  /*
   * `window.lanes.onStatus(cb)`: each of the page's acts and how its reader
   * says it stands, `pending` where it says nothing — told `cb` at once if
   * the window has said, and again whenever it changes. Answers a function
   * that stops it.
   */
  const onStatus = (cb: unknown): (() => void) => {
    if (typeof cb !== 'function') return () => undefined
    const f = cb as (acts: unknown) => void
    hearing.add(f)
    if (acts) later(() => hearing.has(f) && tellOne(f), 0)
    return () => {
      hearing.delete(f)
    }
  }

  /*
   * `window.lanes.onHome(cb)`: the home chip (⌥4) pressed while this page is
   * home and in front — the page back at its top, and `cb` told, to show its
   * overview. Answers a function that stops it.
   */
  const onHome = (cb: unknown): (() => void) => {
    if (typeof cb !== 'function') return () => undefined
    const f = cb as () => void
    homing.add(f)
    return () => {
      homing.delete(f)
    }
  }

  /*
   * `window.lanes.state`: what the page keeps, one plain object of JSON of at
   * most 64 KiB, kept by Lanes beside the vault's notes and handed back to
   * this page alone. `get()` answers it, or null; `set(value)` keeps it in
   * place of what was kept — only once a person has touched the page on this
   * load — and answers `{ ok }` or why not.
   */
  const state = freeze({
    get: (): Promise<unknown> =>
      ask({ type: 'stateGet' }, (r) => {
        const got = r as { ok?: boolean; value?: unknown } | null
        return got && got.ok === true ? got.value ?? null : null
      }),
    set: (value: unknown): Promise<unknown> => {
      if (!touched) return settle(refusal('no-input'))
      let json: unknown
      try {
        json = stringify(value)
      } catch {
        json = undefined
      }
      if (typeof json !== 'string' || json[0] !== '{') return settle(refusal('not-json'))
      if (json.length > STATE_MAX) return settle(refusal('too-big'))
      return ask({ type: 'stateSet', value: json })
    }
  })

  Object.defineProperty(window, 'lanes', {
    value: freeze({
      draft: (label: unknown, text: unknown): boolean => {
        if (!port || clock() - pressed > PRESS_MS) return false
        portPost(port, { lanes: 1, type: 'draft', label: String(label ?? ''), text: String(text ?? '') })
        return true
      },
      act,
      onStatus,
      onHome,
      state
    }),
    writable: true,
    configurable: true
  })

  /* ---------- what the policy stopped ---------- */

  document.addEventListener('securitypolicyviolation', (e) => {
    say({ type: 'blocked', uri: String(e.blockedURI ?? '') })
  })

  /* ---------- once the page is parsed ---------- */

  const hello = (): void => {
    attach()
    tellTitle('hello')
    // A page may name itself later, from a script; the head follows it.
    new MutationObserver(() => tellTitle('title')).observe(document.head ?? document.documentElement, {
      subtree: true,
      childList: true,
      characterData: true
    })
    // And a page that changes its own text is found again a moment later.
    new MutationObserver((ms) => {
      if (ms.every((m) => m.target === host || host.contains(m.target))) return
      if (!host.isConnected) attach()
      again()
    }).observe(root(), { subtree: true, childList: true, characterData: true })
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hello, { once: true })
  else hello()
})()
