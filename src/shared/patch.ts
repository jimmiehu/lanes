import type { Message, StreamEvent } from './types'

/**
 * A conversation with one `patch` applied: the message under that id
 * replaced, or added at the end when there is none.
 *
 * And a follow-up — a turn the CLI ran by itself, going on in an earlier
 * answer (main/cli.ts `followUp`) — whose answer is not held under its live id
 * any more, because the conversation was read again from the transcript in
 * between: what the follow-up added comes on its own, under the id it carries
 * (`more`), rather than the whole answer a second time under the old one.
 */
export function applyPatch(messages: Message[], e: Extract<StreamEvent, { type: 'patch' }>): Message[] {
  let id = e.messageId
  let message = e.message
  if (e.more && !messages.some((m) => m.id === id)) {
    id = e.more.id
    message = e.more
  }
  const at = messages.findIndex((m) => m.id === id)
  return at === -1 ? [...messages, message] : messages.map((m, k) => (k === at ? message : m))
}
