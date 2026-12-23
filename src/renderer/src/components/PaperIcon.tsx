import React from 'react'

/**
 * The Paper skin's icons (Settings → Interface → Look).
 *
 * One set on one grid: 24 units, a 1.6 stroke, round ends — the first-run
 * setup's own. Line icons for actions; TWO-TONE icons for the things you open
 * (folders, notes, pages, threads, plugins, files): a soft fill, a fine
 * outline, and one faint detail line, after the setup's folder. Small in rows,
 * tabs and chips; large in empty panes.
 *
 * Classic never draws these. Where a component has a Paper branch it asks for
 * one by name; ActIcon's signs map to theirs through `PAPER_OF`.
 */

export const P = {
  search: 'M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14z M16 16l4.5 4.5',
  plus: 'M12 5v14 M5 12h14',
  chev: 'M6 9l6 6l6-6',
  chevR: 'M9 6l6 6l-6 6',
  x: 'M7 7l10 10 M17 7L7 17',
  dots: 'M5.5 12h.01 M12 12h.01 M18.5 12h.01',
  star: 'M12 3.8l2.5 5.1l5.6.8l-4.05 3.95l.95 5.6L12 16.6l-5 2.65l.95-5.6L3.9 9.7l5.6-.8z',
  phone: 'M8 3h8a1.5 1.5 0 0 1 1.5 1.5v15A1.5 1.5 0 0 1 16 21H8a1.5 1.5 0 0 1-1.5-1.5v-15A1.5 1.5 0 0 1 8 3z M11 18h2',
  sun: 'M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8z M12 2.5v2 M12 19.5v2 M2.5 12h2 M19.5 12h2 M5.3 5.3l1.4 1.4 M17.3 17.3l1.4 1.4 M5.3 18.7l1.4-1.4 M17.3 6.7l1.4-1.4',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z',
  sliders: 'M4 7h9 M17 7h3 M4 17h3 M11 17h9 M15 5v4 M9 15v4',
  rail: 'M5 4.5h14A1.5 1.5 0 0 1 20.5 6v12a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18V6A1.5 1.5 0 0 1 5 4.5z M9.5 4.5v15',
  split: 'M5 4.5h14A1.5 1.5 0 0 1 20.5 6v12a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18V6A1.5 1.5 0 0 1 5 4.5z M12 4.5v15',
  graph: 'M7.5 6.5a2.25 2.25 0 1 1-4.5 0a2.25 2.25 0 0 1 4.5 0z M21 9a2.25 2.25 0 1 1-4.5 0a2.25 2.25 0 0 1 4.5 0z M12.5 18.5a2.25 2.25 0 1 1-4.5 0a2.25 2.25 0 0 1 4.5 0z M6.4 8.6l3 7.8 M7.5 7l9 1.6 M17.3 10.8l-5.6 5.9',
  pages: 'M7 3.5h10a1 1 0 0 1 1 1V21l-6-4l-6 4V4.5a1 1 0 0 1 1-1z',
  thread: 'M5 4.5h14A1.5 1.5 0 0 1 20.5 6v9a1.5 1.5 0 0 1-1.5 1.5h-8l-4.5 3.5v-3.5H5A1.5 1.5 0 0 1 3.5 15V6A1.5 1.5 0 0 1 5 4.5z',
  note: 'M6.5 3h7.5l4.5 4.5V19.5A1.5 1.5 0 0 1 17 21H6.5A1.5 1.5 0 0 1 5 19.5v-15A1.5 1.5 0 0 1 6.5 3z M13.5 3v5h5',
  page: 'M5 4.5h14A1.5 1.5 0 0 1 20.5 6v12a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18V6A1.5 1.5 0 0 1 5 4.5z M3.5 9h17',
  plugin: 'M6 4.5h3.5A1.5 1.5 0 0 1 11 6v3.5A1.5 1.5 0 0 1 9.5 11H6A1.5 1.5 0 0 1 4.5 9.5V6A1.5 1.5 0 0 1 6 4.5z M14.5 4.5H18A1.5 1.5 0 0 1 19.5 6v3.5A1.5 1.5 0 0 1 18 11h-3.5A1.5 1.5 0 0 1 13 9.5V6a1.5 1.5 0 0 1 1.5-1.5z M6 13h3.5a1.5 1.5 0 0 1 1.5 1.5V18a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 18v-3.5A1.5 1.5 0 0 1 6 13z M16.25 13v6.5 M13 16.25h6.5',
  folder: 'M3 7.5A1.5 1.5 0 0 1 4.5 6H9l2 2h8.5A1.5 1.5 0 0 1 21 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z',
  inbox: 'M4 13l2.5-8h11L20 13v6H4z M4 13h4.5l1 2.5h5l1-2.5H20',
  eye: 'M2.5 12s3.5-6.5 9.5-6.5s9.5 6.5 9.5 6.5s-3.5 6.5-9.5 6.5S2.5 12 2.5 12z M12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5z',
  pencil: 'M4 20h4L19 9l-4-4L4 16z M13.5 6.5l4 4',
  term: 'M4 5h16v14H4z M7.5 9.5l3 2.5l-3 2.5 M12.5 15h4',
  globe: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18Z M3 12h18 M12 3c3 3.2 3 14.8 0 18 M12 3c-3 3.2-3 14.8 0 18',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  copy: 'M9.5 8.5h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z M5.5 15.5h-.5a1 1 0 0 1-1-1v-9.5a1 1 0 0 1 1-1h9.5a1 1 0 0 1 1 1v.5',
  play: 'M8 5.5v13l10-6.5z',
  fork: 'M7 3.5v17 M7 8.5c0 3.5 3 5 7.5 5 M17 11a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5z',
  resend: 'M4.5 12a7.5 7.5 0 1 0 2.2-5.3 M4.5 4v4h4',
  attach: 'M19.5 11.5l-7.6 7.6a5 5 0 0 1-7.1-7.1l7.9-7.9a3.3 3.3 0 0 1 4.7 4.7l-7.9 7.9a1.7 1.7 0 0 1-2.4-2.4l7.2-7.2',
  send: 'M12 19V5 M6 11l6-6l6 6',
  stop: 'M7.5 7.5h9v9h-9z',
  clock: 'M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 0 0 0-17z M12 7.5V12l3 2',
  list: 'M9 6.5h11 M9 12h11 M9 17.5h11 M4.5 6.5h.01 M4.5 12h.01 M4.5 17.5h.01',
  finder: 'M14 4h6v6 M20 4l-8 8 M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10',
  comment: 'M12 4c4.4 0 8 3 8 6.8s-3.6 6.7-8 6.7c-1 0-1.9-.1-2.8-.4L5 19l1-3.5C4.8 14.3 4 12.6 4 10.8C4 7 7.6 4 12 4z',
  back: 'M19 12H5 M11 6l-6 6l6 6',
  fwd: 'M5 12h14 M13 6l6 6l-6 6',
  image: 'M5 4.5h14A1.5 1.5 0 0 1 20.5 6v12a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18V6A1.5 1.5 0 0 1 5 4.5z M3.5 16l4.5-4.5l4 4l2.5-2.5l6 5.5 M15.5 9.5h.01',
  sync: 'M4 12a8 8 0 0 1 14-5.3 M20 12a8 8 0 0 1-14 5.3 M18 3v4h-4 M6 21v-4h4',
  win: 'M9 4.5h9.5A1.5 1.5 0 0 1 20 6v9.5 M5.5 8.5h9A1.5 1.5 0 0 1 16 10v9a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 4 19v-9a1.5 1.5 0 0 1 1.5-1.5z',
  bell: 'M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z M10 20.5a2 2 0 0 0 4 0',
  shield: 'M12 3l7 3v5c0 4.5-3 8-7 10c-4-2-7-5.5-7-10V6z',
  user: 'M12 12a4 4 0 1 0 0-8a4 4 0 0 0 0 8z M4.5 20a7.5 7.5 0 0 1 15 0',
  voice: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z M6 11a6 6 0 0 0 12 0 M12 17v4',
  keys: 'M4.5 6.5h15A1.5 1.5 0 0 1 21 8v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 16V8a1.5 1.5 0 0 1 1.5-1.5z M7 10.5h.01 M10.5 10.5h.01 M14 10.5h.01 M17.5 10.5h.01 M8 14h8',
  update: 'M12 4v11 M7.5 10.5L12 15l4.5-4.5 M5 20h14',
  look: 'M12 3a9 9 0 1 0 0 18c1.2 0 2-.8 2-1.8c0-.5-.2-.9-.5-1.3c-.3-.4-.5-.8-.5-1.3c0-1 .8-1.6 1.8-1.6H17a4 4 0 0 0 4-4C21 6.4 17 3 12 3z M7.5 11.5h.01 M10 7.5h.01 M15 7.5h.01',
  lanes: 'M7 6v12 M12 9v9 M17 4v14',
  spark: 'M12 4l1.6 4.4L18 10l-4.4 1.6L12 16l-1.6-4.4L6 10l4.4-1.6z M18.5 15.5l.7 1.8l1.8.7l-1.8.7l-.7 1.8l-.7-1.8l-1.8-.7l1.8-.7z',
  cmd: 'M9 6.5a2.5 2.5 0 1 0-2.5 2.5H9z M15 6.5A2.5 2.5 0 1 1 17.5 9H15z M9 17.5a2.5 2.5 0 1 1-2.5-2.5H9z M15 17.5a2.5 2.5 0 1 0 2.5-2.5H15z M9 9h6v6H9z',
  pin: 'M14.5 3.5l6 6l-3 1l-3.5 3.5l-.5 4l-2-2l-4.5 4.5l-1-1l4.5-4.5l-2-2l4-.5l3.5-3.5z',
  trash: 'M5 7h14 M9 7V4.5h6V7 M7 7l1 13h8l1-13',
  home: 'M4 11l8-7l8 7 M6 9.5V20h12V9.5 M10 20v-5h4v5',
} as const
export type PName = keyof typeof P

export const TT = {
  folder: { s: 'M3 7.5A1.5 1.5 0 0 1 4.5 6H9l2 2h8.5A1.5 1.5 0 0 1 21 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z', d: 'M3 11h18' },
  note: { s: 'M6.5 3h7.5l4.5 4.5V19.5A1.5 1.5 0 0 1 17 21H6.5A1.5 1.5 0 0 1 5 19.5v-15A1.5 1.5 0 0 1 6.5 3z M14 3v4.5h4.5', d: 'M8.5 12h7 M8.5 15.5h5' },
  page: { s: 'M5 4.5h14A1.5 1.5 0 0 1 20.5 6v12a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18V6A1.5 1.5 0 0 1 5 4.5z', d: 'M3.5 8.5h17 M7 12.5h6 M7 15.5h10' },
  thread: { s: 'M5 4.5h14A1.5 1.5 0 0 1 20.5 6v9a1.5 1.5 0 0 1-1.5 1.5h-8l-4.5 3.5v-3.5H5A1.5 1.5 0 0 1 3.5 15V6A1.5 1.5 0 0 1 5 4.5z', d: 'M7.5 9h9 M7.5 12h5.5' },
  plugin: { s: 'M6 4.5h3.5A1.5 1.5 0 0 1 11 6v3.5A1.5 1.5 0 0 1 9.5 11H6A1.5 1.5 0 0 1 4.5 9.5V6A1.5 1.5 0 0 1 6 4.5z M14.5 4.5H18A1.5 1.5 0 0 1 19.5 6v3.5A1.5 1.5 0 0 1 18 11h-3.5A1.5 1.5 0 0 1 13 9.5V6a1.5 1.5 0 0 1 1.5-1.5z M6 13h3.5a1.5 1.5 0 0 1 1.5 1.5V18a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 18v-3.5A1.5 1.5 0 0 1 6 13z M14.5 13H18a1.5 1.5 0 0 1 1.5 1.5V18a1.5 1.5 0 0 1-1.5 1.5h-3.5A1.5 1.5 0 0 1 13 18v-3.5a1.5 1.5 0 0 1 1.5-1.5z', d: '' },
  pdf: { s: 'M6.5 3h7.5l4.5 4.5V19.5A1.5 1.5 0 0 1 17 21H6.5A1.5 1.5 0 0 1 5 19.5v-15A1.5 1.5 0 0 1 6.5 3z M14 3v4.5h4.5', d: 'M5 13h13.5 M5 17h13.5' },
  inbox: { s: 'M6.5 5h11L20 13v5.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5V13z', d: 'M4 13h4.5l1 2.5h5l1-2.5H20' },
  star: { s: 'M12 3.8l2.5 5.1l5.6.8l-4.05 3.95l.95 5.6L12 16.6l-5 2.65l.95-5.6L3.9 9.7l5.6-.8z', d: '' },
  person: { s: 'M12 12a4 4 0 1 0 0-8a4 4 0 0 0 0 8z M4.5 20a7.5 7.5 0 0 1 15 0z', d: '' },
  cal: { s: 'M5 5.5h14A1.5 1.5 0 0 1 20.5 7v11.5A1.5 1.5 0 0 1 19 20H5a1.5 1.5 0 0 1-1.5-1.5V7A1.5 1.5 0 0 1 5 5.5z M8 3.5v4 M16 3.5v4', d: 'M3.5 10h17' },
} as const
export type TTName = keyof typeof TT

/** A line icon, drawn in the text colour around it. */
export function PIcon({
  name,
  size = 16,
  stroke = 1.6,
  style
}: {
  name: PName
  size?: number
  stroke?: number
  style?: React.CSSProperties
}): React.JSX.Element {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={stroke}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ display: 'block', flex: 'none', ...style }}
    >
      <path d={P[name]} />
    </svg>
  )
}

/** A two-tone icon: what a thing IS, in a row, a tab, a chip or an empty pane. */
export function TTIcon({
  name,
  size = 16,
  color = 'var(--ink2)',
  style
}: {
  name: TTName
  size?: number
  color?: string
  style?: React.CSSProperties
}): React.JSX.Element {
  const t = TT[name]
  // Big ones get a finer line, so the fill carries them as on the setup's folder.
  const w = size >= 32 ? 1.1 : 1.45
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      style={{ display: 'block', flex: 'none', overflow: 'visible', color, ...style }}
    >
      <path d={t.s} fill="var(--ttf)" stroke="currentColor" strokeWidth={w} strokeLinejoin="round" strokeLinecap="round" />
      {t.d ? <path d={t.d} fill="none" stroke="currentColor" strokeWidth={size >= 32 ? 1 : 1.25} strokeLinecap="round" opacity={0.38} /> : null}
    </svg>
  )
}

/** The two-tone icon for a file by its name: a note, a page, a pdf, or a plain file. */
export function kindOfPath(path: string): TTName {
  const p = path.toLowerCase()
  if (p.endsWith('.md') || p.endsWith('.markdown') || p.endsWith('.txt')) return 'note'
  if (p.endsWith('.html') || p.endsWith('.htm')) return 'page'
  if (p.endsWith('.pdf')) return 'pdf'
  if (p.endsWith('/')) return 'folder'
  return 'note'
}
