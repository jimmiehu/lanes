import { useEffect, useState } from 'react'
import type { Phone } from '@shared/elsewhere'
import { t } from '@shared/i18n'

/**
 * A THREAD OF LANES' OWN, OPEN TO THE PHONE (Continue on phone), drawn above
 * its composer.
 *
 * The thread's process has attached it to claude.ai through Remote Control, so
 * the Claude app on the phone lists it with the rest of its Code sessions.
 * Unlike a session the Claude app runs (ElsewhereNote), nothing is split: what
 * is typed there and what is typed here go into the one process, one turn
 * after the other, so the composer stays as it is. The card says where to find
 * it, what it needs (Lanes open, the Mac awake), and how to end it.
 *
 * Drawn as ElsewhereNote and LimitNote are: nothing is broken and nothing is
 * waiting on you, so a card, not a fault's box. A refusal is said in the CLI's
 * own words, which are the only ones that know why.
 */
export default function PhoneNote({
  phone,
  padX,
  onOff,
  onAgain
}: {
  phone: Phone
  padX: string
  onOff: () => void
  onAgain: () => void
}): React.JSX.Element {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1600)
    return () => clearTimeout(timer)
  }, [copied])

  const label =
    phone.state === 'failed'
      ? t('NOT ON YOUR PHONE')
      : phone.state === 'starting'
        ? t('OPENING TO YOUR PHONE')
        : phone.busy
          ? t('ANSWERING YOUR PHONE')
          : t('ON YOUR PHONE TOO')

  const body =
    phone.state === 'failed'
      ? t('Lanes asked Claude Code to open this thread to your phone, and it said:')
      : phone.state === 'starting'
        ? t('Claude Code is putting this thread on claude.ai, so the Claude app on your phone can open it.')
        : t(
            'Open the Claude app on your phone: this thread is under Code, with your other sessions. What you write there and here goes into the same thread. Lanes has to stay open, and this Mac awake.'
          )

  const quiet: React.CSSProperties = {
    font: '400 11.5px var(--sans)',
    color: 'var(--ink2)',
    boxShadow: 'inset 0 0 0 1px var(--edge)',
    borderRadius: 7,
    padding: '6px 12px',
    textDecoration: 'none',
    cursor: 'pointer',
    flex: 'none'
  }

  return (
    <div style={{ flex: 'none', padding: `0 ${padX} 12px` }}>
      <div
        data-phone-note={phone.state}
        data-phone-busy={phone.busy ? '1' : '0'}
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
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div
            className={phone.state === 'starting' || phone.busy ? 'phone-note-live' : undefined}
            style={{
              width: 5,
              height: 5,
              borderRadius: 99,
              flex: 'none',
              background: phone.state === 'failed' ? 'transparent' : 'var(--ink3)',
              boxShadow: phone.state === 'failed' ? 'inset 0 0 0 1px var(--mute)' : undefined
            }}
          />
          <div
            style={{
              font: '600 8.5px var(--mono)',
              letterSpacing: '.18em',
              color: 'var(--mute)'
            }}
          >
            {label}
          </div>
        </div>
        <div style={{ font: '400 12px/1.6 var(--sans)', color: 'var(--ink2)' }}>{body}</div>
        {phone.state === 'failed' && phone.error ? (
          <div
            data-phone-error="1"
            style={{
              background: 'var(--code)',
              borderRadius: 7,
              padding: '8px 12px',
              font: '400 11px/1.6 var(--mono)',
              color: 'var(--ink3)',
              whiteSpace: 'pre-wrap',
              overflowWrap: 'anywhere'
            }}
          >
            {phone.error}
          </div>
        ) : null}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingTop: 2, flexWrap: 'wrap' }}>
          {phone.state === 'on' && phone.url ? (
            <>
              <a
                data-phone-act="open"
                href={phone.url}
                target="_blank"
                rel="noreferrer"
                title={phone.url}
                style={{
                  font: '500 11.5px var(--sans)',
                  color: 'var(--sheet)',
                  background: 'var(--ink)',
                  borderRadius: 7,
                  padding: '6px 12px',
                  textDecoration: 'none',
                  flex: 'none'
                }}
              >
                {t('Open on claude.ai')}
              </a>
              <div
                data-phone-act="copy"
                role="button"
                title={phone.url}
                onClick={() => {
                  const url = phone.url
                  if (!url) return
                  void navigator.clipboard.writeText(url).then(
                    () => setCopied(true),
                    () => setCopied(false)
                  )
                }}
                style={quiet}
              >
                {copied ? t('Copied') : t('Copy link')}
              </div>
            </>
          ) : null}
          {phone.state === 'failed' ? (
            <div
              data-phone-act="again"
              role="button"
              onClick={onAgain}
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
              {t('Try again')}
            </div>
          ) : null}
          <div
            data-phone-act="off"
            role="button"
            onClick={onOff}
            title={phone.state === 'failed' ? undefined : t('Take this thread off your phone. It stays here, as it was.')}
            style={quiet}
          >
            {phone.state === 'failed' ? t('Dismiss') : phone.state === 'starting' ? t('Cancel') : t('Turn off')}
          </div>
        </div>
      </div>
    </div>
  )
}
