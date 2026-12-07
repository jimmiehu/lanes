import type { GraphView } from '@shared/graph'
import { k, t, tn } from '@shared/i18n'

/** What a grouping is called where the panel names it — keys, said with `t`. */
const GROUND: Record<string, { between: string; many: string; none: string }> = {
  lane: { between: k('BETWEEN LANES'), many: k('lanes'), none: k('no lane holds') },
  folder: { between: k('BETWEEN FOLDERS'), many: k('folders'), none: k('no folder holds') },
  cluster: { between: k('BETWEEN CLUSTERS'), many: k('clusters'), none: k('no cluster holds') }
}

/**
 * THE GRAPH'S PANEL: what the picture adds up to, beside it. With nothing
 * picked, the vault's shape — how many notes, how many hang together, the
 * keystones, the islands, how the links run between lanes — and the filters.
 * With a note picked, that note's relations: what it links to and from,
 * which way, how far it reaches, the notes it shares neighbours with without
 * a link, and the shortest way to another note. See docs/graph.md.
 *
 * Only shows: every number here is worked out by shared/graphShape.ts, and
 * every row hands its note back to the pane (GraphPane.tsx), which picks it,
 * lights it on the canvas while the pointer is over the row, or opens it.
 * Set as the details panel under a pane's head is set, so it reads as part
 * of the same chrome.
 */

export interface PanelFact {
  label: string
  value: string
  /** Said when the pointer rests on the row. */
  hint?: string
}

export interface PanelSelected {
  i: number
  title: string
  path: string
  facts: PanelFact[]
  links: { i: number; title: string; path: string; dir: 'both' | 'out' | 'in' }[]
  shared: { i: number; title: string; path: string; common: number }[]
}

interface Props {
  facts: PanelFact[]
  keystones: { i: number; title: string; path: string; share: number; holds: number }[]
  islands: { part: number; i: number; title: string; path: string; size: number }[]
  crossings: { a: string; b: string; la: string; lb: string; links: number }[]
  /** The grounds the graph is cut into, and the notes no ground holds as key ''. */
  grounds: { key: string; label: string; size: number }[]
  /** What a ground is called here: "lane", "folder", "cluster". */
  groundWord: string
  view: GraphView
  selected: PanelSelected | null
  /** The way from the note picked to another, or null; [] when no links join them. */
  path: { i: number; title: string; path: string }[] | null
  depth: number
  onPick: (i: number) => void
  onHover: (i: number) => void
  onOpen: (i: number, newTab: boolean) => void
  onView: (patch: Partial<GraphView>) => void
  onDepth: (d: number) => void
  onCrossing: (c: { a: string; b: string } | null) => void
  onClear: () => void
  onClearPath: () => void
  onIsland: (part: number) => void
}

const label: React.CSSProperties = { font: '600 8.5px var(--mono)', letterSpacing: '.16em', color: 'var(--mute)', padding: '18px 0 6px' }
const hint: React.CSSProperties = {
  font: '400 10.5px var(--sans)',
  color: 'var(--faint)',
  letterSpacing: 0,
  marginLeft: 6,
  textTransform: 'none'
}

function Section({
  title,
  aside,
  children,
  mark
}: {
  title: string
  aside?: string
  children: React.ReactNode
  mark: string
}): React.JSX.Element {
  return (
    <div data-graph-section={mark}>
      <div style={label}>
        {title}
        {aside ? <span style={hint}>{aside}</span> : null}
      </div>
      {children}
    </div>
  )
}

function Fact({ f }: { f: PanelFact }): React.JSX.Element {
  return (
    <div title={f.hint} style={{ display: 'flex', alignItems: 'baseline', minHeight: 22, gap: 8 }}>
      <div style={{ width: 86, flex: 'none', font: '400 11px var(--sans)', color: 'var(--mute)' }}>{f.label}</div>
      <div
        style={{
          minWidth: 0,
          font: '400 11.5px var(--sans)',
          lineHeight: 1.4,
          color: 'var(--ink)',
          overflowWrap: 'anywhere',
          padding: '2px 0'
        }}
      >
        {f.value}
      </div>
    </div>
  )
}

/** A row that is a note: a click picks it, a double-click or ⌘-click opens it, and the pointer over it lights it on the canvas. */
function Row(p: {
  kind: string
  id: string
  mark?: React.ReactNode
  title: string
  meta?: string
  i: number
  on: Props
  onClick?: () => void
  onEnter?: () => void
  onLeave?: () => void
}): React.JSX.Element {
  return (
    <div
      className="graph-row"
      data-graph-row={p.kind}
      data-graph-id={p.id}
      title={p.title}
      onClick={(e) => {
        if (p.onClick) return p.onClick()
        if (e.metaKey || e.ctrlKey) p.on.onOpen(p.i, true)
        else p.on.onPick(p.i)
      }}
      onDoubleClick={() => {
        if (!p.onClick) p.on.onOpen(p.i, false)
      }}
      onMouseEnter={() => (p.onEnter ? p.onEnter() : p.on.onHover(p.i))}
      onMouseLeave={() => (p.onLeave ? p.onLeave() : p.on.onHover(-1))}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '4px 8px',
        margin: '0 -8px',
        borderRadius: 7,
        cursor: 'pointer',
        minWidth: 0
      }}
    >
      {p.mark !== undefined ? (
        <div
          style={{ width: 14, flex: 'none', display: 'flex', justifyContent: 'center', font: '400 11px var(--mono)', color: 'var(--mute)' }}
        >
          {p.mark}
        </div>
      ) : null}
      <div
        style={{
          flex: 1,
          minWidth: 0,
          font: '400 12px var(--sans)',
          color: 'var(--ink2)',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap'
        }}
      >
        {p.title}
      </div>
      {p.meta ? <div style={{ flex: 'none', font: '400 10.5px var(--mono)', color: 'var(--mute)' }}>{p.meta}</div> : null}
    </div>
  )
}

/** A word that switches something, set as the graph's other actions are: underlined when on. */
function Toggle(p: { on: boolean; label: string; title: string; mark: string; run: () => void }): React.JSX.Element {
  return (
    <div
      onClick={p.run}
      title={p.title}
      className="note-copy"
      data-graph-action={p.mark}
      data-on={p.on ? '1' : '0'}
      style={{
        cursor: 'pointer',
        font: '400 11px var(--sans)',
        color: p.on ? 'var(--ink)' : undefined,
        textDecorationLine: p.on ? 'underline' : 'none',
        textDecorationColor: 'var(--rule)',
        textUnderlineOffset: 3,
        whiteSpace: 'nowrap'
      }}
    >
      {p.label}
    </div>
  )
}

const Dot = ({ color, hollow }: { color: string; hollow?: boolean }): React.JSX.Element => (
  <span
    style={{
      width: 7,
      height: 7,
      borderRadius: 7,
      background: hollow ? 'transparent' : color,
      border: hollow ? `1.2px dashed ${color}` : undefined,
      display: 'inline-block'
    }}
  />
)

const pct = (x: number): string => `${Math.round(x * 100)}%`
const arrow = { both: '⇄', out: '→', in: '←' } as const

export default function GraphPanel(p: Props): React.JSX.Element {
  const v = p.view
  const choices = (
    mark: string,
    items: { label: string; value: number; title: string }[],
    now: number,
    run: (n: number) => void
  ): React.JSX.Element => (
    <div style={{ display: 'flex', gap: 9, flexWrap: 'wrap' }}>
      {items.map((it) => (
        <Toggle
          key={it.value}
          on={now === it.value}
          label={it.label}
          title={it.title}
          mark={`${mark}-${it.value}`}
          run={() => run(it.value)}
        />
      ))}
    </div>
  )
  const filterLine = (name: string, body: React.ReactNode): React.JSX.Element => (
    <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, minHeight: 24 }}>
      <div style={{ width: 56, flex: 'none', font: '400 11px var(--sans)', color: 'var(--mute)' }}>{name}</div>
      <div style={{ minWidth: 0, flex: 1 }}>{body}</div>
    </div>
  )
  const s = p.selected
  return (
    <div
      data-graph-panel="1"
      style={{
        width: 252,
        flex: 'none',
        borderLeft: '1px solid var(--div)',
        overflowY: 'auto',
        overflowX: 'hidden',
        padding: '0 18px 24px',
        boxSizing: 'border-box',
        background: 'var(--sheet)'
      }}
    >
      {s ? (
        <div data-graph-picked={s.path}>
          <div style={{ ...label, display: 'flex', alignItems: 'center' }}>
            <span style={{ flex: 1 }}>{t('NOTE')}</span>
            <span
              className="note-copy"
              data-graph-action="clear"
              title={t('Let go of this note — esc')}
              onClick={p.onClear}
              style={{ cursor: 'pointer', font: '400 13px var(--sans)', letterSpacing: 0 }}
            >
              ×
            </span>
          </div>
          <div style={{ font: '600 13.5px var(--sans)', color: 'var(--ink)', lineHeight: 1.35, overflowWrap: 'anywhere' }}>{s.title}</div>
          <div style={{ font: '400 10.5px var(--mono)', color: 'var(--mute)', marginTop: 3, overflowWrap: 'anywhere' }}>{s.path}</div>
          <div style={{ display: 'flex', gap: 12, marginTop: 8, marginBottom: 4 }}>
            <Toggle
              on={false}
              label={t('open  ↵')}
              title={t('Open it here, in the graph’s tab — or double-click it; ⌘[ comes back')}
              mark="open"
              run={() => p.onOpen(s.i, false)}
            />
            <Toggle
              on={false}
              label={t('new tab  ⌘↵')}
              title={t('Open it in a tab of its own, and keep the graph')}
              mark="open-tab"
              run={() => p.onOpen(s.i, true)}
            />
          </div>
          <div style={{ marginTop: 8 }}>
            {s.facts.map((f) => (
              <Fact key={f.label} f={f} />
            ))}
          </div>
          <Section title={t('FOCUS')} aside={t('only notes this near')} mark="focus">
            {choices(
              'depth',
              [
                { label: t('all'), value: 0, title: t('Every note') },
                { label: t('1 step'), value: 1, title: t('Only this note and the notes it links with') },
                { label: '2', value: 2, title: t('Notes up to two links away') },
                { label: '3', value: 3, title: t('Notes up to three links away') }
              ],
              p.depth,
              p.onDepth
            )}
          </Section>
          {p.path ? (
            <Section
              title={t('THE WAY')}
              aside={p.path.length ? tn(p.path.length - 1, '{n} step', '{n} steps') : t('no links join them')}
              mark="path"
            >
              {p.path.map((n, k) => (
                <Row key={n.path} kind="path" id={n.path} mark={k === 0 ? '·' : '↓'} title={n.title} i={n.i} on={p} />
              ))}
              <div
                className="note-copy"
                data-graph-action="clear-path"
                onClick={p.onClearPath}
                style={{ cursor: 'pointer', font: '400 11px var(--sans)', marginTop: 4 }}
              >
                {t('clear the way')}
              </div>
            </Section>
          ) : null}
          <Section title={t('LINKS')} aside={s.links.length ? t('⇄ both ways · → to · ← from') : t('none')} mark="links">
            {s.links.map((l) => (
              <Row key={l.i} kind="link" id={l.path} mark={arrow[l.dir]} title={l.title} i={l.i} on={p} />
            ))}
          </Section>
          {s.shared.length ? (
            <Section title={t('SHARES NEIGHBOURS')} aside={t('no link between')} mark="shared">
              {s.shared.map((x) => (
                <Row key={x.i} kind="shared" id={x.path} title={x.title} meta={t('{n} in common', { n: x.common })} i={x.i} on={p} />
              ))}
            </Section>
          ) : null}
          {!p.path ? (
            <div style={{ font: '400 10.5px var(--sans)', color: 'var(--faint)', marginTop: 14 }}>
              {t('⇧-click another note for the shortest way to it.')}
            </div>
          ) : null}
        </div>
      ) : (
        <div>
          <Section title={t('THE VAULT')} mark="vault">
            {p.facts.map((f) => (
              <Fact key={f.label} f={f} />
            ))}
          </Section>
          <Section title={t('KEYSTONES')} aside={p.keystones.length ? t('most paths run through') : t('none stands out')} mark="keystones">
            {p.keystones.map((ks) => (
              <Row
                key={ks.i}
                kind="keystone"
                id={ks.path}
                mark={<Dot color="var(--graphKey)" />}
                title={ks.title}
                meta={ks.holds ? `${pct(ks.share)} · ${t('holds {n}', { n: ks.holds })}` : pct(ks.share)}
                i={ks.i}
                on={p}
              />
            ))}
          </Section>
          {p.islands.length ? (
            <Section title={t('ISLANDS')} aside={t('linked only to each other')} mark="islands">
              {p.islands.slice(0, 8).map((x) => (
                <Row
                  key={x.part}
                  kind="island"
                  id={x.path}
                  mark={<Dot color="var(--ink3)" hollow />}
                  title={x.title}
                  meta={tn(x.size, '{n} note', '{n} notes')}
                  i={x.i}
                  on={p}
                  onClick={() => p.onIsland(x.part)}
                />
              ))}
              {p.islands.length > 8 ? (
                <div style={{ font: '400 10.5px var(--sans)', color: 'var(--faint)', padding: '2px 0' }}>
                  {t('and {n} more', { n: p.islands.length - 8 })}
                </div>
              ) : null}
            </Section>
          ) : null}
          {p.crossings.length ? (
            <Section title={t(GROUND[p.groundWord]?.between ?? '')} aside={t('links across')} mark="crossings">
              {p.crossings.slice(0, 6).map((c) => (
                <Row
                  key={`${c.a}\n${c.b}`}
                  kind="crossing"
                  id={`${c.a}\n${c.b}`}
                  title={`${c.la}  ⇄  ${c.lb}`}
                  meta={String(c.links)}
                  i={-1}
                  on={p}
                  onClick={() => {}}
                  onEnter={() => p.onCrossing({ a: c.a, b: c.b })}
                  onLeave={() => p.onCrossing(null)}
                />
              ))}
            </Section>
          ) : null}
        </div>
      )}
      <Section title={t('SHOW')} mark="show">
        {p.grounds.length > 1
          ? filterLine(
              t(GROUND[p.groundWord]?.many ?? ''),
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                {p.grounds.map((g) => {
                  const off = v.hidden.includes(g.key)
                  return (
                    <Toggle
                      key={g.key}
                      on={!off}
                      label={g.label.toLowerCase()}
                      title={(() => {
                        const where = g.key ? t('in {label}', { label: g.label }) : t(GROUND[p.groundWord]?.none ?? '')
                        return off
                          ? tn(g.size, 'Bring back the {n} note {where}', 'Bring back the {n} notes {where}', { where })
                          : tn(g.size, 'Step back the {n} note {where}', 'Step back the {n} notes {where}', { where })
                      })()}
                      mark={`ground:${g.key}`}
                      run={() => p.onView({ hidden: off ? v.hidden.filter((h) => h !== g.key) : [...v.hidden, g.key] })}
                    />
                  )
                })}
              </div>
            )
          : null}
        {filterLine(
          t('edited'),
          choices(
            'edited',
            [
              { label: t('any'), value: 0, title: t('Every note, however long since it was written') },
              { label: t('week'), value: 7, title: t('Only notes written in the last seven days stand out') },
              { label: t('month'), value: 30, title: t('Only notes written in the last thirty days stand out') },
              { label: t('quarter'), value: 90, title: t('Only notes written in the last ninety days stand out') }
            ],
            v.edited,
            (n) => p.onView({ edited: n as GraphView['edited'] })
          )
        )}
        {filterLine(
          t('draw'),
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <Toggle
              on={v.unlinked}
              label={t('loose notes')}
              title={
                v.unlinked ? t('Take the shelf of notes with no links away') : t('Set the notes with no links out on a shelf under the graph')
              }
              mark="unlinked"
              run={() => p.onView({ unlinked: !v.unlinked })}
            />
            <Toggle
              on={v.threads}
              label={t('threads')}
              title={v.threads ? t('Hide the threads') : t('Draw each thread beside the notes it worked on')}
              mark="threads"
              run={() => p.onView({ threads: !v.threads })}
            />
          </div>
        )}
        {filterLine(
          t('mark'),
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <Toggle
              on={v.keystones}
              label={t('keystones')}
              title={v.keystones ? t('Draw the keystones like any note') : t('Draw the keystones in their colour, named first')}
              mark="keystones"
              run={() => p.onView({ keystones: !v.keystones })}
            />
            <Toggle
              on={v.islands}
              label={t('islands')}
              title={v.islands ? t('Stop drawing round the islands') : t('Draw a dashed line round each island')}
              mark="islands"
              run={() => p.onView({ islands: !v.islands })}
            />
          </div>
        )}
      </Section>
    </div>
  )
}
