/**
 * THE VAULT'S `.claude/settings.json` — CLAUDE CODE'S OWN PERMISSION FILE.
 *
 * Lanes runs the Claude Code CLI in the vault, and the CLI reads this file in
 * every thread: a call that matches `permissions.allow` runs without asking,
 * one that matches `deny` never runs, one that matches `ask` always asks. So
 * what setup decides about permissions, and every Always allow in a thread,
 * goes here rather than into a setting only Lanes knows — the same rules hold
 * for `claude` in Terminal in the same folder.
 *
 * Only ever added to. A rule the person wrote stays, their other settings
 * stay, and a file that is not JSON is left alone (null: nothing to write).
 */

export interface RuleSet {
  allow?: string[]
  ask?: string[]
  deny?: string[]
}

/** The rules a setup wants, as data: empty lists are not written. */
export function hasRules(r: RuleSet): boolean {
  return Boolean(r.allow?.length || r.ask?.length || r.deny?.length)
}

/**
 * The file with these rules in it, or null when it is there but cannot be
 * read as an object (left as it is) or already holds every rule (nothing to do).
 */
export function mergeRules(existing: string | null, add: RuleSet): string | null {
  let o: Record<string, unknown> = {}
  if (existing !== null && existing.trim() !== '') {
    try {
      const parsed: unknown = JSON.parse(existing)
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null
      o = parsed as Record<string, unknown>
    } catch {
      return null
    }
  }
  const perms: Record<string, unknown> =
    typeof o.permissions === 'object' && o.permissions !== null && !Array.isArray(o.permissions)
      ? { ...(o.permissions as Record<string, unknown>) }
      : {}
  let changed = existing === null || existing.trim() === ''
  for (const key of ['allow', 'ask', 'deny'] as const) {
    const want = add[key] ?? []
    if (!want.length) continue
    const have = Array.isArray(perms[key]) ? (perms[key] as unknown[]).filter((x): x is string => typeof x === 'string') : []
    const next = [...have]
    for (const r of want) if (!next.includes(r)) next.push(r)
    if (next.length !== have.length || !Array.isArray(perms[key])) changed = true
    perms[key] = next
  }
  if (!changed) return null
  return `${JSON.stringify({ ...o, permissions: perms }, null, 2)}\n`
}

/** Every rule the file allows now, for Settings to show; empty for a file that is not there or not JSON. */
export function allowedIn(text: string | null): string[] {
  if (!text) return []
  try {
    const o = JSON.parse(text) as { permissions?: { allow?: unknown } }
    const a = o?.permissions?.allow
    return Array.isArray(a) ? a.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}
