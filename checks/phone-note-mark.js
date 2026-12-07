// A NOTE STARTED ON THE IPHONE, marked in the rail.
//
// The phone's notes carry `source: iPhone` in their header (noteHead in
// src/shared/link.ts writes it), and the rail draws the same small phone a
// thread on the phone carries, on that note's row and on no other. Two notes
// are made in `notes/`: one with the phone's header, one that only says the
// words in its body. Passes when the phone note's row has the mark and says
// where it was started, the other row has none, and the list main sends says
// the same.
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const row = (path) => document.querySelector(`[data-rail-row="note"][data-rail-id="${CSS.escape(path)}"]`)
  const until = async (fn, ms) => {
    for (let t = 0; t < ms; t += 250) {
      if (fn()) return true
      await sleep(250)
    }
    return Boolean(fn())
  }
  const log = {}
  await sleep(2600)
  const stamp = Date.now().toString(36)
  const phone = await window.lanes.noteCreate(`From the phone ${stamp}`, 'notes')
  await window.lanes.noteWrite(
    phone.path,
    `---\ncreated: 2026-12-06T09:58\nsource: iPhone\ntags: [phone]\n---\n# From the phone ${stamp}\n\n*Sat, 6 Dec 2026, 09:58*\n\nBuy compost.\n`
  )
  const plain = await window.lanes.noteCreate(`From the Mac ${stamp}`, 'notes')
  await window.lanes.noteWrite(plain.path, `# From the Mac ${stamp}\n\nsource: iPhone, said in passing.\n`)
  // Written behind the window's back, as the phone's link writes: main tells the
  // window when the link writes (index.ts), and nobody tells it here, so a new
  // note made with ⌘N, which reloads the list, brings both in.
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', metaKey: true, bubbles: true }))
  log.phoneRow = await until(() => Boolean(row(phone.path)), 12000)
  log.marked = await until(() => Boolean(row(phone.path)?.querySelector('[data-phone]')), 12000)
  log.plainRow = await until(() => Boolean(row(plain.path)), 6000)
  log.plainUnmarked = log.plainRow && !row(plain.path).querySelector('[data-phone]')
  log.says = row(phone.path)?.getAttribute('title') ?? ''
  const list = (await window.lanes.notesList()) ?? []
  log.listSays = list.find((n) => n.path === phone.path)?.phone === true && !('phone' in (list.find((n) => n.path === plain.path) ?? {}))
  log.pass = log.marked && log.plainUnmarked && /iPhone/.test(log.says) && log.listSays
  return log
})()
