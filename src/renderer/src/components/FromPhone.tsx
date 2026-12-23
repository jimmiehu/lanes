import type { PhoneOffer } from '@shared/fromPhone'
import { t } from '@shared/i18n'
import { age } from '../lib/format'
import { APP_PAD, LEFT_RAIL } from '../lib/layout'
import { PhoneGlyph } from './Rail'

/** Rows the card shows; the rest are counted, and Open them all opens them too. */
const ROWS = 4

/**
 * STARTED ON YOUR IPHONE — a small card when you come back to the Mac.
 *
 * Threads the phone started run here and land in the rail, where nothing says
 * where they came from. So when you come back to the Mac (src/main/fromPhone.ts
 * says when) and the phone started any you have not opened here, this card
 * rises at the foot of the rail's column: how many, each by its name and how long ago,
 * and one button that opens them all in the thread pane. A row opens that one.
 * Not now lets them go: they stay in the rail, and are not offered again.
 *
 * Quiet on purpose: no sound, no dock bounce, nothing in front of what you came
 * back to do. It waits where it is until you answer it, and goes by itself once
 * every thread on it has been opened, from here or from anywhere else.
 */
export default function FromPhone({
  offers,
  low,
  onOpen,
  onOpenAll,
  onLetGo
}: {
  offers: PhoneOffer[]
  /** Nothing under it at the bottom (no status bar): the card sits lower. */
  low: boolean
  onOpen: (id: string) => void
  onOpenAll: () => void
  onLetGo: () => void
}): React.JSX.Element | null {
  const n = offers.length
  if (!n) return null
  const shown = offers.slice(0, ROWS)
  return (
    <div
      data-from-phone={n}
      role="status"
      aria-live="polite"
      className="from-phone"
      style={{
        // In the rail's own column, over its foot, whether the rail is out or not.
        position: 'fixed',
        left: APP_PAD,
        bottom: low ? APP_PAD : 50,
        zIndex: 60,
        width: LEFT_RAIL,
        maxWidth: `calc(100vw - ${2 * APP_PAD}px)`,
        padding: '11px 12px 11px',
        borderRadius: 10,
        background: 'var(--raise)',
        border: '1px solid var(--edge)',
        boxShadow: '0 10px 30px rgba(0,0,0,.14)',
        color: 'var(--ink)'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 7 }}>
        <span className="from-phone-glyph" style={{ display: 'inline-flex' }}>
          <PhoneGlyph size={12} />
        </span>
        <span style={{ flex: 1, minWidth: 0, font: '500 11.5px/1.35 var(--sans)', color: 'var(--ink)' }}>
          {n === 1 ? t('A thread started on your iPhone') : t('{n} threads started on your iPhone', { n })}
        </span>
      </div>

      <div style={{ margin: '0 -5px 9px' }}>
        {shown.map((o) => (
          <button
            key={o.id}
            type="button"
            data-from-phone-row={o.id}
            className="from-phone-row"
            onClick={() => onOpen(o.id)}
            title={t('Open “{title}” here', { title: o.title })}
          >
            <span
              style={{
                flex: 1,
                minWidth: 0,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                textAlign: 'left'
              }}
            >
              {o.title || t('Untitled')}
            </span>
            <span style={{ flex: 'none', font: '400 9.5px var(--mono)', color: 'var(--faint)' }}>{age(o.at)}</span>
          </button>
        ))}
        {n > ROWS ? (
          <div data-from-phone-more="1" style={{ padding: '2px 5px 0', font: '400 10.5px var(--sans)', color: 'var(--mute)' }}>
            {t('and {n} more', { n: n - ROWS })}
          </div>
        ) : null}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <button type="button" data-from-phone-open-all="1" className="update-go" onClick={onOpenAll}>
          {n === 1 ? t('Open it here') : n === 2 ? t('Open both here') : t('Open all {n} here', { n })}
        </button>
        <button
          type="button"
          data-from-phone-not-now="1"
          className="update-quiet"
          onClick={onLetGo}
          title={n === 1 ? t('It stays in the rail') : t('They stay in the rail')}
        >
          {t('Not now')}
        </button>
      </div>
    </div>
  )
}
