import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { mergeRules, type RuleSet } from '../shared/claudeSettings.ts'

/**
 * Rules into the vault's `.claude/settings.json` (shared/claudeSettings.ts
 * says why that file). Written whole through a temporary file, so a crash
 * mid-write leaves the old file rather than half a new one. True when the
 * file now holds the rules; false when it could not be read as JSON (left
 * as it is) or not written.
 */
export async function addRules(vault: string, add: RuleSet): Promise<boolean> {
  if (!vault) return false
  const dir = join(vault, '.claude')
  const file = join(dir, 'settings.json')
  let now: string | null = null
  try {
    now = await readFile(file, 'utf8')
  } catch {
    now = null
  }
  const next = mergeRules(now, add)
  // Null is "already there" for a file that reads, and "leave it" for one that does not.
  if (next === null) return now !== null && isJson(now)
  try {
    await mkdir(dir, { recursive: true })
    const tmp = `${file}.lanes-${process.pid}`
    await writeFile(tmp, next, 'utf8')
    await rename(tmp, file)
    return true
  } catch (err) {
    console.warn(`lanes: could not write ${file}: ${String(err).slice(0, 160)}`)
    return false
  }
}

/** One allow rule, from a thread's Always allow. */
export function allowInVault(vault: string, rule: string): Promise<boolean> {
  return addRules(vault, { allow: [rule] })
}

function isJson(text: string): boolean {
  try {
    const o: unknown = JSON.parse(text)
    return typeof o === 'object' && o !== null && !Array.isArray(o)
  } catch {
    return false
  }
}
