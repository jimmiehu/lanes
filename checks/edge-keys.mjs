// The quick menu at the right edge, its rules without a window: how a keydown
// becomes a chord, which chords can be a shortcut's key, which type a
// character (and so are no menu accelerator and cannot work anywhere), what
// a chord is to electron, what a key wanted would clash with, how shortcuts
// move and take keys from each other, the column before it was ever changed,
// and how a state file's prefs and the list handed to main are read.
//
// Red before: no src/shared/edge.ts.
//
// A pure module, so node rather than a running app:
//   node --experimental-strip-types checks/edge-keys.mjs
import {
  comboOf,
  parseCombo,
  partsOf,
  keyAllowed,
  typesCharacter,
  acceleratorOf,
  spokenOf,
  isEdgeId,
  clashOf,
  withKey,
  movedPin,
  steppedPin,
  defaultPins,
  edgePrefsIn,
  edgeKeysIn,
  EDGE_DEFAULTS,
  MAX_PINS
} from '../src/shared/edge.ts'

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
const ev = (code, mods = '') => ({
  code,
  ctrlKey: mods.includes('⌃'),
  altKey: mods.includes('⌥'),
  shiftKey: mods.includes('⇧'),
  metaKey: mods.includes('⌘')
})

/* ---------- a keydown as a chord ---------- */

ok('⌃⌥ and T, by the physical key', comboOf(ev('KeyT', '⌘⌥⌃')), '⌃⌥⌘T')
ok('⌥8 is ⌥8, whatever character it types', comboOf(ev('Digit8', '⌥')), '⌥8')
ok('an F-key alone', comboOf(ev('F5')), 'F5')
ok('arrows by their arrows', comboOf(ev('ArrowUp', '⌥')), '⌥↑')
ok('a modifier alone is no chord', comboOf(ev('ShiftLeft', '⇧')), null)
ok('nor a key no shortcut takes', comboOf(ev('Enter', '⌘')), null)

ok('a chord taken apart', parseCombo('⌃⌥O'), { mods: '⌃⌥', key: 'O' })
ok('modifiers out of order: no chord', parseCombo('⌥⌃O'), null)
ok('a modifier twice: no chord', parseCombo('⌥⌥O'), null)
ok('no key: no chord', parseCombo('⌘'), null)
ok('not a string: no chord', parseCombo(42), null)
ok('drawn as keycaps', partsOf('⇧⌘Space'), ['⇧', '⌘', 'Space'])
ok('nothing drawn for nothing', partsOf(''), [])

/* ---------- which chords can be keys ---------- */

ok('⌃⌥O can be a key', keyAllowed('⌃⌥O'), true)
ok('⌥8 can', keyAllowed('⌥8'), true)
ok('⌘J can', keyAllowed('⌘J'), true)
ok('F6 alone can', keyAllowed('F6'), true)
ok('a letter alone cannot', keyAllowed('J'), false)
ok('nor ⇧ and a letter', keyAllowed('⇧J'), false)

ok('⌥8 types a character', typesCharacter('⌥8'), true)
ok('⌥⇧T does too', typesCharacter('⌥⇧T'), true)
ok('⌃⌥O does not', typesCharacter('⌃⌥O'), false)
ok('⌥⌘1 does not', typesCharacter('⌥⌘1'), false)
ok('⌥F5 does not', typesCharacter('⌥F5'), false)

ok('to electron', acceleratorOf('⌃⌥⇧⌘T'), 'Control+Alt+Shift+Command+T')
ok('arrows to electron', acceleratorOf('⌥⌘↑'), 'Alt+Command+Up')
ok('⌘ elsewhere is Super', acceleratorOf('⌘J', false), 'Super+J')
ok('a chord that types a character is no accelerator', acceleratorOf('⌥6'), null)
ok('said out loud', spokenOf('⌃⌥O'), 'Control Option O')

/* ---------- addresses ---------- */

ok('a page in the vault', isEdgeId('page:journal/board.html'), true)
ok('a note', isEdgeId('note:Inbox/idea.md'), true)
ok('a plugin section', isEdgeId('plugin:next/today'), true)
ok('an action this build has', isEdgeId('action:thread'), true)
ok('an action it does not', isEdgeId('action:format-disk'), false)
ok('no climbing out of the vault', isEdgeId('page:../secret.html'), false)
ok('nor from the root', isEdgeId('note:/etc/hosts'), false)
ok('a kind it does not know', isEdgeId('file:a.md'), false)
ok('nothing after the kind', isEdgeId('page:'), false)

/* ---------- clashes ---------- */

const prefs = { menuKey: '⌥8' }
const pins = [{ id: 'page:a.html', key: '⌃⌥A' }, { id: 'note:b.md' }]
ok('free: no clash', clashOf(prefs, pins, 'note:b.md', '⌃⌥B', false), null)
ok('another shortcut has it', clashOf(prefs, pins, 'note:b.md', '⌃⌥A', false)?.other, 'page:a.html')
ok('its own key again: no clash', clashOf(prefs, pins, 'page:a.html', '⌃⌥A', false), null)
ok('the menu has it', clashOf(prefs, pins, 'note:b.md', '⌥8', false)?.other, '_menu')
ok('the menu wanting its own: no clash', clashOf(prefs, pins, '_menu', '⌥8', false), null)
ok('⌘K is Lanes’ search', clashOf(prefs, pins, 'note:b.md', '⌘K', false)?.kind, 'lanes')
ok('⌥6 is Lanes’ Pages bar', clashOf(prefs, pins, 'note:b.md', '⌥6', false)?.text, 'opens the Pages bar')
ok('a plugin’s section key counts as Lanes’', clashOf(prefs, pins, 'note:b.md', '⌃⌥N', false, [{ combo: '⌃⌥N', what: 'x' }])?.kind, 'lanes')
ok('⌃⌘Space is the Mac’s only anywhere', clashOf(prefs, pins, 'note:b.md', '⌃⌘Space', true)?.kind, 'mac')
ok('…not in Lanes', clashOf(prefs, pins, 'note:b.md', '⌃⌘Space', false), null)

/* ---------- moving and keys ---------- */

const three = [{ id: 'a:x' }, { id: 'b:x', key: '⌃⌥B', anywhere: true }, { id: 'c:x' }]
ok('a key given', withKey(three, 'a:x', '⌃⌥A')[0], { id: 'a:x', key: '⌃⌥A' })
ok('a key moved here: taken from the other, globe and all', withKey(three, 'c:x', '⌃⌥B').map((p) => p.key ?? null), [null, null, '⌃⌥B'])
ok('…the other kept no globe', withKey(three, 'c:x', '⌃⌥B')[1], { id: 'b:x' })
ok('a key taken off takes the globe with it', withKey(three, 'b:x', null)[1], { id: 'b:x' })
ok('dragged before another', movedPin(three, 'c:x', 'a:x').map((p) => p.id), ['c:x', 'a:x', 'b:x'])
ok('dragged to the end', movedPin(three, 'a:x', null).map((p) => p.id), ['b:x', 'c:x', 'a:x'])
ok('onto itself: as it was', movedPin(three, 'b:x', 'b:x').map((p) => p.id), ['a:x', 'b:x', 'c:x'])
ok('one up', steppedPin(three, 'b:x', -1).map((p) => p.id), ['b:x', 'a:x', 'c:x'])
ok('the first up: as it was', steppedPin(three, 'a:x', -1).map((p) => p.id), ['a:x', 'b:x', 'c:x'])
ok('nothing changed in place', three[0], { id: 'a:x' })

/* ---------- the column before it was changed ---------- */

ok(
  'sections, home, starred pages (six), starred notes (two), a new thread',
  defaultPins({
    sections: ['next/today'],
    home: 'home.html',
    pages: ['p1.html', 'p2.html', 'p3.html', 'p4.html', 'p5.html', 'p6.html', 'p7.html'],
    notes: ['n1.md', 'n2.md', 'n3.md']
  }).map((p) => p.id),
  [
    'plugin:next/today',
    'page:home.html',
    'page:p1.html',
    'page:p2.html',
    'page:p3.html',
    'page:p4.html',
    'page:p5.html',
    'page:p6.html',
    'note:n1.md',
    'note:n2.md',
    'action:thread'
  ]
)
ok(
  'home starred too: once',
  defaultPins({ sections: [], home: 'p1.html', pages: ['p1.html'], notes: [] }).map((p) => p.id),
  ['page:p1.html', 'action:thread']
)

/* ---------- read from a state file ---------- */

ok('nothing there: the defaults', edgePrefsIn(undefined), EDGE_DEFAULTS)
ok('one wrong value keeps the rest', edgePrefsIn({ open: 'sideways', names: 'always' }), { ...EDGE_DEFAULTS, names: 'always' })
ok('no menu key, kept as none', edgePrefsIn({ menuKey: '' }).menuKey, '')
ok('a menu key that is no key: the default', edgePrefsIn({ menuKey: 'Q' }).menuKey, '⌥8')
const read = edgePrefsIn({
  pins: [
    { id: 'page:a.html', key: '⌃⌥A', anywhere: true },
    { id: 'page:a.html' },
    { id: 'page:../b.html' },
    { id: 'note:c.md', key: '⌃⌥A' },
    { id: 'note:d.md', key: '⌥D', anywhere: true },
    'junk'
  ]
}).pins
ok(
  'pins: each once, no climbing out, each key once, no anywhere for a key that types',
  read,
  [{ id: 'page:a.html', key: '⌃⌥A', anywhere: true }, { id: 'note:c.md' }, { id: 'note:d.md', key: '⌥D' }]
)
ok('no more than the most', edgePrefsIn({ pins: Array.from({ length: 40 }, (_, i) => ({ id: `note:${i}.md` })) }).pins.length, MAX_PINS)

/* ---------- the list handed to main ---------- */

ok(
  'checked: known addresses, keys once, anywhere only for a key that can',
  edgeKeysIn([
    { id: '_menu', title: 'Quick menu', key: '⌥8', anywhere: true },
    { id: 'page:a.html', title: 'A', key: '⌃⌥A', anywhere: true },
    { id: 'note:b.md', title: 'B', key: '⌃⌥A', anywhere: false },
    { id: 'shell:rm', title: 'C', key: '⌃⌥C', anywhere: true },
    { id: 'note:d.md', title: 'D', key: 'D', anywhere: false }
  ]),
  [
    { id: '_menu', title: 'Quick menu', key: '⌥8', anywhere: false },
    { id: 'page:a.html', title: 'A', key: '⌃⌥A', anywhere: true },
    { id: 'note:b.md', title: 'B', key: '', anywhere: false },
    { id: 'note:d.md', title: 'D', key: '', anywhere: false }
  ]
)
ok('not a list: nothing', edgeKeysIn({ id: '_menu' }), [])
ok('titles cut', edgeKeysIn([{ id: '_edit', title: 'x'.repeat(500), key: '' }])[0].title.length, 120)

console.log(`edge-keys: ${pass} passed, ${fail} failed`)
if (fail) process.exit(1)
