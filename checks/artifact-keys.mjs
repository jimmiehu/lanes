// THE WHOLE PANE, PAGE BY PAGE, AND THE WINDOW'S KEYS FROM INSIDE A PAGE —
// read off the pure rules in src/shared/artifacts.ts and the state patch guard.
//
//  - `fullIn(saved)`, the pages a state file says are drawn with the whole
//    pane: its list's strings, the last 64; a file from before each page kept
//    its own (`artifactFull: true`) taken to mean home's, and nothing else;
//    off, or with no home, none.
//  - `fullWith(list, path, on)`, one page put in — last, once — or taken out,
//    never more than 64, the list handed in left as it was.
//  - `windowKeyOf(e, typing)`, which of the window's chords a keydown typed in
//    a page is: ⌘K, ⌘O, ⌘T, ⇧⌘T, ⌘N, ⌘[, ⌘], ⌘1–⌘9, ⌥⌘1–⌥⌘9, ⌃⇥, ⌃⇧⇥ by key or
//    place — the caret in a field of the page or not; ⌥1, ⌥2, ⌥3, ⌥5, ⌥6 and ⌥⇥ by
//    the key's place whatever ⌥ made it type — and not with the caret in a
//    field of the page, where they type; ⌥4 and ⌥⌘M not (they have words of
//    their own); ⇧⌘K, ⇧⌘N, ⇧⌘[, ⇧⌥⌘1, ⌘W, a plain letter not.
//  - `starredPagesOf(marks, pages)`, the pages starred, in the order starred,
//    once each, and only those that are pages of the vault.
//  - `movePageStar(marks, pages, path, to)`, a starred page put in another
//    place among them, the threads and notes starred where they were;
//    `monogramsOf(titles)`, the strip's letters, one each while they differ
//    and two each where they do not; `shotRectOk`, the part of the window a
//    snapshot may be taken of.
//  - `windowKeyEvent(k)`, the keydown the window runs for each: read back by
//    `windowKeyOf` as the same chord.
//  - `readAgentMessage`, a `key` in the envelope: one of the chords, and
//    nothing else.
//  - `sanitizeStatePatch` keeps a list of paths as `fullArtifacts` and drops
//    anything else said there.
//
// Red before: there was no page-by-page list, and no key passed on; then
// (the tab keys round) ⌘T, ⇧⌘T and ⌘N were not among them; then (the pages
// round) ⌘O, ⌘[, ⌘] and ⌥⌘1–9 were not, and there was no `starredPagesOf`;
// then (the Pages bar) ⌥6 was not, and there was no order but the order
// starred, no letters and no snapshot.
//
//   node --experimental-strip-types checks/artifact-keys.mjs

let pass = 0
let fail = 0
const ok = (name, good, detail = '') => {
  if (good) pass += 1
  else {
    fail += 1
    console.log(`  FAIL ${name}${detail ? `\n       ${detail}` : ''}`)
  }
}
const j = (v) => JSON.stringify(v)
const same = (name, got, want) => ok(name, j(got) === j(want), `got  ${j(got)}\n       want ${j(want)}`)

let A = null
let G = null
try {
  A = await import('../src/shared/artifacts.ts')
  G = await import('../src/main/ipcGuard.ts')
} catch (err) {
  ok('src/shared/artifacts.ts and src/main/ipcGuard.ts are there to ask', false, String(err?.message ?? err).split('\n')[0])
}

if (A && G) {
  const { fullIn, fullWith, FULL_MAX, windowKeyOf, windowKeyEvent, readAgentMessage, WINDOW_KEYS } = A
  ok('fullIn, fullWith, windowKeyOf, windowKeyEvent are there', [fullIn, fullWith, windowKeyOf, windowKeyEvent].every((f) => typeof f === 'function'))

  /* ---------- page by page ---------- */

  same('a list of paths, read as it is', fullIn({ fullArtifacts: ['a.html', 'b/c.html'] }), ['a.html', 'b/c.html'])
  same('what in it is no path is passed over', fullIn({ fullArtifacts: ['a.html', 3, null, { p: 1 }, 'b.html'] }), ['a.html', 'b.html'])
  const many = Array.from({ length: 70 }, (_, i) => `p${i}.html`)
  same('the last 64 of a long one', fullIn({ fullArtifacts: many }), many.slice(-64))
  ok('64 is the most', FULL_MAX === 64)
  same('the one old switch, on: home’s page', fullIn({ artifactFull: true, homeArtifact: 'home.html' }), ['home.html'])
  same('the old switch on with no home: none', fullIn({ artifactFull: true, homeArtifact: null }), [])
  same('the old switch off: none', fullIn({ artifactFull: false, homeArtifact: 'home.html' }), [])
  same('a file that says nothing: none', fullIn({}), [])
  same('a list that is no list: none', fullIn({ fullArtifacts: 'a.html' }), [])

  const was = ['a.html', 'b.html']
  same('put in: last', fullWith(was, 'c.html', true), ['a.html', 'b.html', 'c.html'])
  same('put in again: once, and last', fullWith(was, 'a.html', true), ['b.html', 'a.html'])
  same('taken out', fullWith(was, 'a.html', false), ['b.html'])
  same('taken out when not in: as it was', fullWith(was, 'z.html', false), ['a.html', 'b.html'])
  same('the list handed in is left alone', was, ['a.html', 'b.html'])
  same('never more than 64', fullWith(many.slice(0, 64), 'new.html', true).length, 64)
  same('…the oldest going', fullWith(many.slice(0, 64), 'new.html', true)[0], 'p1.html')

  /* ---------- the window's keys ---------- */

  const k = (o) => ({ key: '', code: '', metaKey: false, altKey: false, ctrlKey: false, shiftKey: false, ...o })
  same('⌘K', windowKeyOf(k({ key: 'k', code: 'KeyK', metaKey: true }), false), 'mod+k')
  same('⌘K with the caret in a field of the page', windowKeyOf(k({ key: 'k', code: 'KeyK', metaKey: true }), true), 'mod+k')
  same('⌘K on another layout: by its place', windowKeyOf(k({ key: 'κ', code: 'KeyK', metaKey: true }), false), 'mod+k')
  same('⌘3: a tab', windowKeyOf(k({ key: '3', code: 'Digit3', metaKey: true }), false), 'mod+3')
  same('⌘9', windowKeyOf(k({ key: '9', code: 'Digit9', metaKey: true }), false), 'mod+9')
  same('⌃⇥', windowKeyOf(k({ key: 'Tab', code: 'Tab', ctrlKey: true }), true), 'ctrl+tab')
  same('⌃⇧⇥', windowKeyOf(k({ key: 'Tab', code: 'Tab', ctrlKey: true, shiftKey: true }), false), 'ctrl+shift+tab')
  same('⌥3, typing £', windowKeyOf(k({ key: '£', code: 'Digit3', altKey: true }), false), 'alt+3')
  same('⌥3, typing #', windowKeyOf(k({ key: '#', code: 'Digit3', altKey: true }), false), 'alt+3')
  same('⌥1', windowKeyOf(k({ key: '¡', code: 'Digit1', altKey: true }), false), 'alt+1')
  same('⌥2', windowKeyOf(k({ key: '™', code: 'Digit2', altKey: true }), false), 'alt+2')
  same('⌥5', windowKeyOf(k({ key: '∞', code: 'Digit5', altKey: true }), false), 'alt+5')
  same('⌥6: the Pages bar', windowKeyOf(k({ key: '§', code: 'Digit6', altKey: true }), false), 'alt+6')
  same('⌥7: a plugin’s section', windowKeyOf(k({ key: '¶', code: 'Digit7', altKey: true }), false), 'alt+7')
  same('⌥9: a plugin’s section', windowKeyOf(k({ key: 'ª', code: 'Digit9', altKey: true }), false), 'alt+9')
  same('⌥6 in a field of the page: the page’s, to type', windowKeyOf(k({ key: '§', code: 'Digit6', altKey: true }), true), null)
  same('⌥⇥', windowKeyOf(k({ key: 'Tab', code: 'Tab', altKey: true }), false), 'alt+tab')
  same('⌥3 in a field of the page: the page’s, to type', windowKeyOf(k({ key: '£', code: 'Digit3', altKey: true }), true), null)
  same('⌥4: a word of its own', windowKeyOf(k({ key: '¢', code: 'Digit4', altKey: true }), false), null)
  same('⌥⌘M: a word of its own', windowKeyOf(k({ key: 'µ', code: 'KeyM', altKey: true, metaKey: true }), false), null)
  same('⇧⌘K: not', windowKeyOf(k({ key: 'K', code: 'KeyK', metaKey: true, shiftKey: true }), false), null)
  same('⌘T: a new tab', windowKeyOf(k({ key: 't', code: 'KeyT', metaKey: true }), false), 'mod+t')
  same('⌘T with the caret in a field of the page', windowKeyOf(k({ key: 't', code: 'KeyT', metaKey: true }), true), 'mod+t')
  same('⌘T on another layout: by its place', windowKeyOf(k({ key: 'τ', code: 'KeyT', metaKey: true }), false), 'mod+t')
  same('⇧⌘T: the tab just closed', windowKeyOf(k({ key: 'T', code: 'KeyT', metaKey: true, shiftKey: true }), false), 'mod+shift+t')
  same('⌘N: a new note', windowKeyOf(k({ key: 'n', code: 'KeyN', metaKey: true }), true), 'mod+n')
  same('⇧⌘N: not', windowKeyOf(k({ key: 'N', code: 'KeyN', metaKey: true, shiftKey: true }), false), null)
  same('⌥⌘T: not', windowKeyOf(k({ key: '†', code: 'KeyT', metaKey: true, altKey: true }), false), null)
  same('⌘W: the menu’s, not', windowKeyOf(k({ key: 'w', code: 'KeyW', metaKey: true }), false), null)
  same('a letter: not', windowKeyOf(k({ key: 'k', code: 'KeyK' }), false), null)
  same('⌥⌘3: the third page starred', windowKeyOf(k({ key: '3', code: 'Digit3', altKey: true, metaKey: true }), false), 'mod+alt+3')
  same('⌥⌘1 with the caret in a field of the page', windowKeyOf(k({ key: '¡', code: 'Digit1', altKey: true, metaKey: true }), true), 'mod+alt+1')
  same('⇧⌥⌘1: not', windowKeyOf(k({ key: '⁄', code: 'Digit1', altKey: true, metaKey: true, shiftKey: true }), false), null)
  same('⌘O: the pages', windowKeyOf(k({ key: 'o', code: 'KeyO', metaKey: true }), true), 'mod+o')
  same('⌘[: back', windowKeyOf(k({ key: '[', code: 'BracketLeft', metaKey: true }), false), 'mod+[')
  same('⌘]: forward, by its place', windowKeyOf(k({ key: '+', code: 'BracketRight', metaKey: true }), false), 'mod+]')
  same('⇧⌘[: not', windowKeyOf(k({ key: '{', code: 'BracketLeft', metaKey: true, shiftKey: true }), false), null)
  same('⇥ alone: not', windowKeyOf(k({ key: 'Tab', code: 'Tab' }), false), null)

  for (const key of WINDOW_KEYS) {
    const e = windowKeyEvent(key)
    same(`${key}: the keydown the window runs reads back as it`, windowKeyOf(k(e), false), key)
    ok(`${key}: one that bubbles and can be stopped`, e.bubbles === true && e.cancelable === true)
  }

  /* ---------- the pages starred ---------- */

  const { starredPagesOf, STARRED_KEYS } = A
  ok('starredPagesOf is there, and nine have keys', typeof starredPagesOf === 'function' && STARRED_KEYS === 9)
  if (typeof starredPagesOf === 'function') {
    const pages = new Set(['a.html', 'b/c.html', 'd.html'])
    same('in the order starred, pages only', starredPagesOf(['d.html', 'note.md', 'a.html', 'sess-1'], pages), ['d.html', 'a.html'])
    same('a page starred twice: once', starredPagesOf(['a.html', 'a.html'], pages), ['a.html'])
    same('a page gone from the vault: no row', starredPagesOf(['gone.html', 'b/c.html'], pages), ['b/c.html'])
    same('nothing starred: none', starredPagesOf([], pages), [])
  }

  /* ---------- the Pages bar: their order, their letters, their snapshots ---------- */

  const { movePageStar, monogramsOf, shotRectOk } = A
  ok('movePageStar, monogramsOf and shotRectOk are there', [movePageStar, monogramsOf, shotRectOk].every((f) => typeof f === 'function'))
  if (typeof movePageStar === 'function') {
    const pages = new Set(['a.html', 'b.html', 'c.html'])
    const marks = ['a.html', 'note.md', 'b.html', 'sess-1', 'c.html']
    same('the last page first: the others after it, threads and notes where they were', movePageStar(marks, pages, 'c.html', 0), ['c.html', 'note.md', 'a.html', 'sess-1', 'b.html'])
    same('the first page down one', movePageStar(marks, pages, 'a.html', 1), ['b.html', 'note.md', 'a.html', 'sess-1', 'c.html'])
    same('to a place past the end: last', movePageStar(marks, pages, 'a.html', 9), ['b.html', 'note.md', 'c.html', 'sess-1', 'a.html'])
    same('to a place before the first: first', movePageStar(marks, pages, 'b.html', -3), ['b.html', 'note.md', 'a.html', 'sess-1', 'c.html'])
    same('to where it is: as it was', movePageStar(marks, pages, 'b.html', 1), marks)
    same('a page not starred: as it was', movePageStar(marks, new Set([...pages, 'z.html']), 'z.html', 0), marks)
    same('a page starred twice: its first place, once', movePageStar(['a.html', 'b.html', 'a.html'], pages, 'b.html', 0), ['b.html', 'a.html'])
    same('a page gone from the vault keeps its place in the stars', movePageStar(['gone.html', 'a.html', 'b.html'], pages, 'b.html', 0), ['gone.html', 'b.html', 'a.html'])
    same('the list handed in is left alone', marks, ['a.html', 'note.md', 'b.html', 'sess-1', 'c.html'])
  }
  if (typeof monogramsOf === 'function') {
    same('one letter each, while they differ', monogramsOf(['Garden — bed plan', 'Next day', 'reading-list.html']), ['G', 'N', 'R'])
    same('two each where two share one', monogramsOf(['Garden — bed plan', 'Next day', 'November budget']), ['GB', 'ND', 'NB'])
    same('a one-word title: its first two letters', monogramsOf(['Notes', 'Next day']), ['No', 'ND'])
    same('a title with nothing to read: a dot', monogramsOf(['—']), ['·'])
    same('letters of any language', monogramsOf(['Übersicht', 'Ölstand']), ['Ü', 'Ö'])
  }
  if (typeof shotRectOk === 'function') {
    ok('a rectangle inside the window', shotRectOk({ x: 10, y: 20, w: 400, h: 300 }, 1400, 900))
    ok('the whole window', shotRectOk({ x: 0, y: 0, w: 1400, h: 900 }, 1400, 900))
    ok('not past its edge', !shotRectOk({ x: 1100, y: 0, w: 400, h: 300 }, 1400, 900))
    ok('not less than 40 a side', !shotRectOk({ x: 0, y: 0, w: 39, h: 300 }, 1400, 900))
    ok('not from before its corner', !shotRectOk({ x: -5, y: 0, w: 100, h: 100 }, 1400, 900))
    ok('whole pixels only', !shotRectOk({ x: 0.5, y: 0, w: 100, h: 100 }, 1400, 900))
    ok('not a rectangle of words', !shotRectOk({ x: '0', y: 0, w: 100, h: 100 }, 1400, 900))
    ok('not nothing', !shotRectOk(null, 1400, 900))
  }

  /* ---------- in the envelope ---------- */

  same('a key, read', readAgentMessage({ lanes: 1, type: 'key', key: 'mod+k' }), { type: 'key', key: 'mod+k' })
  same('a key that is none of the window’s: none', readAgentMessage({ lanes: 1, type: 'key', key: 'mod+w' }), null)
  same('⌘T, read', readAgentMessage({ lanes: 1, type: 'key', key: 'mod+t' }), { type: 'key', key: 'mod+t' })
  same('a key that is no string: none', readAgentMessage({ lanes: 1, type: 'key', key: 3 }), null)
  same('a key outside the envelope: none', readAgentMessage({ type: 'key', key: 'mod+k' }), null)

  /* ---------- through the state patch ---------- */

  same('a list of paths goes through', G.sanitizeStatePatch({ fullArtifacts: ['a.html'] }), { fullArtifacts: ['a.html'] })
  same('a list with a number in it does not', G.sanitizeStatePatch({ fullArtifacts: ['a.html', 3] }), {})
  same('a switch where the list goes does not', G.sanitizeStatePatch({ fullArtifacts: true }), {})
}

console.log(`artifact-keys: ${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
