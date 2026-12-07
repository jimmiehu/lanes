// EVERY WORD THE APP SHOWS HAS ITS GERMAN, AND EVERY GERMAN ITS WORD.
//
// The app's words are written in English where they are used and asked for
// through `t` (src/shared/i18n.ts): `t('…')`, `tn(n, '…', '…')`, `k('…')` for
// a table translated where it is shown, and `tx('…', parts)` for words with
// something drawn inside them. The English is the key into
// src/shared/i18n-de.ts. This reads every source file, finds every one of
// those calls, and holds the two lists together:
//
//   - every key used has its German — a key without it is shown in English
//     to someone who asked for German;
//   - every German is for a key still used — one left over is a translation
//     of words the app no longer says;
//   - the two name the same `{placeholders}`, so nothing is filled into a
//     German sentence that has no place for it, or left showing `{name}`;
//   - `t`, `tn`, `k` and `tx` are handed words, written out, wherever they
//     are not handed an entry of a `k('…')` table, so this can see them;
//
// and the module itself: a language named in the settings, the system's
// read off its tags, `{name}` filled, `tn` counting.
//
// Red before: there was no src/shared/i18n.ts.
//
//   node --experimental-strip-types checks/i18n.mjs
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const { DE } = await import(join(root, 'src/shared/i18n-de.ts'))
const i18n = await import(join(root, 'src/shared/i18n.ts'))

let pass = 0
let fail = 0
const say = (ok, what) => {
  if (ok) pass++
  else {
    fail++
    console.log('FAIL ' + what)
  }
}

/* ---------- the module ---------- */
say(i18n.systemLangOf(['de-DE', 'en-US']) === 'de', 'de-DE first is German')
say(i18n.systemLangOf(['fr-FR', 'de-AT']) === 'de', 'the first Lanes speaks, past one it does not')
say(i18n.systemLangOf(['en-GB', 'de-DE']) === 'en', 'en-GB first is English')
say(i18n.systemLangOf(['fr-FR']) === 'en', 'none it speaks is English')
say(i18n.systemLangOf([]) === 'en' && i18n.systemLangOf(undefined) === 'en', 'no tags is English')
say(i18n.langOf('system', 'de') === 'de' && i18n.langOf('en', 'de') === 'en', 'a setting over the system')
say(i18n.langOf('fr', 'de') === 'de' && i18n.langOf(undefined, 'en') === 'en', 'no setting is the system')
i18n.setLang('de')
say(i18n.t('Edit') === 'Bearbeiten', 'German, asked in German')
say(i18n.t('No such words, anywhere') === 'No such words, anywhere', 'words with no German stay English')
say(i18n.t('Hide {app}', { app: 'Lanes' }) === 'Lanes ausblenden', '{app} filled in the German')
say(i18n.fill('{a} and {b}', { a: 1 }) === '1 and {b}', 'a name not given stays')
say(i18n.locale() === 'de-DE', 'German dates')
i18n.setLang('en')
say(i18n.t('Edit') === 'Edit', 'English, asked in English')
say(i18n.locale() === undefined, 'English dates are the system’s')
say(i18n.tn(1, '{n} thread', '{n} threads') === '1 thread', 'one')
say(i18n.tn(3, '{n} thread', '{n} threads') === '3 threads', 'many')

/* ---------- the source ---------- */
const files = []
const walk = (d) => {
  for (const name of readdirSync(d)) {
    const p = join(d, name)
    if (statSync(p).isDirectory()) walk(p)
    else if (/\.tsx?$/.test(name) && !/\.d\.ts$/.test(name)) files.push(p)
  }
}
walk(join(root, 'src'))

const used = new Map() // key → first place it is used
const loose = [] // calls not handed written-out words
const literal = (n) => (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) ? n.text : null)
// Words written out, or a choice between words written out: `t(on ? 'a' : 'b')`.
const literals = (n) => {
  if (!n) return null
  while (ts.isParenthesizedExpression(n)) n = n.expression
  const s = literal(n)
  if (s !== null) return [s]
  if (ts.isConditionalExpression(n)) {
    const a = literals(n.whenTrue)
    const b = literals(n.whenFalse)
    return a && b ? [...a, ...b] : null
  }
  return null
}
for (const f of files) {
  // The module itself, and tx: the two places that hand on a key they were given.
  if (/[/\\]i18n(-de)?\.tsx?$/.test(f)) continue
  const src = readFileSync(f, 'utf8')
  const sf = ts.createSourceFile(f, src, ts.ScriptTarget.Latest, true, f.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const where = (n) => `${relative(root, f)}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}`
  const visit = (n) => {
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression)) {
      const fn = n.expression.text
      const keys =
        fn === 't' || fn === 'k' || fn === 'tx' ? [n.arguments[0]] : fn === 'tn' ? [n.arguments[1], n.arguments[2]] : null
      if (keys) {
        for (const a of keys) {
          const said = literals(a)
          if (said) {
            for (const s of said) if (!used.has(s)) used.set(s, where(n))
          } else if (fn !== 'k') {
            loose.push(`${where(n)} ${fn}(${a ? a.getText(sf).slice(0, 50) : ''})`)
          }
        }
      }
    }
    ts.forEachChild(n, visit)
  }
  visit(sf)
}

const names = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',')
const missing = [...used.keys()].filter((key) => !(key in DE))
for (const key of missing) say(false, `no German for ${JSON.stringify(key)} (${used.get(key)})`)
const stale = Object.keys(DE).filter((key) => !used.has(key))
for (const key of stale) say(false, `German for words no longer used: ${JSON.stringify(key)}`)
for (const [key, de] of Object.entries(DE)) {
  say(names(key) === names(de), `the same {names} in ${JSON.stringify(key)} and ${JSON.stringify(de)}`)
  say(typeof de === 'string' && de.trim() !== '', `German that says something for ${JSON.stringify(key)}`)
}
// A call handed a name rather than words is fine only when the name is an
// entry of a k('…') table; these are listed so a new one is looked at.
if (process.argv.includes('--loose')) for (const l of loose) console.log('loose ' + l)

console.log(`${used.size} keys used, ${Object.keys(DE).length} in German, ${loose.length} calls handed a name`)
console.log(`${pass} pass, ${fail} fail`)
process.exit(fail ? 1 : 0)
