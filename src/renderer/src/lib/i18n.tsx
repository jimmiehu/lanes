import React from 'react'
import { t } from '@shared/i18n'

/**
 * Words with something drawn inside them — a chip, a code span, a name in
 * bold — translated whole, so German can put the drawn part where its own
 * word order wants it: `tx('The colour of {marked} words.', { marked: <span…/> })`.
 * The key is the English with `{name}` where each part goes, and is held by
 * checks/i18n.mjs like any other.
 */
export function tx(en: string, parts: Record<string, React.ReactNode>): React.ReactNode {
  const said = t(en)
  const out: React.ReactNode[] = []
  let at = 0
  for (const m of said.matchAll(/\{(\w+)\}/g)) {
    const name = m[1]
    if (!(name in parts)) continue
    if (m.index > at) out.push(said.slice(at, m.index))
    out.push(<React.Fragment key={out.length}>{parts[name]}</React.Fragment>)
    at = m.index + m[0].length
  }
  if (at < said.length) out.push(said.slice(at))
  return <>{out}</>
}
