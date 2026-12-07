/**
 * THE TWO WAYS TO HAND A NOTE ON — as its file, and as a link in the vault.
 *
 * A right-click on a note, wherever it shows (a rail row, a tab, a link to it,
 * a node in the graph), can copy either. The file is where it is on this Mac,
 * whole, which goes anywhere a path goes: a thread, a terminal, the Finder's Go
 * to Folder, a note, where an absolute path is a link to the note it names. The
 * `[[link]]` is the one `[[` would write in the editor, so a note it is pasted
 * into links the way it would have if it had been typed there.
 */

/** The note's file, whole: the vault's folder and the note's path inside it. */
export function filePathOf(vault: string, path: string): string {
  if (!vault || path.startsWith('/')) return path
  return `${vault.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`
}

/**
 * THE SHORTEST LINK THAT LANDS. The bare name when the vault resolves it to
 * this very note, the full path only when it would land somewhere else — a
 * name two folders share.
 */
export async function shortestTarget(
  path: string,
  resolve: (target: string) => Promise<string | null>
): Promise<string> {
  const full = path.replace(/\.md$/, '')
  const bare = full.split('/').pop() ?? full
  if (bare === full) return full
  return (await resolve(bare).catch(() => null)) === path ? bare : full
}

/** What goes between the brackets: the target, and the title after a bar when it is not the target, so READ shows the title. */
export function linkText(target: string, title: string): string {
  return target === title || !title ? target : `${target}|${title}`
}

/** The whole `[[link]]`. */
export const wikiLink = (target: string, title: string): string => `[[${linkText(target, title)}]]`
