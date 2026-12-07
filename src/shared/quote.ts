import type { Quote, QuoteBlock } from './types'

/**
 * Quoting a note into a chat, both directions.
 *
 * The excerpt cannot travel as a block: the model reads the text of a turn, not
 * the app's idea of its structure, so a quote is inlined into what is sent and
 * the reader is shown a block built separately. That leaves the transcript
 * holding scaffolding nobody typed — and a turn that streamed as a quote read
 * back, for a long time, as literal `From the note "…":` prose with `>` markers
 * down its left.
 *
 * Writing it and reading it back live here together, in the one module, because
 * they are two halves of a single format. Apart, they drifted.
 */

/**
 * A quote and what was said under it, as the model reads them. A note's
 * excerpt is `From the note "<title>":`; a comment on an artifact names the
 * page and where on it, so Claude can find the place to change:
 *
 *   About the HTML file `<path>` in this folder ("<title>"), at `<selector>` — a local file; read and change it with the file tools:
 *
 * Not the app's word for it. A session can hold a tool named for claude.ai's
 * artifacts, and a comment headed `On the artifact "…"` was taken for one of
 * those: Claude asked that tool for the page, found nothing, and asked for a
 * link, with the file in its folder unopened. So the header says what the
 * page is to Claude — a file, by its path, in the folder it runs in, changed
 * with the tools it changes files with — and never "artifact".
 *
 * Words a page handed over (`draft`) are the page's, not the person's, and say
 * so — which file, that its page wrote them, that the person sent them on:
 *
 *   From the HTML file `<path>` in this folder — text the page wrote, sent on by the person:
 *
 * Nothing the page chose sits outside the `>` marks: not the label it gave the
 * draft, which names it in the chip and goes no further, and not its title.
 * Every line of its text is marked, so no line of it can be read as a header
 * of its own, or as words the person typed under it.
 */
export function quoteWire(quote: Quote, said: string): string {
  const head = quote.page
    ? `From the HTML file \`${quote.page.path}\` in this folder — text the page wrote, sent on by the person:`
    : quote.artifact
      ? `About the HTML file \`${quote.artifact.path}\` in this folder ("${quote.label}"), at \`${quote.artifact.selector}\` — a local file; read and change it with the file tools:`
      : `From the note "${quote.label}":`
  const body = `${head}\n\n> ${quote.text.replace(/\n/g, '\n> ')}`
  // A page's draft goes with nothing typed under it as often as not.
  return said ? `${body}\n\n${said}` : body
}

/*
 * The label is greedy on purpose. A note's title is its own H1 and goes onto
 * the wire unescaped, so a title with a quotation mark in it — `A. A. "Ada"
 * Lovelace`, and plenty of others like it — ended the label group early and
 * failed the whole match, leaving the reader the scaffolding and the thread a
 * name beginning `From the note "`. Greedy is safe here: neither `.` nor
 * `[^\n]` crosses a newline, and the `":` has to be followed by a blank line,
 * so the label cannot reach past the header line it sits on.
 */
const QUOTED = /^From the note "(.+)":\n\n((?:>[^\n]*(?:\n|$))+)\n?([\s\S]*)$/
/*
 * An artifact's header is one line too, and each of its parts is greedy for
 * the reason above: a path with brackets, a title with `"), at \`` in it, a
 * selector with a backtick all still end where the line's own fixed words do.
 */
const ON_FILE =
  /^About the HTML file `(.+)` in this folder \("(.*)"\), at `(.*)` — a local file; read and change it with the file tools:\n\n((?:>[^\n]*(?:\n|$))+)\n?([\s\S]*)$/
/**
 * A page's draft: the one part not fixed is the path, Lanes' own, and the
 * line's fixed words end it.
 */
const FROM_PAGE =
  /^From the HTML file `(.+)` in this folder — text the page wrote, sent on by the person:\n\n((?:>[^\n]*(?:\n|$))+)\n?([\s\S]*)$/
/** The header sent before, still in transcripts: read and drawn the same. */
const ON_ARTIFACT = /^On the artifact "(.+)" \((.+)\), at `(.*)`:\n\n((?:>[^\n]*(?:\n|$))+)\n?([\s\S]*)$/

/** The excerpt under a header, its `>` taken off each line. */
const excerpt = (lines: string): string =>
  lines
    .split('\n')
    .filter((l) => l.startsWith('>'))
    .map((l) => l.replace(/^>\s?/, ''))
    .join('\n')

/**
 * What a page's block is called, live and read back alike: its file's name.
 * The label the page gave its draft never reached the wire, so it cannot be
 * read back, and the block that streamed in is drawn as the one reopened.
 */
export const pageLabel = (path: string): string => path.slice(path.lastIndexOf('/') + 1)

/** The words back, and the block they were sent under. */
export function unquote(text: string): { said: string; quote: QuoteBlock | null } {
  const p = FROM_PAGE.exec(text)
  if (p) return { said: p[3].trim(), quote: { kind: 'quote', label: pageLabel(p[1]), text: excerpt(p[2]), page: { path: p[1] } } }
  const f = ON_FILE.exec(text)
  if (f) {
    return {
      said: f[5].trim(),
      quote: { kind: 'quote', label: f[2], text: excerpt(f[4]), artifact: { path: f[1], selector: f[3] } }
    }
  }
  const a = ON_ARTIFACT.exec(text)
  if (a) {
    return {
      said: a[5].trim(),
      quote: { kind: 'quote', label: a[1], text: excerpt(a[4]), artifact: { path: a[2], selector: a[3] } }
    }
  }
  const m = QUOTED.exec(text)
  if (!m) return { said: text, quote: null }
  return { said: m[3].trim(), quote: { kind: 'quote', label: m[1], text: excerpt(m[2]) } }
}
