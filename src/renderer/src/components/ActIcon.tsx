import React from 'react'
import { usePaper } from '../lib/skin'
import { PIcon, type PName } from './PaperIcon'

/**
 * THE SMALL SIGNS ON A ROW OF ACTIONS.
 *
 * A message's row (copy, read aloud, fork — or edit and resend on yours) and a
 * note's bar (read aloud, pdf, copy) are signs, not words: asked for as
 * "subtle and clear". Each is drawn on the same 14-unit grid with the same
 * hairline stroke, grey at rest like the text beside it and ink on hover, and
 * each keeps its word as its name — the tooltip says what it does, and a
 * screen reader says the word.
 */

export const ICON = {
  /** Two sheets, the front one whole. */
  copy: 'M4.6 4.4V3a.9.9 0 0 1 .9-.9h5.6a.9.9 0 0 1 .9.9v5.6a.9.9 0 0 1-.9.9H9.6 M2.9 4.4h5.8a.9.9 0 0 1 .9.9v5.8a.9.9 0 0 1-.9.9H2.9a.9.9 0 0 1-.9-.9V5.3a.9.9 0 0 1 .9-.9Z',
  /** A tick: done. */
  done: 'M2.9 7.4l2.6 2.6 5.6-5.8',
  /** A line that branches off another and goes its own way. */
  fork: 'M2.8 3.2a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0 -2.6 0 M2.8 10.8a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0 -2.6 0 M8.8 4.4a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0 -2.6 0 M4.1 4.5v5 M4.1 9c0-2.6 1.7-3.9 4.6-4.4',
  /** A pencil. */
  edit: 'M9.2 2.6l2.2 2.2-6.3 6.3-2.8.6.6-2.8Z M8 3.8l2.2 2.2',
  /** Round again. */
  resend: 'M11.3 7.6A4.4 4.4 0 1 1 10 3.6 M10.6 1.6v2.5H8.1',
  /** A page, with an arrow going into it: made into a file. */
  pdf: 'M8.2 1.9H3.9a.9.9 0 0 0-.9.9v8.4a.9.9 0 0 0 .9.9h6.2a.9.9 0 0 0 .9-.9V4.7Z M8.2 1.9v2.8H11 M7 6.1v4 M5.4 8.6 7 10.2l1.6-1.6',
  /** A ring with a mark in it: it did not happen. */
  failed: 'M2 7a5 5 0 1 0 10 0a5 5 0 1 0 -10 0 M7 4.3v3.3 M7 9.6v.1'
} as const

/** Each sign's Paper twin: the same word, drawn on Paper's 24-unit grid. */
const PAPER_OF: Record<string, PName> = {
  [ICON.copy]: 'copy',
  [ICON.done]: 'check',
  [ICON.fork]: 'fork',
  [ICON.edit]: 'pencil',
  [ICON.resend]: 'resend',
  [ICON.pdf]: 'update',
  [ICON.failed]: 'x'
}

export function Icon({ d, size = 12 }: { d: string; size?: number }): React.JSX.Element {
  const paper = usePaper()
  const twin = paper ? PAPER_OF[d] : undefined
  if (twin) return <PIcon name={twin} size={size + 3} />
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 14 14"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ display: 'block' }}
    >
      <path d={d} />
    </svg>
  )
}

/** The box every sign sits in: the same size as the play button beside it. */
export const ACT_BOX: React.CSSProperties = {
  width: 20,
  height: 18,
  flex: 'none',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  borderRadius: 4,
  cursor: 'pointer',
  color: 'var(--mute)'
}
