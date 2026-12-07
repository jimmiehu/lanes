import { remoteUrl, type Via } from '@shared/elsewhere'
import { t } from '@shared/i18n'

/**
 * A THREAD THAT IS RUNNING SOMEWHERE ELSE, drawn above its composer.
 *
 * Most often a session started on the phone: the Claude app on this Mac runs
 * it, and keeps it up between turns. Lanes shows its turns as they come, but
 * it will not start a process of its own on the same session while that one
 * is up — two writers on one transcript each carry on from their own copy of
 * the conversation, and the thread parts in two. So the note says where the
 * thread is, and offers the two ways on: a copy of the thread to write in
 * here, or the session's own page on claude.ai, when it has one.
 *
 * Drawn like LimitNote: nothing is broken and nothing is waiting on you, so it
 * is a card, not a fault's box. `nudge` counts the sends it turned away; each
 * one flashes it once, so Enter is answered where the eye already is.
 */
export default function ElsewhereNote({
  busy,
  remote,
  via,
  nudge,
  padX,
  onCopy
}: {
  busy: boolean
  remote: string | null
  via: Via | null
  nudge: number
  padX: string
  onCopy: () => void
}): React.JSX.Element {
  const url = remote ? remoteUrl(remote) : null
  const app = Boolean(url) || via === 'app'
  const label = app
    ? busy
      ? t('ANSWERING IN THE CLAUDE APP')
      : t('OPEN IN THE CLAUDE APP')
    : via === 'terminal'
      ? busy
        ? t('ANSWERING IN A TERMINAL')
        : t('OPEN IN A TERMINAL')
      : busy
        ? t('ANSWERING ELSEWHERE')
        : t('OPEN ELSEWHERE')
  const where = app
    ? t('The Claude app on this Mac is running this thread, most likely for your phone.')
    : via === 'terminal'
      ? t('Claude Code in a terminal is running this thread.')
      : t('Another Claude Code process on this Mac is running this thread.')

  return (
    <div style={{ flex: 'none', padding: `0 ${padX} 12px` }}>
      <div
        key={nudge}
        data-elsewhere={busy ? 'busy' : 'idle'}
        data-elsewhere-where={app ? 'app' : (via ?? 'other')}
        className={nudge ? 'elsewhere-nudge' : undefined}
        style={{
          borderRadius: 9,
          padding: '12px 16px 13px',
          background: 'var(--card)',
          boxShadow: 'inset 0 0 0 1px var(--edge)',
          display: 'flex',
          flexDirection: 'column',
          gap: 8
        }}
      >
        <div
          style={{
            font: '600 8.5px var(--mono)',
            letterSpacing: '.18em',
            color: 'var(--mute)'
          }}
        >
          {label}
        </div>
        <div style={{ font: '400 12px/1.6 var(--sans)', color: 'var(--ink2)' }}>
          {where}{' '}
          {t(
            'Lanes follows along. Writing here as well would split it in two, so write in a copy, or end it there first.'
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingTop: 2 }}>
          <div
            data-elsewhere-act="copy"
            role="button"
            onClick={onCopy}
            style={{
              font: '500 11.5px var(--sans)',
              color: 'var(--sheet)',
              background: 'var(--ink)',
              borderRadius: 7,
              padding: '6px 12px',
              cursor: 'pointer',
              flex: 'none'
            }}
          >
            {t('Write in a copy')}
          </div>
          {url ? (
            <a
              data-elsewhere-act="open"
              href={url}
              target="_blank"
              rel="noreferrer"
              title={url}
              style={{
                font: '400 11.5px var(--sans)',
                color: 'var(--ink2)',
                boxShadow: 'inset 0 0 0 1px var(--edge)',
                borderRadius: 7,
                padding: '6px 12px',
                textDecoration: 'none',
                flex: 'none'
              }}
            >
              {t('Open on claude.ai')}
            </a>
          ) : null}
        </div>
      </div>
    </div>
  )
}
