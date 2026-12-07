import React, { useEffect, useMemo, useState } from 'react'
import { k, t } from '@shared/i18n'
import type { LinkStatus } from '@shared/link'
import { qrCode, qrPath } from '@shared/qr'
import type { PhoneLinkSettings } from '@shared/types'

/**
 * SETTINGS → IPHONE: LANES ON YOUR PHONE, TALKING TO THIS MAC.
 *
 * One switch lets the phone in. On, main starts the link (src/main/link.ts),
 * which listens on this Mac's Tailscale address and nowhere else; the page
 * shows where it listens, the QR code the phone scans to pair, and the same
 * pairing link to copy. Off, nothing listens. *Pair another iPhone* makes a
 * new key, and the phone that had the old one is cut off.
 *
 * Below it, what a thread is told when you talk from the phone: Lanes says
 * you are on the go, and adds your own rule when you write one here.
 */

const SAID: Record<string, string> = {
  off: k('Off. Nothing listens for a phone.'),
  starting: k('Starting…'),
  'no-tailscale': k('Tailscale is not running on this Mac, so there is nowhere private to listen. It looks again every ten seconds.'),
  'port-taken': k('Another program is using port {port}.'),
  failed: k('The link stopped: {detail}'),
  'no-key': k('This Mac cannot keep a key encrypted, so the link does not start.')
}

interface Props {
  link: PhoneLinkSettings
  onLink: (next: PhoneLinkSettings) => void
}

export function PhoneSettings({ link, onLink }: Props): React.JSX.Element {
  const [status, setStatus] = useState<LinkStatus | null>(null)
  const [copied, setCopied] = useState(false)
  const [rule, setRule] = useState(link.rule)
  const [into, setInto] = useState(link.notesInto)

  useEffect(() => {
    let live = true
    void window.lanes.linkStatus().then((s) => live && setStatus(s))
    const off = window.lanes.onLink((s) => setStatus(s))
    return () => {
      live = false
      off()
    }
  }, [])

  const code = useMemo(() => (status?.pairing ? qrCode(status.pairing) : null), [status?.pairing])
  const on = link.on

  const field: React.CSSProperties = {
    padding: '6px 9px',
    border: '1px solid var(--rule)',
    borderRadius: 6,
    font: '400 11.5px/1.5 var(--sans)',
    background: 'var(--sheet)',
    color: 'var(--ink)',
    boxSizing: 'border-box'
  }
  const button: React.CSSProperties = {
    font: '500 11px var(--sans)',
    color: 'var(--ink)',
    border: '1px solid var(--edge)',
    borderRadius: 6,
    padding: '5px 10px',
    cursor: 'pointer',
    flex: 'none'
  }
  const note: React.CSSProperties = { font: '400 10.5px/1.5 var(--sans)', color: 'var(--ink3)', maxWidth: 440 }
  const label: React.CSSProperties = { font: '500 12px var(--sans)', color: 'var(--ink)' }

  const where = status?.state === 'listening' && status.host
    ? t('Listening on {host}:{port} · Tailscale', { host: status.host, port: String(status.port) }) +
      (status.phones ? ' · ' + t(status.phones === 1 ? 'your iPhone is connected' : '{n} iPhones are connected', { n: String(status.phones) }) : '')
    : status
      ? t(SAID[status.state] ?? SAID.failed, { port: String(status.port), detail: status.detail || t('no reason given') })
      : ''

  return (
    <div data-phone-settings="1" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div
        data-phone-switch="1"
        data-on={on ? '1' : '0'}
        onClick={() => {
          const next = !on
          onLink({ ...link, on: next })
          void window.lanes.linkSwitch(next).then(setStatus)
        }}
        style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: 'pointer' }}
      >
        <div
          style={{
            width: 30,
            height: 17,
            borderRadius: 99,
            background: on ? 'var(--ink)' : 'var(--track)',
            flex: 'none',
            padding: 2,
            display: 'flex',
            justifyContent: on ? 'flex-end' : 'flex-start',
            marginTop: 1,
            boxSizing: 'border-box'
          }}
        >
          <div style={{ width: 13, height: 13, borderRadius: '50%', background: on ? 'var(--knobOn)' : 'var(--knobOff)', boxShadow: 'var(--shk)' }} />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <div style={label}>{t('Let your iPhone in')}</div>
          <div style={note}>
            {t(
              'Lanes on your iPhone is a remote for this Mac. It lists your threads, reads them, talks into them, says yes to a question and reads notes; every thread still runs here. The two talk over Tailscale, and only to each other.'
            )}
          </div>
        </div>
      </div>

      <div data-phone-status={status?.state ?? ''} style={{ font: '400 10.5px/1.5 var(--mono)', color: 'var(--ink3)', overflowWrap: 'anywhere' }}>
        {where}
      </div>

      {code && status?.pairing ? (
        <div style={{ display: 'flex', gap: 18, alignItems: 'flex-start' }}>
          <svg
            data-phone-qr="1"
            role="img"
            aria-label={t('The code your iPhone scans to pair')}
            viewBox={`-4 -4 ${code.size + 8} ${code.size + 8}`}
            width={168}
            height={168}
            shapeRendering="crispEdges"
            style={{ background: '#ffffff', borderRadius: 10, flex: 'none' }}
          >
            <path d={qrPath(code)} fill="#191816" />
          </svg>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 2 }}>
            <div style={{ ...note, color: 'var(--ink)' }}>{t('1. Open Lanes on your iPhone.')}</div>
            <div style={{ ...note, color: 'var(--ink)' }}>{t('2. Scan this code, or copy the pairing link here and paste it there.')}</div>
            <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
              <div
                className="hoverable"
                data-phone-copy="1"
                style={button}
                onClick={() => {
                  void navigator.clipboard.writeText(status.pairing ?? '').then(() => {
                    setCopied(true)
                    setTimeout(() => setCopied(false), 1600)
                  })
                }}
              >
                {copied ? t('Copied') : t('Copy pairing link')}
              </div>
              <div className="hoverable" data-phone-pair-again="1" style={button} onClick={() => void window.lanes.linkPairAgain().then(setStatus)}>
                {t('Pair another iPhone')}
              </div>
            </div>
            <div style={note}>{t('Anyone with this code and a way onto your tailnet can reach your threads. Pairing another iPhone cuts the last one off.')}</div>
          </div>
        </div>
      ) : null}

      <div style={{ height: 1, background: 'var(--div)' }} />
      <div style={label}>{t('Your on-the-go rule')}</div>
      <div style={note}>
        {t(
          'When you talk from the phone, Lanes tells the thread you are on the go and that its replies are read aloud. Write how you want it to talk to you then — or leave this empty when your CLAUDE.md already has a rule for it.'
        )}
      </div>
      <textarea
        data-phone-rule="1"
        value={rule}
        rows={4}
        spellCheck={false}
        placeholder={t('Short answers, one thing at a time. Ask before anything long.')}
        onChange={(e) => setRule(e.target.value.slice(0, 4000))}
        onBlur={() => {
          if (rule !== link.rule) onLink({ ...link, rule })
        }}
        style={{ ...field, width: 440, resize: 'vertical' }}
      />

      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={label}>{t('Voice notes go into')}</div>
        <input
          data-phone-into="1"
          value={into}
          placeholder="inbox"
          spellCheck={false}
          onChange={(e) => setInto(e.target.value)}
          onBlur={() => {
            const v = into.trim().replace(/^\/+|\/+$/g, '')
            if (v !== link.notesInto) onLink({ ...link, notesInto: v })
          }}
          style={{ ...field, width: 180, fontFamily: 'var(--mono)' }}
        />
      </div>

      {on ? (
        <div>
          <div
            className="hoverable"
            data-phone-forget="1"
            style={{ ...button, display: 'inline-block' }}
            onClick={() => {
              onLink({ ...link, on: false })
              void window.lanes.linkForget().then(setStatus)
            }}
          >
            {t('Forget the iPhone and switch off')}
          </div>
        </div>
      ) : null}
    </div>
  )
}
