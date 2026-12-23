import { useEffect, useState } from 'react'
import { askTitle, quietLabel, ruleFor, type Quiet } from '@shared/asks'
import { t } from '@shared/i18n'
import type { PermissionRequest } from '@shared/types'
import '../styles/ask.css'

/**
 * A GUARDED QUESTION, IN PLAIN WORDS (shared/asks.ts says why it exists).
 *
 * Headless Claude Code refuses the call and ends the turn; this is that
 * refusal turned back into the question it was. It says what Claude wants in
 * Claude's own words where it gave some (a shell call's description), what
 * kind of thing it is and what it touches, and keeps the command itself one
 * click away. Three answers: Allow (this turn), Always allow (a rule in the
 * vault's `.claude/settings.json`, offered only where one rule fits) and No.
 */

const P = {
  program: 'M4 5h16v14H4z M8 10l2.5 2L8 14 M12.5 14H16',
  web: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z M3.5 9h17 M3.5 15h17 M12 3c2.6 2.6 2.6 15.4 0 18 M12 3c-2.6 2.6-2.6 15.4 0 18',
  edit: 'M4 20h4L19 9l-4-4L4 16z',
  file: 'M6 3h8.5L19 7.5V21H6z M14 3v5h5',
  eye: 'M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12z M12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5z',
  down: 'M6 9l6 6 6-6',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  x: 'M6 6l12 12 M18 6L6 18'
}

function Svg({ d, w = 2 }: { d: string; w?: number }): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  )
}

/** What kind of thing a tool is, for the tag in the corner. */
function kindOf(tool: string): { icon: string; label: string } {
  if (tool === 'Bash') return { icon: P.program, label: t('Program') }
  if (tool === 'WebFetch' || tool === 'WebSearch') return { icon: P.web, label: t('Web') }
  if (tool === 'Edit' || tool === 'Write' || tool === 'MultiEdit' || tool === 'NotebookEdit') return { icon: P.edit, label: t('Edit') }
  return { icon: P.file, label: tool }
}

/** One factual line on what the call touches. */
function scopeOf(ask: PermissionRequest): string {
  const s = ask.summary
  switch (ask.tool) {
    case 'Bash':
      return t('A program on your Mac, run inside this vault.')
    case 'WebFetch': {
      let host = s
      try {
        host = new URL(s).hostname
      } catch {
        // shown as it came
      }
      return t('Reads one page from {host}.', { host })
    }
    case 'WebSearch':
      return t('Searches the web for “{q}”.', { q: s })
    case 'Edit':
    case 'MultiEdit':
    case 'Write':
    case 'NotebookEdit':
      return t('Changes {file}.', { file: s })
    case 'Read':
      return t('Reads {file}.', { file: s })
    default:
      return s
  }
}

export function AskCard({
  ask,
  padX,
  onAnswer
}: {
  ask: PermissionRequest
  padX: string
  onAnswer: (approved: boolean, always?: boolean) => void
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  // A new question starts closed.
  useEffect(() => setOpen(false), [ask.id])
  const kind = kindOf(ask.tool)
  const title = ask.desc || askTitle(ask.tool)
  return (
    <div style={{ flex: 'none', padding: `0 ${padX} 12px` }}>
      <div className="ask-card" data-ask="1" data-ask-tool={ask.tool} role="group" aria-label={t('Claude asks')}>
        <div className="ask-top">
          <span className="ask-eb">{t('Claude asks')}</span>
          <span className="ask-kind">
            <Svg d={kind.icon} w={1.8} />
            {kind.label}
          </span>
        </div>
        <div className="ask-title" data-ask-title="1">
          {title}
        </div>
        <div className="ask-scope">
          <Svg d={P.eye} w={1.8} />
          <span title={ask.summary}>{scopeOf(ask)}</span>
        </div>
        <div className="ask-btns">
          <button className="ask-btn yes" data-ask-answer="allow" onClick={() => onAnswer(true)} autoFocus>
            {t('Allow')}
          </button>
          {ask.rule && ask.ruleLabel ? (
            <button className="ask-btn always" data-ask-answer="always" title={ask.rule} onClick={() => onAnswer(true, true)}>
              {t('Always allow {what}', { what: ask.ruleLabel })}
            </button>
          ) : null}
          <button className="ask-btn no" data-ask-answer="no" onClick={() => onAnswer(false)}>
            {t('No')}
          </button>
          <button className="ask-more" data-ask-more="1" data-open={open ? '1' : '0'} onClick={() => setOpen(!open)}>
            {ask.tool === 'Bash' ? (open ? t('Hide command') : t('Show command')) : open ? t('Hide details') : t('Show details')}
            <Svg d={P.down} />
          </button>
        </div>
        {open ? (
          <div className="ask-cmd" data-ask-cmd="1">
            {ask.summary}
          </div>
        ) : null}
        <div className="ask-foot">
          {ask.rule
            ? t('Allow covers the rest of this turn. Always allow adds a rule to this vault’s Claude settings, so later threads don’t ask.')
            : ask.shell
              ? t('Allow covers commands for the rest of this turn, not just this one.')
              : t('Allow covers edits for the rest of this turn, not just this one.')}
        </div>
      </div>
    </div>
  )
}

/** The answer, as it sits in the stream: one muted line, the command behind a click. */
export function QuietLine({ q }: { q: Quiet }): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const rule = q.kind === 'always' ? ruleFor(q.tool, q.cmd) : null
  const label = rule ? `${quietLabel(q)}: ${rule.label}` : quietLabel(q)
  return (
    <div className="quiet-line" data-quiet={q.kind}>
      {q.kind === 'denied' ? <Svg d={P.x} /> : <span className="ok" style={{ display: 'inline-flex' }}><Svg d={P.check} /></span>}
      <span>{label}</span>
      {q.cmd ? (
        <button data-quiet-more="1" onClick={() => setOpen(!open)}>
          {open ? t('Hide') : q.tool === 'Bash' ? t('Show command') : t('Show details')}
        </button>
      ) : null}
      {open && q.cmd ? <code>{q.cmd}</code> : null}
    </div>
  )
}
