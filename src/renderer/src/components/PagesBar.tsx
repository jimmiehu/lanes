import { useEffect, useMemo, useRef, useState } from 'react'
import { STARRED_KEYS, monogramsOf } from '@shared/artifacts'
import { t } from '@shared/i18n'
import { age } from '../lib/format'
import { HomeGlyph, PagesGlyph } from './Chrome'

/**
 * THE PAGES BAR, AND ITS STRIP.
 *
 * The pages you keep — starred, in your order — in a place of their own on
 * the right, for the few pages you come back to all day:
 *
 *  - **The bar** slides in from the window's right edge (⌥6, or the Pages chip
 *    in the top bar): a card for each page with a snapshot of how it last
 *    looked, its name, where it lives, when it changed and its ⌥⌘ key; home
 *    first when home is not one of them; then the pages changed lately, a ☆ on
 *    each to keep one, and *All pages…* (⌘O). A click, ↵, or the page's digit
 *    brings it in front on the right. Drag a card, or ⌥↑ ⌥↓, to put the pages
 *    in another order — the order ⌥⌘1–9 count in.
 *  - **The strip** is the bar kept: pinned, it stands at the window's right
 *    edge, one tile for each page, so a page is a click away without opening
 *    anything — with the right pane given the whole window too. A ☆ tile under
 *    them keeps the page in front.
 *
 * Both are views of the one store of stars (`marks`): the rail's Starred, ⌘O
 * and ⌥⌘1–9 count the same pages in the same order.
 */

/** One page as the bar shows it. */
export interface BarPage {
  path: string
  title: string
  folder: string
  edited: number
}

export interface PageShot {
  url: string
  at: number
}

/** The soft colours a tile is drawn in, one per page. */
const TILE_INKS = ['var(--hl-blue)', 'var(--hl-green)', 'var(--hl-yellow)', 'var(--hl-pink)', 'var(--hl-purple)']
function hashOf(path: string): number {
  let h = 0
  for (let i = 0; i < path.length; i++) h = (h * 31 + path.charCodeAt(i)) >>> 0
  return h
}
/**
 * Each page's colour: the one its path picks, the same wherever it moves —
 * or, where a page before it in the list has that one, the next not taken,
 * so pages side by side are told apart while there are colours to go round.
 */
export function inksOf(paths: readonly string[]): Map<string, string> {
  const out = new Map<string, string>()
  const taken = new Set<number>()
  for (const p of paths) {
    let n = hashOf(p) % TILE_INKS.length
    for (let tries = 0; tries < TILE_INKS.length && taken.has(n); tries++) n = (n + 1) % TILE_INKS.length
    taken.add(n)
    if (taken.size === TILE_INKS.length) taken.clear()
    out.set(p, TILE_INKS[n])
  }
  return out
}
const inkOf = (path: string, inks?: Map<string, string>): string => inks?.get(path) ?? TILE_INKS[hashOf(path) % TILE_INKS.length]

/** The key a page's place gives it: ⌥⌘1 to ⌥⌘9, then none. */
const keyOf = (n: number): string => (n < STARRED_KEYS ? `⌥⌘${n + 1}` : '')

/** The type a page carries while it is dragged to another place. */
const DRAG_TYPE = 'application/x-lanes-page'

interface BarProps {
  /** The pages starred, in their order: the first is ⌥⌘1. */
  pages: BarPage[]
  /** Home, when it is not one of them: shown first, on ⌥4. */
  home: BarPage | null
  /** Which page is home, starred or not, for its house. */
  homePath: string | null
  /** Pages changed lately that are not starred, newest first. */
  recent: BarPage[]
  shots: Record<string, PageShot>
  /** The page in front on the right, if one is. */
  showing: string | null
  /** Whether the strip is kept at the edge. */
  pinned: boolean
  onOpen: (path: string) => void
  onHome: () => void
  onStar: (path: string) => void
  /** `path` to place `to` among the starred pages. */
  onMove: (path: string, to: number) => void
  onFind: () => void
  onPin: (on: boolean) => void
  onClose: () => void
}

type Item = { kind: 'home' | 'page' | 'recent'; page: BarPage; n: number }

export default function PagesBar(p: BarProps): React.JSX.Element {
  const items = useMemo<Item[]>(
    () => [
      ...(p.home ? [{ kind: 'home' as const, page: p.home, n: -1 }] : []),
      ...p.pages.map((page, n) => ({ kind: 'page' as const, page, n })),
      ...p.recent.map((page, n) => ({ kind: 'recent' as const, page, n }))
    ],
    [p.home, p.pages, p.recent]
  )
  const [sel, setSel] = useState(() => Math.max(0, items.findIndex((i) => i.page.path === p.showing)))
  // Moved with ⌥↑ ⌥↓, the selection goes with the page.
  const selPath = useRef<string | null>(items[sel]?.page.path ?? null)
  useEffect(() => {
    const at = items.findIndex((i) => i.page.path === selPath.current)
    if (at !== -1 && at !== sel) setSel(at)
    else if (at === -1 && sel >= items.length) setSel(Math.max(0, items.length - 1))
  }, [items, sel])
  const select = (n: number, scroll = false): void => {
    const c = Math.max(0, Math.min(items.length - 1, n))
    setSel(c)
    selPath.current = items[c]?.page.path ?? null
    if (scroll) box.current?.querySelector(`[data-pages-item="${c}"]`)?.scrollIntoView({ block: 'nearest' })
  }
  const box = useRef<HTMLDivElement | null>(null)
  // The keys are the bar's while it is out; put back, the focus goes back to
  // where it was — the composer, a field — unless something else took it.
  useEffect(() => {
    const was = document.activeElement instanceof HTMLElement ? document.activeElement : null
    box.current?.focus({ preventScroll: true })
    return () => {
      const now = document.activeElement
      if (was && was !== document.body && was.isConnected && (!now || now === document.body)) was.focus({ preventScroll: true })
    }
  }, [])

  const open = (it: Item): void => {
    if (it.kind === 'home') p.onHome()
    else p.onOpen(it.page.path)
  }

  const onKey = (e: React.KeyboardEvent): void => {
    const plain = !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey
    const it = items[sel]
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      p.onClose()
      return
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      e.stopPropagation()
      const step = e.key === 'ArrowDown' ? 1 : -1
      if (e.altKey && !e.metaKey && it?.kind === 'page') {
        const to = it.n + step
        if (to >= 0 && to < p.pages.length) p.onMove(it.page.path, to)
        return
      }
      if (!e.altKey && !e.metaKey) select(sel + step, true)
      return
    }
    if (plain && e.key === 'Enter' && it) {
      e.preventDefault()
      e.stopPropagation()
      open(it)
      return
    }
    // A digit, alone: the page with that key, as ⌥⌘ and the digit would.
    const digit = /^Digit([1-9])$/.exec(e.code)?.[1]
    if (plain && digit) {
      const page = p.pages[Number(digit) - 1]
      e.preventDefault()
      e.stopPropagation()
      if (page) p.onOpen(page.path)
    }
  }

  /* ---------- dragged into another order ---------- */

  const [dragging, setDragging] = useState<string | null>(null)
  /** The gap a dragged page would land in: 0 is before the first. */
  const [gap, setGap] = useState<number | null>(null)
  const drop = (): void => {
    if (dragging !== null && gap !== null) {
      const from = p.pages.findIndex((x) => x.path === dragging)
      if (from !== -1) {
        const to = gap > from ? gap - 1 : gap
        if (to !== from) p.onMove(dragging, to)
      }
    }
    setDragging(null)
    setGap(null)
  }

  const inks = useMemo(() => inksOf(items.map((i) => i.page.path)), [items])
  // Home's first, when it is one of the cards: the letters on a card with no snapshot yet.
  const monos = useMemo(() => monogramsOf([...(p.home ? [p.home.title] : []), ...p.pages.map((x) => x.title)]), [p.home, p.pages])
  // Each item's place in `items`, for ↑ ↓ and the selection drawn.
  const first = p.home ? 1 : 0

  return (
    <div onClick={p.onClose} style={{ position: 'fixed', inset: 0, zIndex: 50 }} data-pages-scrim="1">
      <div
        ref={box}
        tabIndex={-1}
        data-pages-bar="1"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={onKey}
        className="pages-bar"
        style={{
          position: 'absolute',
          top: 46,
          right: 10,
          bottom: 10,
          width: 300,
          background: 'var(--sheet)',
          borderRadius: 10,
          boxShadow: 'var(--sh2)',
          display: 'flex',
          flexDirection: 'column',
          outline: 'none',
          overflow: 'hidden'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '12px 10px 8px 16px', flex: 'none' }}>
          <div style={{ font: '500 8.5px var(--mono)', letterSpacing: '.14em', color: 'var(--mute)', flex: 1 }}>
            {t('PAGES')}
            <span style={{ color: 'var(--faint)', marginLeft: 8 }}>{p.pages.length || ''}</span>
          </div>
          <BarButton
            title={p.pinned ? t('Take the strip away from the edge') : t('Keep a strip of these pages at the edge')}
            on={p.pinned}
            mark="pin"
            onClick={() => p.onPin(!p.pinned)}
          >
            <StripGlyph />
          </BarButton>
          <BarButton title={t('Close (esc)')} mark="close" onClick={p.onClose}>
            <span style={{ font: '400 12px var(--sans)' }}>✕</span>
          </BarButton>
        </div>

        <div
          style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '2px 12px 12px', display: 'flex', flexDirection: 'column' }}
          onDragOver={(e) => {
            if (!dragging) return
            e.preventDefault()
            e.dataTransfer.dropEffect = 'move'
          }}
          onDrop={(e) => {
            if (!dragging) return
            e.preventDefault()
            drop()
          }}
        >
          {p.home ? (
            <Card
              index={0}
              page={p.home}
              shot={p.shots[p.home.path]}
              hint="⌥4"
              home
              starred={false}
              here={p.showing === p.home.path}
              selected={sel === 0}
              mono={monos[0]}
              ink={inkOf(p.home.path, inks)}
              onOpen={p.onHome}
              onStar={() => p.onStar(p.home!.path)}
              onHover={() => select(0)}
            />
          ) : null}
          {p.pages.length === 0 && !p.home ? (
            <div data-pages-empty="1" style={{ padding: '18px 6px 14px', font: '400 11.5px/1.55 var(--sans)', color: 'var(--mute)' }}>
              {t('No pages kept yet. ☆ a page — in its head, on its tab, or below — and it stands here, in the order you give it, a key away.')}
            </div>
          ) : null}
          {p.pages.map((page, n) => {
            const i = first + n
            return (
              <div key={page.path} style={{ position: 'relative' }}>
                {gap === n && dragging ? <DropLine top /> : null}
                <Card
                  index={i}
                  page={page}
                  shot={p.shots[page.path]}
                  hint={keyOf(n)}
                  home={p.homePath === page.path}
                  starred
                  here={p.showing === page.path}
                  selected={sel === i}
                  dragged={dragging === page.path}
                  mono={monos[first + n]}
                  ink={inkOf(page.path, inks)}
                  onOpen={() => p.onOpen(page.path)}
                  onStar={() => p.onStar(page.path)}
                  onHover={() => select(i)}
                  onDragStart={(e) => {
                    e.dataTransfer.setData(DRAG_TYPE, page.path)
                    e.dataTransfer.effectAllowed = 'move'
                    setDragging(page.path)
                  }}
                  onDragOver={(e) => {
                    if (!dragging) return
                    e.preventDefault()
                    const r = e.currentTarget.getBoundingClientRect()
                    setGap(e.clientY < r.top + r.height / 2 ? n : n + 1)
                  }}
                  onDragEnd={() => {
                    setDragging(null)
                    setGap(null)
                  }}
                />
                {gap === n + 1 && n === p.pages.length - 1 && dragging ? <DropLine /> : null}
              </div>
            )
          })}

          {p.recent.length ? (
            <div style={{ padding: '14px 4px 4px', font: '500 8.5px var(--mono)', letterSpacing: '.14em', color: 'var(--mute)' }}>
              {t('CHANGED LATELY')}
            </div>
          ) : null}
          {p.recent.map((page, n) => {
            const i = first + p.pages.length + n
            return (
              <Row
                key={page.path}
                index={i}
                page={page}
                selected={sel === i}
                here={p.showing === page.path}
                ink={inkOf(page.path, inks)}
                onOpen={() => p.onOpen(page.path)}
                onStar={() => p.onStar(page.path)}
                onHover={() => select(i)}
              />
            )
          })}
        </div>

        <div style={{ flex: 'none', borderTop: '1px solid var(--div)' }}>
          <div
            data-pages-find="1"
            onClick={p.onFind}
            className="ctx-item"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '9px 16px',
              cursor: 'pointer',
              font: '500 11.5px var(--sans)',
              color: 'var(--ink)'
            }}
          >
            <div style={{ flex: 1 }}>{t('All pages…')}</div>
            <div style={{ font: '400 9px var(--mono)', color: 'var(--mute)' }}>⌘O</div>
          </div>
          <div style={{ padding: '0 16px 10px', font: '400 9px/1.5 var(--mono)', color: 'var(--faint)' }}>
            {t('↵ open · drag or ⌥↑ ⌥↓ to order · ⌥6')}
          </div>
        </div>
      </div>
    </div>
  )
}

function Card(c: {
  index: number
  page: BarPage
  shot: PageShot | undefined
  hint: string
  home: boolean
  starred: boolean
  here: boolean
  selected: boolean
  dragged?: boolean
  mono: string
  ink: string
  onOpen: () => void
  onStar: () => void
  onHover: () => void
  onDragStart?: (e: React.DragEvent) => void
  onDragOver?: (e: React.DragEvent) => void
  onDragEnd?: () => void
}): React.JSX.Element {
  const [hov, setHov] = useState(false)
  const ring = c.here ? '0 0 0 2px var(--ink)' : c.selected ? '0 0 0 2px var(--focus)' : '0 0 0 1px var(--edge)'
  return (
    <div
      data-pages-item={c.index}
      data-pages-card={c.page.path}
      data-pages-starred={c.starred ? '1' : '0'}
      data-pages-home={c.home ? '1' : undefined}
      data-on={c.here ? '1' : '0'}
      data-sel={c.selected ? '1' : '0'}
      draggable={Boolean(c.onDragStart)}
      onDragStart={c.onDragStart}
      onDragOver={c.onDragOver}
      onDragEnd={c.onDragEnd}
      onClick={c.onOpen}
      onMouseEnter={() => {
        setHov(true)
        c.onHover()
      }}
      onMouseLeave={() => setHov(false)}
      title={c.page.path}
      style={{ padding: '6px 0 8px', cursor: 'pointer', opacity: c.dragged ? 0.4 : 1 }}
    >
      <div
        style={{
          position: 'relative',
          height: 116,
          borderRadius: 7,
          overflow: 'hidden',
          background: c.shot ? 'var(--card)' : c.ink,
          boxShadow: ring,
          transition: 'box-shadow 120ms ease, transform 120ms ease',
          transform: hov && !c.here ? 'translateY(-1px)' : 'none'
        }}
      >
        {c.shot ? (
          <img
            src={c.shot.url}
            alt=""
            draggable={false}
            data-pages-shot="1"
            style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top left', display: 'block' }}
          />
        ) : (
          <div
            data-pages-mono="1"
            style={{
              height: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              font: '600 30px var(--sans)',
              letterSpacing: '-.02em',
              color: 'var(--ink)',
              opacity: 0.75
            }}
          >
            {c.mono}
          </div>
        )}
        <div
          data-pages-star="1"
          onClick={(e) => {
            e.stopPropagation()
            c.onStar()
          }}
          title={c.starred ? t('Unstar: take it out of Pages') : t('Star: keep it here, a key away')}
          style={{
            position: 'absolute',
            top: 6,
            right: 6,
            width: 22,
            height: 22,
            borderRadius: 6,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'var(--sheet)',
            boxShadow: 'var(--sh1)',
            font: '400 12px var(--sans)',
            color: c.starred ? 'var(--ink)' : 'var(--mute)',
            opacity: hov || c.selected ? 1 : 0,
            transition: 'opacity 120ms ease'
          }}
        >
          {c.starred ? '★' : '☆'}
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 2px 0' }}>
        {c.home ? (
          <div title={t('Home (⌥4)')} data-pages-house="1" style={{ display: 'flex', flex: 'none', color: 'var(--ink)', marginLeft: -1 }}>
            <HomeGlyph />
          </div>
        ) : null}
        <div
          style={{
            flex: 1,
            minWidth: 0,
            font: `${c.here ? 650 : 550} 12px var(--sans)`,
            color: 'var(--ink)',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis'
          }}
        >
          {c.page.title}
        </div>
        <div style={{ font: '400 9px var(--mono)', color: 'var(--mute)', flex: 'none' }}>{c.hint}</div>
      </div>
      <div
        style={{
          padding: '2px 2px 0',
          font: '400 9.5px var(--mono)',
          color: 'var(--mute)',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis'
        }}
      >
        {[c.page.folder && c.page.folder !== '.' ? c.page.folder : t('vault'), c.page.edited ? age(c.page.edited) : '']
          .filter(Boolean)
          .join(' · ')}
      </div>
    </div>
  )
}

function Row(r: {
  index: number
  page: BarPage
  selected: boolean
  here: boolean
  ink: string
  onOpen: () => void
  onStar: () => void
  onHover: () => void
}): React.JSX.Element {
  const [hov, setHov] = useState(false)
  return (
    <div
      data-pages-item={r.index}
      data-pages-row={r.page.path}
      data-pages-starred="0"
      data-sel={r.selected ? '1' : '0'}
      onClick={r.onOpen}
      onMouseEnter={() => {
        setHov(true)
        r.onHover()
      }}
      onMouseLeave={() => setHov(false)}
      title={r.page.path}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 9,
        padding: '6px 4px 6px 6px',
        borderRadius: 6,
        cursor: 'pointer',
        background: r.selected ? 'var(--hov)' : 'transparent'
      }}
    >
      <div style={{ width: 8, height: 8, borderRadius: 2, flex: 'none', background: r.ink }} />
      <div
        style={{
          flex: 1,
          minWidth: 0,
          font: `${r.here ? 600 : 500} 11.5px var(--sans)`,
          color: 'var(--ink)',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis'
        }}
      >
        {r.page.title}
      </div>
      <div style={{ font: '400 9px var(--mono)', color: 'var(--mute)', flex: 'none' }}>{r.page.edited ? age(r.page.edited) : ''}</div>
      <div
        data-pages-star="1"
        onClick={(e) => {
          e.stopPropagation()
          r.onStar()
        }}
        title={t('Star: keep it here, a key away')}
        style={{
          width: 20,
          height: 20,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: 5,
          flex: 'none',
          font: '400 12px var(--sans)',
          color: 'var(--mute)',
          opacity: hov || r.selected ? 1 : 0.35
        }}
      >
        ☆
      </div>
    </div>
  )
}

function DropLine({ top }: { top?: boolean }): React.JSX.Element {
  return (
    <div
      data-pages-gap="1"
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        [top ? 'top' : 'bottom']: -1,
        height: 2,
        borderRadius: 1,
        background: 'var(--ink)',
        pointerEvents: 'none'
      }}
    />
  )
}

function BarButton(b: {
  title: string
  on?: boolean
  mark: string
  onClick: () => void
  children: React.ReactNode
}): React.JSX.Element {
  const [hov, setHov] = useState(false)
  return (
    <div
      title={b.title}
      data-pages-action={b.mark}
      data-on={b.on ? '1' : '0'}
      onClick={b.onClick}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      style={{
        width: 24,
        height: 24,
        borderRadius: 7,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: 'pointer',
        background: b.on || hov ? 'var(--chip)' : 'transparent',
        color: b.on ? 'var(--ink)' : 'var(--mute)'
      }}
    >
      {b.children}
    </div>
  )
}

/** A window with a narrow column at its right edge: the strip, kept. */
export function StripGlyph(): React.JSX.Element {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round">
      <rect x="1.9" y="2.7" width="10.2" height="8.6" rx="1.5" />
      <path d="M9.4 2.7v8.6" />
      <path d="M10.75 5.2v.01M10.75 7v.01M10.75 8.8v.01" strokeWidth="1.4" />
    </svg>
  )
}

/* ---------- the strip ---------- */

interface StripProps {
  pages: BarPage[]
  home: BarPage | null
  homePath: string | null
  showing: string | null
  /** The page in front, when it is a page no star keeps: offered a ☆ tile. */
  starrable: BarPage | null
  /** Whether the bar is out, for its button's state. */
  barOpen: boolean
  onOpen: (path: string) => void
  onHome: () => void
  onStar: (path: string) => void
  onMove: (path: string, to: number) => void
  onBar: () => void
}

/**
 * The bar kept at the window's right edge: a tile for each page starred, in
 * their order, its letter or two on its own soft colour; home first when it
 * is no star; and ☆ under them for the page in front when it is no star
 * either. The button at the top brings the whole bar out.
 */
export function PagesStrip(s: StripProps): React.JSX.Element {
  const monos = useMemo(() => monogramsOf(s.pages.map((x) => x.title)), [s.pages])
  const inks = useMemo(() => inksOf([...(s.home ? [s.home.path] : []), ...s.pages.map((x) => x.path)]), [s.home, s.pages])
  const [dragging, setDragging] = useState<string | null>(null)
  return (
    <div
      data-pages-strip="1"
      style={{
        width: 44,
        flex: 'none',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 6,
        padding: '8px 0',
        background: 'var(--card)',
        borderRadius: 10,
        boxShadow: 'var(--sh1)',
        overflowY: 'auto',
        overflowX: 'hidden'
      }}
    >
      <div
        data-pages-strip-bar="1"
        data-on={s.barOpen ? '1' : '0'}
        title={t('Pages (⌥6)')}
        onClick={s.onBar}
        style={{
          width: 28,
          height: 28,
          borderRadius: 8,
          flex: 'none',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          color: s.barOpen ? 'var(--ink)' : 'var(--mute)',
          background: s.barOpen ? 'var(--chip)' : 'transparent'
        }}
      >
        <PagesGlyph />
      </div>
      <div style={{ width: 20, height: 1, background: 'var(--div)', flex: 'none', margin: '1px 0 3px' }} />
      {s.home ? (
        <Tile
          path={s.home.path}
          ink="var(--chip)"
          label={<HomeGlyph />}
          title={t('{page} — home (⌥4)', { page: s.home.title })}
          hint="⌂"
          here={s.showing === s.home.path}
          home
          onOpen={s.onHome}
        />
      ) : null}
      {s.pages.map((page, n) => (
        <Tile
          key={page.path}
          path={page.path}
          ink={inkOf(page.path, inks)}
          label={monos[n]}
          title={`${page.title}${keyOf(n) ? ` (${keyOf(n)})` : ''}${s.homePath === page.path ? ` — ${t('home')}` : ''}`}
          hint={n < STARRED_KEYS ? String(n + 1) : ''}
          here={s.showing === page.path}
          home={s.homePath === page.path}
          faded={dragging === page.path}
          onOpen={() => s.onOpen(page.path)}
          onDragStart={(e) => {
            e.dataTransfer.setData(DRAG_TYPE, page.path)
            e.dataTransfer.effectAllowed = 'move'
            setDragging(page.path)
          }}
          onDragOver={(e) => {
            if (!dragging) return
            e.preventDefault()
            e.dataTransfer.dropEffect = 'move'
          }}
          onDrop={(e) => {
            if (!dragging) return
            e.preventDefault()
            if (dragging !== page.path) s.onMove(dragging, n)
            setDragging(null)
          }}
          onDragEnd={() => setDragging(null)}
        />
      ))}
      {s.starrable ? (
        <div
          data-pages-strip-star={s.starrable.path}
          title={t('Star this page: keep it here, a key away')}
          onClick={() => s.onStar(s.starrable!.path)}
          style={{
            width: 30,
            height: 30,
            borderRadius: 8,
            flex: 'none',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            boxShadow: 'inset 0 0 0 1.2px var(--dot)',
            font: '400 13px var(--sans)',
            color: 'var(--mute)',
            marginTop: 2
          }}
        >
          ☆
        </div>
      ) : null}
    </div>
  )
}

function Tile(x: {
  path: string
  ink: string
  label: React.ReactNode
  title: string
  hint: string
  here: boolean
  home: boolean
  faded?: boolean
  onOpen: () => void
  onDragStart?: (e: React.DragEvent) => void
  onDragOver?: (e: React.DragEvent) => void
  onDrop?: (e: React.DragEvent) => void
  onDragEnd?: () => void
}): React.JSX.Element {
  const [hov, setHov] = useState(false)
  return (
    <div
      data-pages-tile={x.path}
      data-on={x.here ? '1' : '0'}
      data-pages-home={x.home ? '1' : undefined}
      title={x.title}
      draggable={Boolean(x.onDragStart)}
      onDragStart={x.onDragStart}
      onDragOver={x.onDragOver}
      onDrop={x.onDrop}
      onDragEnd={x.onDragEnd}
      onClick={x.onOpen}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, flex: 'none', cursor: 'pointer', opacity: x.faded ? 0.4 : 1 }}
    >
      <div
        style={{
          position: 'relative',
          width: 30,
          height: 30,
          borderRadius: 8,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: x.ink,
          color: 'var(--ink)',
          font: '650 11.5px var(--sans)',
          letterSpacing: '-.01em',
          boxShadow: x.here
            ? '0 0 0 2px var(--card), 0 0 0 3.5px var(--ink)'
            : hov
              ? '0 0 0 2px var(--card), 0 0 0 3.5px var(--focus)'
              : 'none',
          transition: 'box-shadow 120ms ease'
        }}
      >
        {x.label}
        {x.home && typeof x.label === 'string' ? (
          <div
            style={{
              position: 'absolute',
              right: -4,
              top: -4,
              width: 13,
              height: 13,
              borderRadius: 4,
              background: 'var(--sheet)',
              boxShadow: 'var(--sh1)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transform: 'scale(.8)'
            }}
          >
            <HomeGlyph />
          </div>
        ) : null}
      </div>
      <div style={{ font: '400 8px var(--mono)', color: x.here ? 'var(--ink)' : 'var(--faint)', height: 9 }}>{x.hint}</div>
    </div>
  )
}
