import { useEffect, useRef, useState } from 'react'
import { t } from '@shared/i18n'
import type { Note } from '@shared/types'
import Doc from './Doc'
import type { Follow } from './Runs'

/**
 * A NOTE, SHOWN BEFORE IT IS OPENED — what a page's link to a note does.
 *
 * A page is often where you work from: a dashboard, a board. A link on it to a
 * note used to replace the page with the note, and getting back meant finding
 * the page's tab again. Now the note comes up in a card over the window, read
 * as it is on disk this moment and drawn as READ draws it, and the page stays
 * where it was under it. *Open* (↵) takes the note to a tab, as the link used
 * to; esc, ✕ or a click beside the card puts it away. A link inside the note
 * is followed as it would be from the note, and the card goes. A ⌘-click on
 * the page's link never comes here: it asks for a tab, and gets one (main's
 * `setWindowOpenHandler`).
 */
export default function NotePeek({
  path,
  scale = 1,
  onOpen,
  onClose,
  onWiki
}: {
  path: string
  scale?: number
  onOpen: (path: string) => void
  onClose: () => void
  onWiki: Follow
}): React.JSX.Element {
  // undefined while it is read, null when there is no such note.
  const [note, setNote] = useState<Note | null | undefined>(undefined)
  const card = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let live = true
    setNote(undefined)
    void window.lanes.note(path).then(
      (n) => live && setNote(n),
      () => live && setNote(null)
    )
    return () => {
      live = false
    }
  }, [path])

  // The keys are the card's, not the page's: the page under it had the focus
  // a moment ago, and esc there would be the page's own.
  useEffect(() => card.current?.focus(), [path])

  const slash = path.lastIndexOf('/')
  const folder = slash > 0 ? path.slice(0, slash) : ''
  const name = path.slice(slash + 1).replace(/\.md$/i, '')
  const title = note?.title || name

  const button = {
    appearance: 'none',
    border: 0,
    borderRadius: 7,
    padding: '6px 11px',
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'baseline',
    gap: 7,
    font: '500 11.5px var(--sans)'
  } as const
  const hint = { font: '400 9.5px var(--mono)', letterSpacing: '.04em', opacity: 0.6 } as const

  return (
    <div
      data-note-peek-veil="1"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 55,
        background: 'var(--veil)',
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        padding: '64px 34px 34px'
      }}
    >
      <div
        ref={card}
        tabIndex={-1}
        data-note-peek={path}
        data-note-peek-state={note === undefined ? 'loading' : note === null ? 'gone' : 'shown'}
        role="dialog"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            onClose()
          } else if (e.key === 'Enter' && note && !(e.target instanceof HTMLInputElement)) {
            e.preventDefault()
            e.stopPropagation()
            onOpen(path)
          }
        }}
        style={{
          width: 720,
          maxWidth: '100%',
          maxHeight: '100%',
          background: 'var(--sheet)',
          borderRadius: 10,
          overflow: 'hidden',
          boxShadow: 'var(--sh2)',
          display: 'flex',
          flexDirection: 'column',
          outline: 'none',
          animation: 'riseIn .14s ease-out'
        }}
      >
        <div
          style={{
            flex: 'none',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: '13px 14px 11px 22px',
            borderBottom: '1px solid var(--div)'
          }}
        >
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
            <div
              style={{
                font: '600 8.5px var(--mono)',
                letterSpacing: '.16em',
                textTransform: 'uppercase',
                color: 'var(--faint)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis'
              }}
            >
              {folder || t('the vault root')}
            </div>
            <div
              data-note-peek-title="1"
              style={{
                font: '600 15px var(--sans)',
                color: 'var(--ink)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis'
              }}
            >
              {title}
            </div>
          </div>
          <button
            data-note-peek-open="1"
            disabled={!note}
            onClick={() => note && onOpen(path)}
            style={{
              ...button,
              background: 'var(--ink)',
              color: 'var(--onInk)',
              fontWeight: 600,
              opacity: note ? 1 : 0.4,
              cursor: note ? 'pointer' : 'default'
            }}
          >
            {t('Open')} <span style={hint}>↵</span>
          </button>
          <button
            data-note-peek-close="1"
            aria-label={t('Close')}
            title={t('Close')}
            onClick={onClose}
            style={{ ...button, background: 'transparent', color: 'var(--ink2)', padding: '6px 8px' }}
          >
            ✕
          </button>
        </div>
        <div
          data-note-peek-body="1"
          style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '14px 22px 22px' }}
        >
          {note === undefined ? null : note === null ? (
            <div style={{ font: '400 12px var(--sans)', color: 'var(--mute)' }}>{t('not in the vault')}</div>
          ) : (
            <Doc
              body={note.body}
              path={note.path}
              scale={scale}
              dropTitle
              breaks
              onWiki={(target, newTab, how) => {
                onClose()
                return onWiki(target, newTab, how)
              }}
            />
          )}
        </div>
      </div>
    </div>
  )
}
