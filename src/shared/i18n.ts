import { DE } from './i18n-de.ts'

/**
 * THE LANGUAGE LANES SPEAKS: English, or German.
 *
 * Every word the app shows is written in English where it is used, and asked
 * for through `t`. The English is the key; the German is looked up in
 * `i18n-de.ts`. A word with no German there is shown in English, never blank
 * and never as a key, so a string added without its translation reads as it
 * did before. `checks/i18n.mjs` holds the two lists together: every `t('…')`
 * in the source has its German, every German has its `t('…')`, and the two
 * name the same `{placeholders}`.
 *
 * Main and the window are two processes, and each keeps its own language,
 * set from the one setting: Settings → Interface → Language, `system` until
 * someone picks. `system` is the first of the Mac's preferred languages that
 * Lanes speaks, and English when it speaks none of them.
 *
 * NOT translated: what is said to Claude. A prompt, a quote's header, the
 * walk through a note's comments are read by the model and read back by
 * Lanes, and stay as they are whatever the window speaks.
 */

export type Lang = 'en' | 'de'
/** The setting: a language, or the system's. */
export type LanguageId = 'system' | Lang

/** The choices Settings offers, each named in its own language. */
export const LANGUAGES: readonly { id: LanguageId; name: string }[] = [
  { id: 'system', name: 'System' },
  { id: 'en', name: 'English' },
  { id: 'de', name: 'Deutsch' }
]

export function isLanguage(v: unknown): v is LanguageId {
  return v === 'system' || v === 'en' || v === 'de'
}

/**
 * The language the system asks for, out of the ones Lanes speaks: the first
 * of the preferred tags (`de-DE`, `en-GB`, `de`) whose language is one of
 * them. English when none is.
 */
export function systemLangOf(preferred: readonly string[] | null | undefined): Lang {
  for (const tag of preferred ?? []) {
    const base = String(tag).toLowerCase().split(/[-_]/)[0]
    if (base === 'de' || base === 'en') return base
  }
  return 'en'
}

/** The language a setting comes to, given the system's. */
export function langOf(setting: unknown, system: Lang): Lang {
  return setting === 'en' || setting === 'de' ? setting : system
}

let current: Lang = 'en'

/** Sets this process's language. Everything asked after this answers in it. */
export function setLang(lang: Lang): void {
  current = lang
}

/** This process's language. */
export function lang(): Lang {
  return current
}

/**
 * The locale dates and times are written in: German's, or — for English —
 * the system's, as they always were.
 */
export function locale(): string | undefined {
  return current === 'de' ? 'de-DE' : undefined
}

export type Vars = Record<string, string | number>

/** `{name}` filled from `vars`; a name `vars` does not have stays as it is. */
export function fill(s: string, vars?: Vars): string {
  if (!vars) return s
  return s.replace(/\{(\w+)\}/g, (whole, k: string) => (k in vars ? String(vars[k]) : whole))
}

/** The words, in the language this process speaks. */
export function t(en: string, vars?: Vars): string {
  const said = current === 'en' ? en : (DE[en] ?? en)
  return fill(said, vars)
}

/**
 * One or many: `one` when `n` is 1, `other` otherwise, with `{n}` filled in.
 * German counts the way English does, so the two forms are enough for both.
 */
export function tn(n: number, one: string, other: string, vars?: Vars): string {
  return t(n === 1 ? one : other, { n, ...vars })
}

/**
 * A key, marked where it is written and translated where it is shown: for
 * words kept in a table at the top of a file, which is read once, long
 * before anyone picks a language. The table holds `k('…')`; the place that
 * shows it says `t(entry)`.
 */
export function k(en: string): string {
  return en
}
