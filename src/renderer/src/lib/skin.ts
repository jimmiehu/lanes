import { useSyncExternalStore } from 'react'
import type { SkinId } from '@shared/types'

/**
 * The skin the window wears, for the few components that draw differently in
 * Paper rather than only in other colours. It is read off the root's
 * `data-skin` (lib/theme.ts `applySkin`), the same one attribute the
 * stylesheet reads, so a component and its CSS can never disagree.
 */
const read = (): SkinId => (document.documentElement.dataset.skin === 'paper' ? 'paper' : 'classic')

function subscribe(fn: () => void): () => void {
  const mo = new MutationObserver(fn)
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-skin'] })
  return () => mo.disconnect()
}

export function useSkin(): SkinId {
  return useSyncExternalStore(subscribe, read, read)
}

/** True when Paper is worn. */
export function usePaper(): boolean {
  return useSkin() === 'paper'
}
