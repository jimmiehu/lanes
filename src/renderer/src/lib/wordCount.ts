import { locale } from '../../../shared/i18n.ts'

/**
 * Words, the way a writing app counts them — the one count the head reports,
 * whichever surface the note is on. Code fences are not words; the markdown
 * punctuation around words is not either.
 *
 * ONE PASS, NO COPIES. The count used to be three regex passes, each building a
 * new copy of the note, and it runs on every save — which on a long note was
 * a quarter of a second of frozen window after every pause in the typing.
 * The rule is unchanged, character for character: a fenced block, from one
 * ``` to the next, counts nothing; `#>*_`~[]()|-` separate words the way
 * spaces do; a word is a run of anything else.
 *
 * Nor does the front matter at the top, `---` to `---`: a phone's quick note
 * carries its date and place there, and they are not what was written.
 *
 * And a comment, `{>>…<<}` closed on its own line, counts nothing either: its
 * words are about the note, not in it. Not inside a code span, where READ shows
 * it as the characters it is — so a span closed on its line is read through
 * with no comment looked for, as the grammar reads it.
 */
const SEP = new Uint8Array(128)
for (const c of ' \t\n\r\v\f#>*_`~[]()|-') SEP[c.charCodeAt(0)] = 1

const separates = (code: number): boolean =>
  code < 128 ? SEP[code] === 1 : code === 0xa0 || code === 0x1680 || (code >= 0x2000 && code <= 0x200a) || code === 0x2028 || code === 0x2029 || code === 0x202f || code === 0x205f || code === 0x3000 || code === 0xfeff

export function wordCount(body: string): number {
  let words = 0
  let inWord = false
  // Not the front matter: `date:`, `place:` and the like are about the note,
  // like its comments, not words in it — a quick note of three words is three.
  let i = frontEnd(body)
  const n = body.length
  /** Where the code span being read ends: no comment starts before it. */
  let code = -1
  /** Whether `mark` closes after `from` on the same line, and where. */
  const closes = (mark: string, from: number): number => {
    const close = body.indexOf(mark, from)
    if (close === -1) return -1
    const nl = body.indexOf('\n', from)
    return nl === -1 || close < nl ? close : -1
  }
  while (i < n) {
    const ch = body.charCodeAt(i)
    // A fence opens only where one also closes, as the old pattern required;
    // an unmatched ``` is just three separators.
    if (ch === 96 && body.startsWith('```', i)) {
      const close = body.indexOf('```', i + 3)
      if (close !== -1) {
        inWord = false
        i = close + 3
        continue
      }
    } else if (ch === 96 && i > code) {
      const close = closes('`', i + 1)
      if (close > i + 1) code = close
    } else if (ch === 123 && i > code && body.startsWith('{>>', i)) {
      const close = closes('<<}', i + 3)
      if (close !== -1) {
        inWord = false
        i = close + 3
        continue
      }
    }
    const sep = separates(ch)
    if (!sep && !inWord) words += 1
    inWord = !sep
    i += 1
  }
  return words
}

/**
 * Where the words start: past the front matter, when the note opens with one
 * — a `---` line, closed by `---` or `...` within the first 80 lines, the rule
 * read aloud passes it over by (shared/speech.ts). 0 for a note without.
 */
export function frontEnd(body: string): number {
  if (!body.startsWith('---')) return 0
  const first = body.indexOf('\n')
  if (first === -1 || body.slice(0, first).trim() !== '---') return 0
  let at = first + 1
  for (let line = 1; line <= 80 && at <= body.length; line++) {
    const nl = body.indexOf('\n', at)
    const text = body.slice(at, nl === -1 ? body.length : nl)
    if (/^(---|\.\.\.)\s*$/.test(text)) return nl === -1 ? body.length : nl + 1
    if (nl === -1) return 0
    at = nl + 1
  }
  return 0
}

/**
 * Characters, as a writer counts them for a post with a limit: every one
 * typed, spaces and marks too — never the line ends, the front matter or a
 * comment (`{>>…<<}` closed on its line), which the words leave out as well.
 * A character outside the first plane, an emoji, is one. `spaces` false: the
 * other count writers ask for, without the spaces.
 *
 * One pass, no copies, for the reason the words are counted so.
 */
export function charCount(body: string, spaces = true): number {
  let chars = 0
  let i = frontEnd(body)
  const n = body.length
  while (i < n) {
    const ch = body.charCodeAt(i)
    if (ch === 123 && body.startsWith('{>>', i)) {
      const close = body.indexOf('<<}', i + 3)
      const nl = body.indexOf('\n', i + 3)
      if (close !== -1 && (nl === -1 || close < nl)) {
        i = close + 3
        continue
      }
    }
    i += 1
    if (ch === 10 || ch === 13) continue
    if (!spaces && (ch === 32 || ch === 9 || ch === 0xa0 || (ch >= 0x2000 && ch <= 0x200a) || ch === 0x202f || ch === 0x3000)) continue
    // A pair of surrogates is one character, not two.
    if (ch >= 0xd800 && ch <= 0xdbff && i < n) {
      const lo = body.charCodeAt(i)
      if (lo >= 0xdc00 && lo <= 0xdfff) i += 1
    }
    chars += 1
  }
  return chars
}

/** How long it takes to read, in whole minutes at 230 words a minute — at least one, for words at all. */
export function readingMinutes(words: number): number {
  return words ? Math.max(1, Math.round(words / 230)) : 0
}

/** A count as the window's language writes a number: 6,240 in English, 6.240 in German. */
export function countSaid(n: number): string {
  return n.toLocaleString(locale())
}
