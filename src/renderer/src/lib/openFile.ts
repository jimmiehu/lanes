/**
 * A CLICK ON A LINK TO A FILE OPENS THE FILE — wherever on this Mac it is.
 *
 * Claude ends a turn on the document it made — a letter as a PDF and a Word
 * file, in a Dropbox folder beside the vault, with spaces in its name — and
 * links it by its path: whole, from `~`, or up and over from the vault. A
 * click on that link only ever looked in the vault, so a file anywhere else
 * said `not in the vault`, and a click on one that was in it only showed it in
 * the Finder. Now the link is found the way its right-click finds it
 * (main's `locate`: where it says it starts, the vault, the note's folder, the
 * folders the vault sits in, then Spotlight), and what is found is opened as
 * the right-click's Open opens it: a document in its own app, a folder in the
 * Finder, a script as text, and anything that is neither — an app, an
 * installer — only shown in its folder, never run.
 *
 * - `opened`: it was one place, and it is open (or shown).
 * - `several`: more than one place has that name; the caller lets the person
 *   pick, from the same menu a right-click opens.
 * - `none`: nowhere on this Mac.
 */
export async function openWritten(text: string, note: string): Promise<'opened' | 'several' | 'none'> {
  const { found, more } = await window.lanes.locate(text, note, true)
  if (!found.length) return 'none'
  if (found.length > 1 || more) return 'several'
  const f = found[0]
  const ok = f.open === 'none' ? await window.lanes.revealFound(f.path) : await window.lanes.openFound(f.path)
  return ok ? 'opened' : 'none'
}

/**
 * A link address that begins somewhere of its own — the root, home, or a
 * folder above — rather than in the vault: a `.md` there may be a file outside
 * it, and is worth looking for when no note answers.
 */
export function anchored(path: string): boolean {
  return /^(?:\/|~\/|\.\.\/)/.test(path)
}

/** Where a click was, as a menu wants it, kept past the click itself. */
export function menuAt(e: { clientX: number; clientY: number }): {
  clientX: number
  clientY: number
  preventDefault: () => void
  stopPropagation: () => void
} {
  return { clientX: e.clientX, clientY: e.clientY, preventDefault: () => {}, stopPropagation: () => {} }
}
