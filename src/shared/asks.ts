import { t } from './i18n.ts'

/**
 * HOW A GUARDED QUESTION READS, AND WHAT ITS ANSWER LEAVES IN THE THREAD.
 *
 * Headless Claude Code has nowhere to ask, so in Guarded it refuses the call
 * and the app asks instead (cli.ts, `answer`). The answer has to reach the CLI
 * as words — the continuation is a new message — and those words used to land
 * in the thread as the reader's own bubble: "Approved. Go ahead with Bash: wc
 * -w …", a command in their voice, on the Mac and on the phone.
 *
 * The words still go to the CLI, in one fixed shape each, so that both the
 * live stream and a transcript read back can tell them from something typed
 * (`quietOf`) and draw them as one quiet line instead: allowed, allowed from
 * now on, or not allowed, with the command behind a disclosure.
 *
 * And Always allow: a rule in the vault's `.claude/settings.json`, Claude
 * Code's own permission file, so the next thread does not ask at all
 * (`ruleFor`, shared/claudeSettings.ts). Offered only where one rule covers
 * the call and nothing more: one plain command, one site, web searches, edits.
 */

export type QuietKind = 'allowed' | 'always' | 'denied'

/** An answer's continuation, recognised: which answer, to which tool, about what. */
export interface Quiet {
  kind: QuietKind
  tool: string
  /** The command, address or file the question was about, as it was shown. */
  cmd: string
}

const APPROVED = 'Approved. Go ahead with '
const ALWAYS = 'Approved, and allowed from now on. Go ahead with '
const DENIED = /^No — do not (run|do) that\. Carry on without it\.$/

/** What a yes sends the CLI. Main's own wording, never translated: the CLI reads it. */
export function approvalText(tool: string, summary: string, always: boolean): string {
  return `${always ? ALWAYS : APPROVED}${tool}: ${summary}`
}

/** What a no sends the CLI. */
export function denialText(tool: string): string {
  return `No — do not ${tool === 'Bash' ? 'run' : 'do'} that. Carry on without it.`
}

/** A message that is an answer's continuation, or null for anything a person wrote. */
export function quietOf(text: string): Quiet | null {
  const s = text.trim()
  const deny = DENIED.exec(s)
  if (deny) return { kind: 'denied', tool: deny[1] === 'run' ? 'Bash' : '', cmd: '' }
  for (const [lead, kind] of [
    [ALWAYS, 'always'],
    [APPROVED, 'allowed']
  ] as const) {
    if (!s.startsWith(lead)) continue
    const rest = s.slice(lead.length)
    const colon = rest.indexOf(': ')
    if (colon <= 0 || /\s/.test(rest.slice(0, colon))) return null
    return { kind, tool: rest.slice(0, colon), cmd: rest.slice(colon + 2) }
  }
  return null
}

/** What a quiet line says, in the reader's language. */
export function quietLabel(q: Quiet): string {
  if (q.kind === 'denied') return t('Not allowed. Claude carries on without it.')
  if (q.kind === 'always') return t('Allowed from now on')
  return q.tool === 'Bash' ? t('You allowed this command') : t('You allowed it')
}

/** Shell glue that makes one command several, or hands it a file: no single rule covers those. */
const GLUE = /&&|\|\||[;|&`<>\n]|\$\(/
/** Tools whose second word is the command itself: `git commit`, `npm run`. */
const TWO_WORD = new Set(['git', 'npm', 'npx', 'pnpm', 'yarn', 'bun', 'brew', 'gh', 'docker', 'uv', 'pip', 'pip3', 'cargo', 'go', 'swift', 'xcrun'])
/** Never "from now on": a yes to these is for this time only. */
const ONCE_ONLY = new Set(['rm', 'rmdir', 'sudo', 'su', 'dd', 'chmod', 'chown', 'kill', 'killall', 'shred', 'diskutil', 'launchctl', 'osascript', 'eval', 'exec', 'sh', 'bash', 'zsh', 'env'])

/** Names a person knows for the commands Claude runs most. */
function commandName(prefix: string): string {
  const first = prefix.split(' ')[0]
  switch (first) {
    case 'wc':
      return t('word counts')
    case 'python':
    case 'python3':
      return t('Python scripts')
    case 'node':
      return t('Node scripts')
    case 'pandoc':
      return t('pandoc conversions')
    case 'open':
      return t('opening files and apps')
    case 'mdfind':
      return t('Spotlight searches')
    default:
      return t('{cmd} commands', { cmd: prefix })
  }
}

/**
 * The one rule that would let this call through from now on, and what to call
 * it on the button — or null where no single rule fits (a compound command, a
 * path to a program, deleting, an unknown tool). Rules are Claude Code's own
 * syntax for `permissions.allow`.
 */
export function ruleFor(tool: string, summary: string): { rule: string; label: string } | null {
  const s = summary.trim()
  if (tool === 'Bash') {
    if (!s || GLUE.test(s)) return null
    const words = s.split(/\s+/)
    const first = words[0]
    if (!/^[a-z][a-z0-9._+-]*$/i.test(first) || first.includes('=') || ONCE_ONLY.has(first)) return null
    const second = words[1]
    const prefix = TWO_WORD.has(first) && second && /^[a-z][a-z0-9:._-]*$/i.test(second) ? `${first} ${second}` : first
    return { rule: `Bash(${prefix} *)`, label: commandName(prefix) }
  }
  if (tool === 'WebFetch') {
    let host = ''
    try {
      host = new URL(s).hostname.replace(/\.$/, '').toLowerCase()
    } catch {
      return null
    }
    if (!host || !/^[a-z0-9.-]+$/.test(host)) return null
    return { rule: `WebFetch(domain:${host})`, label: host }
  }
  if (tool === 'WebSearch') return { rule: 'WebSearch', label: t('web searches') }
  if (tool === 'Edit' || tool === 'Write' || tool === 'MultiEdit' || tool === 'NotebookEdit') {
    return { rule: 'Edit(/**)', label: t('edits in this vault') }
  }
  return null
}

/** What a question is about, in a few plain words, when Claude gave none of its own. */
export function askTitle(tool: string): string {
  switch (tool) {
    case 'Bash':
      return t('Run a command')
    case 'Edit':
    case 'MultiEdit':
      return t('Change a note')
    case 'Write':
      return t('Write a file')
    case 'NotebookEdit':
      return t('Change a notebook')
    case 'WebFetch':
      return t('Open a web page')
    case 'WebSearch':
      return t('Search the web')
    case 'Read':
      return t('Read a file outside this vault')
    default:
      return t('Use {tool}', { tool })
  }
}
