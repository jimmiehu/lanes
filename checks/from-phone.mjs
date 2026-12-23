// THREADS STARTED ON THE IPHONE, OFFERED ON THE MAC UNTIL OPENED THERE.
//
// The rules of the list main keeps (src/shared/fromPhone.ts): a thread the
// phone starts goes on it once, newest first; opened here or let go, it comes
// off; after two weeks it goes by itself, and it holds the newest twelve. What
// the card offers is each one the rail knows, by the rail's name for it. And
// the idle clock's rule for "you are back": past three minutes of nothing,
// then a touch.
//
// Red before: there was no src/shared/fromPhone.ts.
//
//   node --experimental-strip-types checks/from-phone.mjs
import {
  addStarted,
  AWAY_S,
  cameBack,
  dropStarted,
  FROM_PHONE_DAYS,
  FROM_PHONE_MAX,
  FROM_PHONE_UNSWEPT_MS,
  keptStarted,
  offersOf,
  readStarted
} from '../src/shared/fromPhone.ts'

let pass = 0
let fail = 0
const ok = (name, got, want) => {
  if (JSON.stringify(got) === JSON.stringify(want)) pass += 1
  else {
    fail += 1
    console.log(`  FAIL ${name}\n       got  ${JSON.stringify(got)}\n       want ${JSON.stringify(want)}`)
  }
}

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const NOW = Date.UTC(2026, 11, 11, 9, 30)
const MIN = 60_000
const DAY = 24 * 60 * MIN

/* ---------- the list ---------- */
let l = addStarted([], id(1), NOW - 30 * MIN)
l = addStarted(l, id(2), NOW - 10 * MIN)
ok('two threads, newest first', l.map((x) => x.id), [id(2), id(1)])
ok('the same thread again is kept once', addStarted(l, id(1), NOW).map((x) => x.id), [id(2), id(1)])
ok('the same thread again keeps when it started', addStarted(l, id(1), NOW).find((x) => x.id === id(1)).at, NOW - 30 * MIN)
ok('no id that is not a session id', addStarted(l, '../x', NOW).length, 2)
ok(
  'its words: the first line, sixty characters at most',
  addStarted([], id(3), NOW, '  Plan the allotment for next spring, the beds by the shed and the new fence\nand more').at(0).words,
  'Plan the allotment for next spring, the beds by the shed and'
)
ok('no words, none kept', 'words' in addStarted([], id(3), NOW, '   ')[0], false)

ok('opened here: off the list', dropStarted(l, [id(1)]).map((x) => x.id), [id(2)])
ok('opened one not on it: the same list back', dropStarted(l, [id(9)]) === l, true)
ok('let go of all', dropStarted(l, [id(1), id(2)]), [])

const old = [
  { id: id(1), at: NOW - (FROM_PHONE_DAYS * DAY + MIN) },
  { id: id(2), at: NOW - (FROM_PHONE_DAYS * DAY - MIN) }
]
ok('two weeks and a minute: gone', keptStarted(old, NOW).map((x) => x.id), [id(2)])
const many = Array.from({ length: 20 }, (_, i) => ({ id: id(i + 1), at: NOW - i * MIN }))
ok('the newest twelve', keptStarted(many, NOW).map((x) => x.id), many.slice(0, FROM_PHONE_MAX).map((x) => x.id))
ok('a new one past twelve pushes the oldest out', addStarted(keptStarted(many, NOW), id(99), NOW + MIN)[0].id, id(99))
ok('…and still twelve', addStarted(keptStarted(many, NOW), id(99), NOW + MIN).length, FROM_PHONE_MAX)

/* ---------- the file ---------- */
ok('a file that is not a list', readStarted({ id: id(1) }), [])
ok('nothing in the file', readStarted(null), [])
ok(
  'one bad entry drops itself, not the rest',
  readStarted([{ id: id(1), at: 5 }, { id: 'nope', at: 6 }, { id: id(2) }, { id: id(3), at: 'x' }, null, { id: id(4), at: 7 }]),
  [
    { id: id(1), at: 5 },
    { id: id(4), at: 7 }
  ]
)
ok('the same id twice in the file: once', readStarted([{ id: id(1), at: 5 }, { id: id(1), at: 9 }]).length, 1)
ok('words in the file are kept, cut to a line', readStarted([{ id: id(1), at: 5, words: 'Buy compost\nand seeds' }]), [{ id: id(1), at: 5, words: 'Buy compost' }])
ok('words that are not words are dropped, the entry kept', readStarted([{ id: id(1), at: 5, words: 42 }]), [{ id: id(1), at: 5 }])

/* ---------- what the card offers ---------- */
const rail = [
  { id: id(1), root: id(1), title: 'Plan the allotment' },
  { id: id(2), root: id(2), title: 'Bike light order' },
  // A path of the bike thread: the rail's row is the family's.
  { id: id(5), root: id(2), title: 'Bike light, cheaper' }
]
ok(
  'each one the rail knows, by its name, newest first',
  offersOf(
    [
      { id: id(1), at: NOW - 30 * MIN },
      { id: id(2), at: NOW - 10 * MIN }
    ],
    rail,
    NOW
  ),
  [
    { id: id(2), at: NOW - 10 * MIN, title: 'Bike light order' },
    { id: id(1), at: NOW - 30 * MIN, title: 'Plan the allotment' }
  ]
)
ok(
  'one the rail has not swept in yet: by its words',
  offersOf([{ id: id(7), at: NOW - MIN, words: 'Buy compost' }], rail, NOW),
  [{ id: id(7), at: NOW - MIN, title: 'Buy compost' }]
)
ok(
  'not swept in after ten minutes: gone, not offered',
  offersOf([{ id: id(7), at: NOW - FROM_PHONE_UNSWEPT_MS - MIN, words: 'Buy compost' }], rail, NOW),
  []
)
ok('not in the rail and no words: not offered', offersOf([{ id: id(7), at: NOW }], rail, NOW), [])
ok(
  'in the rail: by the rail\'s name, not its words',
  offersOf([{ id: id(1), at: NOW, words: 'plan allotment pls' }], rail, NOW).map((o) => o.title),
  ['Plan the allotment']
)
ok('a path offers its family once', offersOf([{ id: id(5), at: NOW }, { id: id(2), at: NOW - MIN }], rail, NOW).map((o) => o.id), [id(2)])

/* ---------- back at the Mac ---------- */
ok('three minutes of nothing, then a key: back', cameBack(AWAY_S, 2), true)
ok('ten minutes of nothing, then the pointer: back', cameBack(600, 0), true)
ok('a minute of nothing, then a key: not away', cameBack(60, 1), false)
ok('still away: not back', cameBack(AWAY_S, AWAY_S + 15), false)
ok('busy all along: not back', cameBack(0, 0), false)

console.log(`${pass} pass, ${fail} fail`)
process.exit(fail ? 1 : 0)
