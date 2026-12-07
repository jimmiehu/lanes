import { useEffect, useRef, useState } from 'react'
import { said, type UpdateLanded, type UpdateNote, type UpdateState } from '@shared/update'
import { k, t, tn } from '@shared/i18n'

/**
 * AN UPDATE, IN THE STATUS BAR — ready, and just put in.
 *
 * A build of the branch `build/follow.sh` follows is ready (main/update.ts).
 * Said at the right of the status bar, which every layout keeps — the rail's
 * foot, where it was, is gone whenever the rail is — with a dot and what will
 * happen: it goes in when you quit. No dialog, nothing in the way of what you
 * opened the app to do. Pressed, it opens a card over the bar with the commits
 * it brings, newest first, each subject opening to its body. Restart now goes
 * into it: at once, or, with a reply running, once the reply has landed, since
 * quitting would stop it — or, with a Guarded question open, once it is
 * answered, since the relaunch would lose it; it says which. Left alone, it
 * goes in when you quit, if it is known to be newer than this Lanes: one that
 * cannot be placed among the branch's commits may be older, and goes in only
 * by Restart now.
 *
 * The launch after an update went in says so, quietly: "Updated", with what
 * it brought behind the same card, for a few minutes or until the card is
 * closed. One that did not go in says that, and why, in the card of the
 * update still ready — the reason swap.sh gave, in its own words where they
 * are not among the few said here.
 */

/** How long "Updated" stays in the bar after the launch, unless its card is open. */
const LANDED_FOR = 3 * 60_000

/** swap.sh's reasons, in the app's words where it has them (shared/update.ts reads them off its log). */
const WHY: [RegExp, string][] = [
  [/^Lanes was opened again before it could be replaced$/, k('Lanes was opened again before it could be replaced')],
  [/^Lanes is still running from /, k('Lanes was still running from where it is installed')],
  [/^Lanes did not quit$/, k('Lanes did not quit')]
]
const whyOf = (why: string): string => {
  const known = WHY.find(([re]) => re.test(why))
  return known ? t(known[1]) : why
}

function Notes({ notes }: { notes: UpdateNote[] }): React.JSX.Element {
  const [body, setBody] = useState<string | null>(null)
  return (
    <div style={{ maxHeight: '38vh', overflowY: 'auto', margin: '0 -4px 10px' }}>
      {notes.map((note) => (
        <div key={note.commit} data-update-note={note.commit.slice(0, 7)}>
          <div
            onClick={() => note.body && setBody(body === note.commit ? null : note.commit)}
            title={note.commit.slice(0, 7)}
            style={{
              padding: '3px 4px',
              borderRadius: 4,
              font: '400 11px/1.45 var(--sans)',
              color: 'var(--ink)',
              cursor: note.body ? 'pointer' : 'default'
            }}
          >
            {said(note.subject)}
          </div>
          {body === note.commit ? (
            <div
              data-update-body="1"
              style={{ padding: '0 4px 6px', font: '400 10.5px/1.5 var(--sans)', color: 'var(--mute)', whiteSpace: 'pre-wrap' }}
            >
              {note.body}
            </div>
          ) : null}
        </div>
      ))}
    </div>
  )
}

const label: React.CSSProperties = {
  font: '500 9.5px var(--mono)',
  letterSpacing: '0.1em',
  textTransform: 'uppercase',
  color: 'var(--mute)',
  marginBottom: 8
}
const quiet: React.CSSProperties = { font: '400 10.5px/1.5 var(--sans)', color: 'var(--ink3)', marginBottom: 8 }

export default function UpdateStatus({
  update,
  landed,
  onRestart,
  onCancel
}: {
  update: UpdateState | null
  landed: UpdateLanded | null
  onRestart: () => void
  onCancel: () => void
}): React.JSX.Element | null {
  const [open, setOpen] = useState(false)
  // "Updated" is said for a while, then let go: closing its card lets it go at once.
  const [settled, setSettled] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const done = landed?.ok ? landed : null
  const missed = landed && !landed.ok ? landed : null

  useEffect(() => {
    if (!done || update) return
    const timer = window.setTimeout(() => setSettled(true), LANDED_FOR)
    return () => window.clearTimeout(timer)
  }, [done, update])

  // A click anywhere else, or Esc, closes the card.
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent): void => {
      if (box.current && !box.current.contains(e.target as Node)) close()
    }
    const esc = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') close()
    }
    document.addEventListener('mousedown', away, true)
    document.addEventListener('keydown', esc, true)
    return () => {
      document.removeEventListener('mousedown', away, true)
      document.removeEventListener('keydown', esc, true)
    }
  })

  const close = (): void => {
    setOpen(false)
    if (done && !update) setSettled(true)
  }

  const showing: 'ready' | 'updated' | 'missed' | null = update
    ? 'ready'
    : done && !settled
      ? 'updated'
      : missed && !settled
        ? 'missed'
        : null
  if (!showing) return null

  const n = update?.notes.length ?? 0
  const what = update ? (update.since ? tn(n, '{n} change', '{n} changes') : update.short) : ''
  const going = update?.restart === 'waiting' || update?.restart === 'now'
  const after =
    showing === 'ready'
      ? going
        ? t('Restarting…')
        : missed
          ? t('did not go in last time')
          : update!.since
            ? t('goes in when you quit')
            : t('restart to put it in')
      : ''

  const chip =
    showing === 'ready' ? (
      <>
        <span style={{ width: 6, height: 6, borderRadius: 99, background: 'var(--ink)', flex: 'none' }} />
        <span>
          <span style={{ color: 'var(--ink2)', fontWeight: 500 }}>{t('Update ready')}</span> · {after}
        </span>
      </>
    ) : showing === 'updated' ? (
      <>
        <svg width="9" height="9" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" style={{ flex: 'none' }}>
          <path d="M2.5 6.4l2.3 2.3 4.7-5.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span>
          {done!.notes.length
            ? `${t('Updated')} · ${tn(done!.notes.length, '{n} change', '{n} changes')}`
            : t('Updated to {short}', { short: done!.short })}
        </span>
      </>
    ) : (
      <span>{t('The update did not go in')}</span>
    )

  return (
    <div
      ref={box}
      data-update={update?.short ?? landed?.short}
      data-update-landed={showing === 'updated' ? 'ok' : missed ? 'missed' : undefined}
      style={{ flex: 'none', marginRight: 14 }}
    >
      <div
        data-update-line="1"
        role="button"
        tabIndex={0}
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            if (open) close()
            else setOpen(true)
          }
        }}
        title={
          open
            ? t('Hide what it brings')
            : update
              ? t('Lanes {short}, built from {branch}: what it brings', { short: update.short, branch: update.branch || t('its branch') })
              : t('What the update brought')
        }
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          height: 22,
          padding: '0 8px',
          margin: '0 -8px',
          borderRadius: 6,
          cursor: 'pointer',
          whiteSpace: 'nowrap',
          background: open ? 'var(--hov)' : undefined
        }}
      >
        {chip}
      </div>

      {open ? (
        <div
          data-update-notes="1"
          style={{
            position: 'absolute',
            right: 6,
            bottom: 36,
            zIndex: 60,
            width: 340,
            maxWidth: 'calc(100vw - 40px)',
            padding: '13px 14px 12px',
            borderRadius: 10,
            background: 'var(--raise)',
            border: '1px solid var(--edge)',
            boxShadow: '0 10px 30px rgba(0,0,0,.14)',
            whiteSpace: 'normal',
            color: 'var(--ink)'
          }}
        >
          {update ? (
            <div style={label}>
              {t('Update ready')} · <span style={{ textTransform: 'none' }}>{update.short}</span> · {what}
            </div>
          ) : (
            <div style={label}>
              {done ? t('Updated') : t('The update did not go in')} ·{' '}
              <span style={{ textTransform: 'none' }}>{landed!.short}</span>
            </div>
          )}

          {missed ? (
            <div data-update-why="1" style={quiet}>
              {missed.why
                ? t('Last time you quit, it did not go in: {why}.', { why: whyOf(missed.why) })
                : t('Last time you quit, it did not go in.')}{' '}
              {update ? t('It goes in the next time you quit.') : null}
            </div>
          ) : null}

          {update && !update.since ? (
            <div style={quiet}>
              {t(
                'Built from {branch} at {short}. This Lanes is not among its latest commits, so what changed cannot be told apart — these are its newest.',
                { branch: update.branch || t('its branch'), short: update.short }
              )}
            </div>
          ) : null}

          {update ? <Notes notes={update.notes} /> : <Notes notes={landed!.notes} />}

          {!update ? null : update.restart === 'waiting' ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ flex: 1, font: '400 10.5px/1.4 var(--sans)', color: 'var(--ink3)' }}>
                {update.waitingFor === 'question'
                  ? t('Restarting once the question waiting for a yes is answered…')
                  : t('Restarting once the reply running has landed…')}
              </div>
              <button type="button" data-update-cancel="1" onClick={onCancel} className="update-quiet">
                {t('Not now')}
              </button>
            </div>
          ) : update.restart === 'now' ? (
            <div style={{ font: '400 10.5px var(--sans)', color: 'var(--ink3)' }}>{t('Restarting…')}</div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <button type="button" data-update-restart="1" onClick={onRestart} className="update-go">
                {t('Restart now')}
              </button>
              <div style={{ font: '400 10.5px/1.4 var(--sans)', color: 'var(--mute)' }}>
                {update.since ? t('or it goes in when you quit') : t('it may be older than this one, so not on quit')}
              </div>
            </div>
          )}
        </div>
      ) : null}
    </div>
  )
}
