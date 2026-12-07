/**
 * The graph's mark: three notes, each linked to the other two. A closed
 * triangle rather than the open V of a "share" glyph, so it reads as a
 * network and not as somewhere to send things.
 *
 * Two sizes. `tab` sits in a strip beside a note's bar and an artifact's
 * square, in the same ink or `--dot`; the default is the top bar's 14px line
 * glyph, drawn in the stroke the chips beside it are drawn in.
 */
export default function GraphGlyph({ tab, color }: { tab?: boolean; color?: string }): React.JSX.Element {
  if (tab)
    return (
      <svg width="10" height="10" viewBox="0 0 10 10" style={{ flex: 'none', color }} aria-hidden="true">
        <path d="M5 2 L1.9 7.6 L8.2 7 Z" fill="none" stroke="currentColor" strokeWidth="1" strokeLinejoin="round" />
        <circle cx="5" cy="2" r="1.6" fill="currentColor" />
        <circle cx="1.9" cy="7.6" r="1.6" fill="currentColor" />
        <circle cx="8.2" cy="7" r="1.6" fill="currentColor" />
      </svg>
    )
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" aria-hidden="true">
      <path d="M6.2 4.6 L4.1 8.6 M8 4.5 L10 8.3 M5.4 10.2 L8.8 9.9" />
      <circle cx="7" cy="3.2" r="1.5" />
      <circle cx="3.4" cy="10.1" r="1.5" />
      <circle cx="10.6" cy="9.7" r="1.5" />
    </svg>
  )
}
