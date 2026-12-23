import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { quickKeyAction, shortTitle, type QuickTarget, type QuickWhere } from '@shared/quick'
import { setLang, t } from '@shared/i18n'
import { applySkin, applyTheme, onSystemThemeChange } from '../lib/theme'
import '../styles/quick.css'

/**
 * THE QUICK PROMPT'S PANEL (`?quick=1`, main/quickPrompt.ts, shared/quick.ts).
 *
 * One field and one quiet line under it. The line holds the two places the
 * words can go: a new thread, chosen each time the panel comes up, and the
 * thread open in Lanes, by name, a shade fainter. Each wears its key — ↵ for
 * the one chosen, ⌘↵ for the other — so the line is its own legend. ⇥
 * moves the choice; a click on either sends there.
 *
 * Nothing else: no title, no buttons to close it (esc, or a click anywhere
 * else), no settings. Its words stay while it is away, and come back with
 * the caret at their end.
 */

/** The page's height, as main is told it: the card, and nothing around it. */
const report = (el: HTMLElement | null): void => {
  if (el) void window.lanes.quickSize(Math.ceil(el.getBoundingClientRect().height))
}

export default function QuickPrompt(): React.JSX.Element {
  const [text, setText] = useState('')
  const [target, setTarget] = useState<QuickTarget | null>(null)
  const [chosen, setChosen] = useState<QuickWhere>('new')
  const [, setLook] = useState(0)
  const card = useRef<HTMLDivElement | null>(null)
  const field = useRef<HTMLTextAreaElement | null>(null)

  useEffect(() => {
    document.documentElement.classList.add('quick')
    document.title = 'Lanes'
  }, [])

  // The app's look and language, read again each time it comes up: Settings may have changed since.
  const readLook = useCallback(async () => {
    const look = await window.lanes.pluginWindowLook()
    if (!look) return
    setLang(look.lang)
    document.documentElement.lang = look.lang
    applyTheme(look.theme)
    applySkin(look.skin)
    setLook((n) => n + 1)
  }, [])
  useEffect(() => {
    void readLook()
    return onSystemThemeChange(() => void readLook())
  }, [readLook])

  /** The field as tall as its words, then the card's height to main. */
  const fit = useCallback(() => {
    const el = field.current
    if (!el) return
    el.style.height = '0px'
    el.style.height = `${Math.min(el.scrollHeight, 300)}px`
    el.style.overflowY = el.scrollHeight > 300 ? 'auto' : 'hidden'
    report(card.current)
  }, [])
  useLayoutEffect(fit, [text, target, fit])

  // Coming up: which thread is open, a new thread chosen, the caret at the end of the words.
  useEffect(
    () =>
      window.lanes.onQuickShow((show) => {
        setTarget(show.target)
        setChosen('new')
        void readLook()
        // In, from nothing: the card was hidden as the panel went away, so its first frame is not last time's.
        const c = card.current
        if (c) {
          c.classList.remove('away', 'in')
          void c.offsetWidth
          c.classList.add('in')
        }
        const el = field.current
        if (el) {
          el.focus({ preventScroll: true })
          const end = el.value.length
          el.setSelectionRange(end, end)
        }
      }),
    [readLook]
  )
  useEffect(
    () =>
      window.lanes.onQuickHide(() => {
        field.current?.blur()
        card.current?.classList.remove('in')
        card.current?.classList.add('away')
      }),
    []
  )

  const send = (where: QuickWhere): void => {
    if (!text.trim()) {
      field.current?.focus()
      return
    }
    const words = text
    void window.lanes.quickSend(words, where === 'open' && target ? 'open' : 'new').then((ok) => {
      // Sent: the field empty for the next time. Not sent, the words stay where they were.
      if (ok) setText((now) => (now === words ? '' : now))
    })
  }

  const onKey = (e: React.KeyboardEvent<HTMLTextAreaElement>): void => {
    if (e.key === 'Escape') {
      e.preventDefault()
      void window.lanes.quickHide()
      return
    }
    if (e.key === 'Tab' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault()
      if (target) setChosen((c) => (c === 'new' ? 'open' : 'new'))
      return
    }
    const go = quickKeyAction(e.nativeEvent, chosen, Boolean(target))
    if (go) {
      e.preventDefault()
      send(go)
    }
  }

  const keyFor = (where: QuickWhere): string => (where === chosen ? '↵' : '⌘↵')
  const title = target ? shortTitle(target.title || t('Untitled thread')) : ''

  return (
    <div className="qp away" ref={card} data-quick-card="1" onAnimationEnd={() => report(card.current)}>
      <textarea
        ref={field}
        className="qp-field"
        data-quick-text="1"
        rows={1}
        value={text}
        spellCheck
        placeholder={t('Write to Claude…')}
        aria-label={t('Write to Claude…')}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKey}
        autoFocus
      />
      <div className="qp-foot">
        <svg className="qp-mark" width="10" height="10" viewBox="0 0 11 11" aria-hidden="true">
          <rect x="0" y="4" width="2.4" height="7" rx=".6" />
          <rect x="4.3" y="0" width="2.4" height="11" rx=".6" />
          <rect x="8.6" y="2.5" width="2.4" height="8.5" rx=".6" />
        </svg>
        <button
          type="button"
          className={`qp-choice${chosen === 'new' ? ' on' : ''}`}
          data-quick-choice="new"
          aria-pressed={chosen === 'new'}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => send('new')}
          title={t('Start a new thread with these words')}
        >
          <span className="qp-word">{t('New thread')}</span>
          <kbd>{keyFor('new')}</kbd>
        </button>
        {target ? (
          <button
            type="button"
            className={`qp-choice qp-open${chosen === 'open' ? ' on' : ''}`}
            data-quick-choice="open"
            aria-pressed={chosen === 'open'}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => send('open')}
            title={t('Send to the thread open in Lanes: {title}', { title })}
          >
            <svg className="qp-glyph" width="11" height="11" viewBox="0 0 12 12" aria-hidden="true">
              <path d="M2 3.2h8M2 6h8M2 8.8h5" />
            </svg>
            <span className="qp-word">{t('Add to “{title}”', { title })}</span>
            <kbd>{keyFor('open')}</kbd>
          </button>
        ) : null}
        <span className="qp-gap" />
        {target ? (
          <span className="qp-tab" aria-hidden="true">
            <kbd>⇥</kbd>
            {t('switch')}
          </span>
        ) : null}
      </div>
    </div>
  )
}
