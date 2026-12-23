import React, { useEffect, useRef, useState } from 'react'
import { HIGHLIGHTS, LINK_LOOKS, SKINS, type AppState, type Flags } from '@shared/types'
import type { UpdateCheck } from '@shared/update'
import { MEASURE_DEFAULT } from '../lib/theme'
import { k, LANGUAGES, t, type Lang, type LanguageId } from '@shared/i18n'
import { langName } from '../lib/format'
import { tx } from '../lib/i18n'
import { usePaper } from '../lib/skin'

/**
 * Settings (⌘,) — a 290px panel under the top bar, not a modal.
 *
 * Three toggles, the highlight colour and how links wear it, and the keyboard map, which is
 * genuinely all most days need.
 * Appearance is NOT here: it lives in the top bar, because it is a view state
 * you flip while working rather than a preference you go and configure.
 *
 * Everything that changes how the CLI actually runs — models, safety, skills —
 * is real and cannot be dropped, so it lives one row further in. Those are
 * settings you set once; these are the ones you reach for.
 */

const KEYS: [string, string][] = [
  ['⌘K', k('Search threads, notes and tasks')],
  ['⌘T', k('New thread')],
  ['⌘N', k('New note')],
  ['⌘E', k('Write or read the note')],
  ['⌥1', k('Show or hide the browser')],
  ['⌘\\', k('Split')],
  ['⌘W', k('Close tab')],
  ['⇧⌘T', k('Reopen the tab you just closed')],
  ['⌘[ ⌘]', k('Back and forward, per tab')],
  ['⌘1–9', k('Nth tab of this pane')],
  ['⌃⇥', k('Cycle tabs')],
  ['⌥↑ ⌥↓', k('Step the browser')],
  ['⌘F', k('Find in this pane')],
  ['⌥⌘R', k('Read aloud, pause, go on')],
  ['⌘↵', k('Save the open block')],
  ['esc', k('Dismiss — in WRITE, leave it, asking before it discards')],
  ['↵ ⇧↵', k('Send · newline')]
]

function Toggle({
  on,
  label,
  note,
  onClick
}: {
  on: boolean
  label: string
  note: string
  onClick: () => void
}): React.JSX.Element {
  return (
    <div
      onClick={onClick}
      style={{ display: 'flex', alignItems: 'flex-start', gap: 12, cursor: 'pointer' }}
    >
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <div style={{ font: '500 12.5px var(--sans)', color: 'var(--ink)' }}>{t(label)}</div>
        <div style={{ font: '400 11px/1.5 var(--sans)', color: 'var(--ink3)' }}>{t(note)}</div>
      </div>
      <div
        style={{
          width: 30,
          height: 18,
          borderRadius: 99,
          background: on ? 'var(--ink)' : 'var(--track)',
          flex: 'none',
          padding: 2,
          marginTop: 1,
          display: 'flex',
          justifyContent: on ? 'flex-end' : 'flex-start',
          boxSizing: 'border-box'
        }}
      >
        <div
          style={{
            width: 14,
            height: 14,
            borderRadius: '50%',
            background: on ? 'var(--knobOn)' : 'var(--knobOff)',
            boxShadow: 'var(--shk)'
          }}
        />
      </div>
    </div>
  )
}

export default function SettingsPanel({
  state,
  systemLang,
  patch,
  setFlag,
  onMore,
  onClose
}: {
  state: AppState
  /** The Mac's language, out of the ones Lanes speaks: what SYSTEM is now. */
  systemLang: Lang
  patch: (p: Partial<AppState>) => void
  setFlag: (k: keyof Flags) => void
  onMore: () => void
  onClose: () => void
}): React.JSX.Element {
  const paper = usePaper()
  const caps = (w: string): string => (paper ? w : w.toUpperCase())
  const wrap = useRef<HTMLDivElement>(null)
  const [hoverMore, setHoverMore] = useState(false)
  const [hoverCheck, setHoverCheck] = useState(false)
  // Check for updates: running, and what it found last.
  const [checking, setChecking] = useState(false)
  const [found, setFound] = useState<UpdateCheck | null>(null)
  const checkUpdates = (): void => {
    if (checking) return
    setChecking(true)
    setFound(null)
    void window.lanes.updateCheck().then(
      (r) => {
        setFound(r)
        setChecking(false)
      },
      () => {
        setFound({ ok: false, said: t('The check did not finish.') })
        setChecking(false)
      }
    )
  }
  useEffect(() => {
    const off = (e: MouseEvent): void => {
      if (!wrap.current?.contains(e.target as Node)) onClose()
    }
    document.addEventListener('mousedown', off)
    return () => document.removeEventListener('mousedown', off)
  }, [onClose])

  const wide = state.measure > MEASURE_DEFAULT

  return (
    <>
      <div
        style={{
          position: 'fixed',
          inset: 0,
          background: 'var(--veil2)',
          zIndex: 40,
          animation: 'veilIn .14s ease-out'
        }}
      />
      <div
        ref={wrap}
        style={{
          position: 'fixed',
          top: 52,
          right: 16,
          width: 290,
          zIndex: 41,
          borderRadius: 12,
          background: 'var(--sheet)',
          boxShadow: 'var(--sh3)',
          padding: '16px 17px 17px',
          // A short window scrolls the panel rather than cutting off its foot.
          // A grid, not a flex column: in a box that scrolls, a flex column
          // shrinks its rows to fit, and the rules between them with them.
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr)',
          alignContent: 'start',
          gap: 16,
          maxHeight: 'calc(100vh - 68px)',
          overflowY: 'auto',
          boxSizing: 'border-box',
          animation: 'riseIn .14s ease-out'
        }}
      >
        <div
          style={{
            font: '600 8.5px var(--mono)',
            letterSpacing: '.16em',
            color: 'var(--mute)'
          }}
        >
          {t('SETTINGS')}
        </div>

        <Toggle
          on={state.flags.showLane}
          label={k('Lane in the head')}
          note={k('Show which lane or folder the open thing belongs to.')}
          onClick={() => setFlag('showLane')}
        />
        <Toggle
          on={state.flags.railSticky}
          label={k('Keep the browser open')}
          note={k('Otherwise it hides again after you pick something.')}
          onClick={() => setFlag('railSticky')}
        />
        <Toggle
          on={wide}
          label={k('Wide measure')}
          note={k('A longer line, for tables and dense notes.')}
          onClick={() => patch({ measure: wide ? MEASURE_DEFAULT : 860 })}
        />

        {/* The skin: today's look, or Paper. One line, like the language below. */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <div style={{ font: '500 12.5px var(--sans)', color: 'var(--ink)' }}>{t('Look')}</div>
            <div style={{ font: '400 11px/1.5 var(--sans)', color: 'var(--ink3)' }}>{t('Classic, or Paper: the look of the new setup.')}</div>
          </div>
          <div className="seg-t" style={{ display: 'flex', flex: 'none' }}>
            {SKINS.map((s, i, all) => {
              const on = (state.skin ?? 'classic') === s.id
              return (
                <div className="seg-i" data-seg-on={on ? '1' : '0'}
                  key={s.id}
                  data-panel-skin={s.id}
                  data-on={on ? '1' : '0'}
                  onClick={() => patch({ skin: s.id })}
                  style={{
                    height: 22,
                    padding: '0 8px',
                    display: 'flex',
                    alignItems: 'center',
                    border: `1px solid ${on ? 'var(--ink)' : 'var(--edge)'}`,
                    borderRightWidth: i === all.length - 1 ? 1 : 0,
                    borderRadius: i === 0 ? '5px 0 0 5px' : i === all.length - 1 ? '0 5px 5px 0' : 0,
                    background: on ? 'var(--ink)' : 'transparent',
                    color: on ? 'var(--onInk)' : 'var(--ink3)',
                    cursor: 'pointer',
                    font: '500 8.5px var(--mono)',
                    letterSpacing: '.05em'
                  }}
                >
                  {caps(t(s.name))}
                </div>
              )
            })}
          </div>
        </div>

        {/* The marker `==highlights==` are drawn in. Each swatch is the colour
            itself, in the theme you are in. */}
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <div style={{ font: '500 12.5px var(--sans)', color: 'var(--ink)' }}>{t('Highlight')}</div>
            <div style={{ font: '400 11px/1.5 var(--sans)', color: 'var(--ink3)' }}>
              {tx('The colour of {marked} words.', {
                marked: <span style={{ background: 'var(--hl)', color: 'var(--ink)' }}>{t('==marked==')}</span>
              })}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 5, flex: 'none', marginTop: 2 }}>
            {HIGHLIGHTS.map((h) => {
              const on = (state.highlight ?? 'yellow') === h.id
              return (
                <div
                  key={h.id}
                  data-hl-pick={h.id}
                  data-on={on ? '1' : undefined}
                  title={t(h.name)}
                  onClick={() => patch({ highlight: h.id })}
                  style={{
                    width: 16,
                    height: 16,
                    borderRadius: '50%',
                    cursor: 'pointer',
                    background: `var(--hl-${h.id})`,
                    boxShadow: on ? '0 0 0 1.5px var(--sheet), 0 0 0 3px var(--ink)' : 'inset 0 0 0 1px var(--edge)'
                  }}
                />
              )
            })}
          </div>
        </div>

        {/* How links are drawn: in ink, in the highlight's colour, or on its
            marker. The note's own sample wears the pick, in the colour above. */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <div style={{ font: '500 12.5px var(--sans)', color: 'var(--ink)' }}>{t('Links')}</div>
            <div style={{ font: '400 11px/1.5 var(--sans)', color: 'var(--ink3)' }}>
              {tx('How {links} look.', {
                links: (
                  <span className="lanes-link" data-links-sample="1">
                    {t('links')}
                  </span>
                )
              })}
            </div>
          </div>
          <div className="seg-t" style={{ display: 'flex', flex: 'none' }}>
            {LINK_LOOKS.map((l, i, all) => {
              const on = (state.links ?? 'colour') === l.id
              return (
                <div className="seg-i" data-seg-on={on ? '1' : '0'}
                  key={l.id}
                  data-links-pick={l.id}
                  data-on={on ? '1' : '0'}
                  onClick={() => patch({ links: l.id })}
                  style={{
                    height: 22,
                    padding: '0 8px',
                    display: 'flex',
                    alignItems: 'center',
                    border: `1px solid ${on ? 'var(--ink)' : 'var(--edge)'}`,
                    borderRightWidth: i === all.length - 1 ? 1 : 0,
                    borderRadius: i === 0 ? '5px 0 0 5px' : i === all.length - 1 ? '0 5px 5px 0' : 0,
                    background: on ? 'var(--ink)' : 'transparent',
                    color: on ? 'var(--onInk)' : 'var(--ink3)',
                    cursor: 'pointer',
                    font: '500 8.5px var(--mono)',
                    letterSpacing: '.05em'
                  }}
                >
                  {caps(t(l.name))}
                </div>
              )
            })}
          </div>
        </div>

        {/* The language too, though it is set once: it is the one setting
            someone who cannot read the window's language has to find, so it
            is here where ⌘, lands rather than a page further in — one line,
            each named in itself. Settings → Interface has the same three. */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: paper ? 'wrap' : undefined, rowGap: 6 }}>
          <div style={{ flex: 1, minWidth: paper ? 'max-content' : 0, font: '500 12.5px var(--sans)', color: 'var(--ink)' }}>{t('Language')}</div>
          <div className="seg-t" style={{ display: 'flex', flex: 'none' }}>
            {LANGUAGES.map((l, i, all) => {
              const on = (state.language ?? 'system') === l.id
              return (
                <div className="seg-i" data-seg-on={on ? '1' : '0'}
                  key={l.id}
                  data-panel-language={l.id}
                  data-on={on ? '1' : '0'}
                  onClick={() => patch({ language: l.id as LanguageId })}
                  title={l.id === 'system' ? t('Follow the Mac’s language — now {lang}', { lang: langName(systemLang) }) : undefined}
                  style={{
                    height: 22,
                    padding: '0 8px',
                    display: 'flex',
                    alignItems: 'center',
                    border: `1px solid ${on ? 'var(--ink)' : 'var(--edge)'}`,
                    borderRightWidth: i === all.length - 1 ? 1 : 0,
                    borderRadius: i === 0 ? '5px 0 0 5px' : i === all.length - 1 ? '0 5px 5px 0' : 0,
                    background: on ? 'var(--ink)' : 'transparent',
                    color: on ? 'var(--onInk)' : 'var(--ink3)',
                    cursor: 'pointer',
                    font: '500 8.5px var(--mono)',
                    letterSpacing: '.05em'
                  }}
                >
                  {caps(l.id === 'system' ? t('System') : l.name)}
                </div>
              )
            })}
          </div>
        </div>

        <div style={{ height: 1, background: 'var(--div2)' }} />

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {KEYS.map(([k, what]) => (
            <div key={k} style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
              <div
                style={{
                  width: 44,
                  flex: 'none',
                  font: '400 9.5px var(--mono)',
                  color: 'var(--ink3)'
                }}
              >
                {k}
              </div>
              <div style={{ font: '400 11px var(--sans)', color: 'var(--mute)' }}>{t(what)}</div>
            </div>
          ))}
        </div>

        <div style={{ height: 1, background: 'var(--div2)' }} />

        {/* Models, safety and skills change how the CLI actually runs. They are
            not view preferences, so they are not toggles — they are a surface. */}
        <div
          onClick={onMore}
          data-settings-more="1"
          onMouseEnter={() => setHoverMore(true)}
          onMouseLeave={() => setHoverMore(false)}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '7px 8px',
            margin: '0 -8px',
            borderRadius: 7,
            cursor: 'pointer',
            background: hoverMore ? 'var(--hov)' : 'transparent'
          }}
        >
          <div style={{ flex: 1, font: '500 12px var(--sans)', color: 'var(--ink)' }}>
            {t('Models, safety, skills and prompts')}
          </div>
          <div style={{ font: '400 11px var(--sans)', color: 'var(--mute)' }}>→</div>
        </div>

        {/* Check for updates: follow.sh fetches the followed branch's upstream —
            origin/main, for a clone of GitHub — and builds it if it is newer,
            which the rail then offers as Update ready. The one thing Lanes
            starts that reaches past this Mac, and only when pressed. */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div
            onClick={checkUpdates}
            data-update-check="1"
            data-update-checking={checking ? '1' : undefined}
            onMouseEnter={() => setHoverCheck(true)}
            onMouseLeave={() => setHoverCheck(false)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '7px 8px',
              margin: '0 -8px',
              borderRadius: 7,
              cursor: checking ? 'default' : 'pointer',
              background: hoverCheck && !checking ? 'var(--hov)' : 'transparent'
            }}
          >
            <div style={{ flex: 1, font: '500 12px var(--sans)', color: 'var(--ink)' }}>{t('Check for updates')}</div>
            <div style={{ font: '400 11px var(--sans)', color: 'var(--mute)' }}>{checking ? t('Checking…') : ''}</div>
          </div>
          {found ? (
            <div
              data-update-said={found.ok ? 'ok' : 'not'}
              style={{ font: '400 11px/1.45 var(--sans)', color: 'var(--mute)', overflowWrap: 'anywhere' }}
            >
              {/* follow.sh writes a command in backticks; shown as one. */}
              {found.said.split('`').map((part, i) =>
                i % 2 ? (
                  <span key={i} style={{ font: '400 10.5px var(--mono)', color: 'var(--ink3)' }}>
                    {part}
                  </span>
                ) : (
                  part
                )
              )}
            </div>
          ) : null}
        </div>

        {/* Which Lanes this is, where you look first: the version a release
            carries, and the commit it was built from. */}
        <div
          data-version-line="panel"
          style={{ display: 'flex', alignItems: 'baseline', gap: 8, font: '400 9.5px var(--mono)', whiteSpace: 'nowrap' }}
        >
          <div data-version style={{ color: 'var(--ink3)' }}>
            Lanes {__VERSION__}
          </div>
          <div
            data-build
            title={t('The commit this build came from. A trailing + means it was built with uncommitted changes.')}
            style={{ color: 'var(--mute)' }}
          >
            build {__BUILD__}
          </div>
        </div>
      </div>
    </>
  )
}
