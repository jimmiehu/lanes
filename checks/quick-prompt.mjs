// The quick prompt, its rules without a window: what the panel may hand over
// and where it goes, which key sends where, where the panel stands on a
// screen, a title cut to its room — and its key among the shortcuts': kept
// in the state file, never one that types a character, always anywhere, and
// a key the menu or a shortcut wants that is already the prompt's said so.
//
// Red before: no src/shared/quick.ts, and the edge prefs had no promptKey.
//
// A pure module, so node rather than a running app:
//   node --experimental-strip-types checks/quick-prompt.mjs
import { quickSendIn, quickTargetIn, quickPlace, quickKeyAction, shortTitle, QUICK_MAX, QUICK_WIDTH, QUICK_SHORTEST, QUICK_TALLEST } from '../src/shared/quick.ts'
import { clashOf, edgePrefsIn, edgeKeysIn, EDGE_DEFAULTS } from '../src/shared/edge.ts'

let pass = 0
let fail = 0
const ok = (name, got, want) => {
  const same = JSON.stringify(got) === JSON.stringify(want)
  if (same) pass += 1
  else {
    fail += 1
    console.log(`  FAIL ${name}\n       got  ${JSON.stringify(got)}\n       want ${JSON.stringify(want)}`)
  }
}

const S = '5eed0000-0000-4000-8000-00000000f17e'
const open = { id: S, title: 'Fix the export button' }

/* ---------- the open thread, as the window names it ---------- */

ok('a session and its title', quickTargetIn(S, '  Fix the\n export  button '), { id: S, title: 'Fix the export button' })
ok('no session: none', quickTargetIn('tb3', 'A tab'), null)
ok('a path in place of a session: none', quickTargetIn('../../etc/passwd', 'x'), null)
ok('no title: an empty one', quickTargetIn(S, 7), { id: S, title: '' })
ok('a long title cut', quickTargetIn(S, 'x'.repeat(900)).title.length, 200)

/* ---------- what the panel hands over ---------- */

ok('new: a thread of its own', quickSendIn('Plan the week', 'new', open), { text: 'Plan the week', where: 'new', thread: null })
ok('open: the thread shown', quickSendIn('And Friday too', 'open', open), { text: 'And Friday too', where: 'open', thread: S })
ok('open with no thread shown: nothing, not a new thread', quickSendIn('And Friday too', 'open', null), null)
ok('only space: nothing', quickSendIn('  \n\t ', 'new', open), null)
ok('not words: nothing', quickSendIn(42, 'new', open), null)
ok('anywhere else: nothing', quickSendIn('hi', 'elsewhere', open), null)
ok('too many words: cut', quickSendIn('a'.repeat(QUICK_MAX + 50), 'new', null).text.length, QUICK_MAX)
ok('words kept as written, lines and all', quickSendIn('  one\n\ntwo  ', 'new', null).text, '  one\n\ntwo  ')

/* ---------- which key sends where ---------- */

const key = (k, mods = {}) => ({ key: k, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...mods })
ok('↵: the one chosen (new)', quickKeyAction(key('Enter'), 'new', true), 'new')
ok('↵: the one chosen (open)', quickKeyAction(key('Enter'), 'open', true), 'open')
ok('⌘↵: the other one', quickKeyAction(key('Enter', { metaKey: true }), 'new', true), 'open')
ok('⌘↵ from open: back to new', quickKeyAction(key('Enter', { metaKey: true }), 'open', true), 'new')
ok('⌃↵ as ⌘↵', quickKeyAction(key('Enter', { ctrlKey: true }), 'new', true), 'open')
ok('⌘↵ with no thread open: a new one', quickKeyAction(key('Enter', { metaKey: true }), 'new', false), 'new')
ok('⇧↵: a new line, no send', quickKeyAction(key('Enter', { shiftKey: true }), 'new', true), null)
ok('⌥↵: no send', quickKeyAction(key('Enter', { altKey: true }), 'new', true), null)
ok('↵ while composing an accent: the composer’s', quickKeyAction({ ...key('Enter'), isComposing: true }, 'new', true), null)
ok('a letter: nothing', quickKeyAction(key('a'), 'new', true), null)

/* ---------- where it stands ---------- */

const laptop = { x: 0, y: 25, width: 1512, height: 920 }
const p = quickPlace(laptop, 120)
ok('centred across', p.x, Math.round((1512 - QUICK_WIDTH) / 2))
ok('a quarter of the way down', p.y, Math.round(25 + 920 * 0.24))
ok('as wide as it is made', p.width, QUICK_WIDTH)
ok('as tall as its words', p.height, 120)
ok('never shorter than one line', quickPlace(laptop, 10).height, QUICK_SHORTEST)
ok('never taller than its tallest', quickPlace(laptop, 5000).height, QUICK_TALLEST)
const right = quickPlace({ x: 1512, y: -200, width: 2560, height: 1415 }, 120)
ok('on the screen the pointer is on: a second screen to the right', [right.x, right.y], [1512 + Math.round((2560 - QUICK_WIDTH) / 2), Math.round(-200 + 1415 * 0.24)])
ok('a narrow screen: narrower', quickPlace({ x: 0, y: 0, width: 500, height: 700 }, 120).width, 460)
const short = quickPlace({ x: 0, y: 0, width: 1200, height: 300 }, 400)
ok('a short screen: it fits, bottom and all', short.y + short.height <= 300, true)

/* ---------- a title, cut to its room ---------- */

ok('short: as it is', shortTitle('Fix Safari export'), 'Fix Safari export')
ok('long: cut, with an ellipsis', shortTitle('a'.repeat(80)), 'a'.repeat(59) + '…')
ok('one line', shortTitle('one\ntwo'), 'one two')

/* ---------- its key among the shortcuts' ---------- */

ok('a key to start', EDGE_DEFAULTS.promptKey, '⌃⇧Space')
ok('an old state file, without it: the key to start', edgePrefsIn({ open: 'touch', menuKey: '⌥8' }).promptKey, '⌃⇧Space')
ok('kept as set', edgePrefsIn({ promptKey: '⌃⌥⌘L' }).promptKey, '⌃⌥⌘L')
ok('none, kept as none', edgePrefsIn({ promptKey: '' }).promptKey, '')
ok('a key that types a character: the key to start', edgePrefsIn({ promptKey: '⌥Space' }).promptKey, '⌃⇧Space')
ok('no key at all: the key to start', edgePrefsIn({ promptKey: 'Q' }).promptKey, '⌃⇧Space')

const prefs = { menuKey: '⌥8', promptKey: '⌃⇧Space' }
ok('the menu wanting the prompt’s key: said whose it is', clashOf(prefs, [], '_menu', '⌃⇧Space', false)?.other, '_prompt')
ok('a shortcut wanting it: the same', clashOf(prefs, [], 'page:a.html', '⌃⇧Space', true)?.other, '_prompt')
ok('the prompt wanting its own key: no clash', clashOf(prefs, [], '_prompt', '⌃⇧Space', true), null)
ok('the prompt wanting the menu’s: whose it is', clashOf(prefs, [], '_prompt', '⌥8', true)?.other, '_menu')
ok('the prompt wanting a shortcut’s', clashOf(prefs, [{ id: 'note:b.md', key: '⌃⌥B' }], '_prompt', '⌃⌥B', true)?.other, 'note:b.md')
ok('the prompt wanting one the Mac keeps', clashOf(prefs, [], '_prompt', '⌘Space', true)?.kind, 'mac')
ok('the prompt wanting one of Lanes’ own', clashOf(prefs, [], '_prompt', '⌘K', true)?.kind, 'lanes')

ok(
  'handed to main: always anywhere, never a character, its key once',
  edgeKeysIn([
    { id: '_menu', title: 'Quick Menu', key: '⌥8', anywhere: false },
    { id: '_prompt', title: 'Quick Prompt', key: '⌃⇧Space', anywhere: false },
    { id: 'note:b.md', title: 'B', key: '⌃⇧Space', anywhere: true }
  ]),
  [
    { id: '_menu', title: 'Quick Menu', key: '⌥8', anywhere: false },
    { id: '_prompt', title: 'Quick Prompt', key: '⌃⇧Space', anywhere: true },
    { id: 'note:b.md', title: 'B', key: '', anywhere: false }
  ]
)
ok('handed a key that types a character: none', edgeKeysIn([{ id: '_prompt', title: 'Quick Prompt', key: '⌥P', anywhere: true }]), [
  { id: '_prompt', title: 'Quick Prompt', key: '', anywhere: false }
])

console.log(`quick-prompt: ${pass} passed, ${fail} failed`)
if (fail) process.exit(1)
