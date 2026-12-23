import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { cleanTitle, namingPrompt } from '../shared/naming'
import { MODELS } from './config'
import { resolveClaude } from './which'

/**
 * Names a thread from its opening exchange.
 *
 * This goes through the CLI rather than the Anthropic SDK on purpose. The CLI
 * is already the app's only route to a model and carries the sign-in the user
 * has; an SDK call would need an ANTHROPIC_API_KEY that this app has never
 * asked for and probably does not have. Same model either way.
 *
 * Haiku's id comes from the app's own model table rather than a second literal,
 * so there is one place to change when it moves. What is sent and what counts
 * as a name is src/shared/naming.ts.
 */
const HAIKU = MODELS.find((m) => m.id === 'haiku')?.cliId ?? 'claude-haiku-4-5'

/**
 * Nobody is waiting on this, and the cost of giving up early is a thread that
 * keeps the opening line of its first message for a name. Measured at 5-7s on a
 * quiet machine; the ceiling is for a busy one, with several of these sessions
 * answering at once.
 */
const TIMEOUT_MS = 45_000

/**
 * Nothing here needs a tool, and a title is not worth a vault read. Denied by
 * name *and* run outside the vault — a title generator that can edit notes is
 * a much bigger thing than a title generator. The MCP servers a person has set
 * up are left out too (`--strict-mcp-config` with no config of its own): their
 * tools have no names to deny in advance.
 */
const NO_TOOLS = [
  'Bash',
  'Read',
  'Write',
  'Edit',
  'NotebookEdit',
  'Glob',
  'Grep',
  'WebFetch',
  'WebSearch',
  'Task',
  'Agent',
  'Skill'
].join(',')

/** Haiku's answer to `prompt`, as it came: null when there was none. */
function askHaiku(prompt: string): Promise<string | null> {
  return new Promise((resolve) => {
    let claude: ReturnType<typeof resolveClaude>
    try {
      claude = resolveClaude()
    } catch {
      return resolve(null)
    }

    const child = spawn(
      claude.bin,
      ['-p', prompt, '--model', HAIKU, '--disallowedTools', NO_TOOLS, '--strict-mcp-config'],
      {
        // Deliberately not the vault: see NO_TOOLS.
        cwd: tmpdir(),
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, PATH: claude.path }
      }
    )

    let out = ''
    let settled = false
    const done = (v: string | null): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      child.kill()
      resolve(v)
    }
    // A title nobody is waiting for is not worth a hung process.
    const timer = setTimeout(() => done(null), TIMEOUT_MS)

    child.stdout.on('data', (d: Buffer) => {
      out += d.toString()
      // Titles are short; anything this long is not one.
      if (out.length > 4000) done(out)
    })
    // Missing binary, bad flag, no auth — all just mean "no title".
    child.on('error', () => done(null))
    child.on('close', () => done(out))
  })
}

export async function titleFor(ask: string, reply: string): Promise<string | null> {
  const said = await askHaiku(namingPrompt(ask, reply))
  return said === null ? null : cleanTitle(said)
}
