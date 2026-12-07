import { useEffect, useRef, useState } from 'react'

/** Long enough to read one word, short enough that the menu is not in the way. */
export const COPIED_MS = 700

/**
 * A menu row that copies says so where it was clicked — Copied, for a moment —
 * and then the menu goes. A menu that closed at once would leave nothing to
 * say the copy happened; one that stayed would be one more thing to dismiss.
 * A copy that did not happen closes the menu without the word.
 *
 * `copied` is the key of the row that copied, so a menu with several copy rows
 * changes only the one that was clicked.
 */
export function useCopied(close: () => void): {
  copied: string | null
  copy: (key: string, run: () => Promise<boolean>) => void
} {
  const [copied, setCopied] = useState<string | null>(null)
  const timer = useRef(0)
  const latest = useRef(close)
  latest.current = close
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const copy = (key: string, run: () => Promise<boolean>): void => {
    if (copied) return
    void run()
      .catch(() => false)
      .then((ok) => {
        if (!ok) return latest.current()
        setCopied(key)
        timer.current = window.setTimeout(() => latest.current(), COPIED_MS)
      })
  }
  return { copied, copy }
}
