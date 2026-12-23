// A NOTE SHOWS THE PHOTOS, SOUNDS, FILMS AND FILES IT EMBEDS — in READ and in WRITE.
//
// The phone files a photo into a note as `![[2026-12-09 19.00.15 photo.jpg]]`,
// in `attachments/` beside it, often straight under a list item. READ drew it;
// WRITE, where a note is written in, showed the line as a link and no picture
// (red before: no `.cm-md-media-block` at all). And a picture written the
// markdown way — `![words](../assets/diagram.png)` — was "!" and a link in
// both; a film was a note that could not be found; a PDF too.
//
// Held here, in the media fixture (fixtures/media-vault), READ then WRITE:
//
// - every line that embeds a file draws it, the same eight blocks in both
//   views: the markdown picture from the note's folder up, `|240` 240 px wide,
//   one found by its name alone in a folder far away, two films (each with its
//   length read, so the file is served — in ranges, as a player reads it),
//   a PDF as a card, a picture on the web as a link (never loaded: the log says
//   nothing was fenced), and one that is nowhere, said quietly.
// - not one in a fence, and not one inside a line of words.
// - in WRITE each embed's line folds away with the caret elsewhere; a click on
//   the picture puts the caret on that line, which opens; a new line typed
//   draws its picture.
// - the phone's note: the photo under its list in both views, its recording a
//   player.
//
// Wants the media fixture (manifest.json). See checks/README.md.
;(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const key = (k, extra = {}) =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key: k, metaKey: true, bubbles: true, ...extra }))
  const pane = () => document.querySelector('[data-pane="1"]')
  const content = () => pane()?.querySelector('.cm-content')
  const openByName = async (name) => {
    key('k')
    await sleep(600)
    const box = document.querySelector('[data-palette-input]')
    if (!box) return false
    const setIn = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    setIn.call(box, name)
    box.dispatchEvent(new Event('input', { bubbles: true }))
    for (let i = 0; i < 40; i++) {
      const on = document.querySelector('.pal-row[data-pal-on="1"]')
      const t = on?.textContent.trim().toLowerCase() ?? ''
      if (t.includes(name.toLowerCase()) && !t.startsWith('+')) break
      await sleep(100)
    }
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await sleep(1500)
    return true
  }
  const until = async (test, ms = 6000) => {
    for (let t = 0; t < ms; t += 100) {
      if (test()) return true
      await sleep(100)
    }
    return test()
  }
  /** What the pane draws of the files the note embeds, in order. */
  const drawn = (scope) =>
    [...(scope?.querySelectorAll('.lanes-media') ?? [])].map((m) => {
      const img = m.querySelector('img')
      const film = m.querySelector('video')
      const sound = m.querySelector('audio')
      return {
        target: m.dataset.media,
        img: img ? { w: img.naturalWidth, shown: Math.round(img.getBoundingClientRect().width), local: img.src.startsWith('lanes-media:') } : null,
        film: film ? { secs: Number.isFinite(film.duration) ? Math.round(film.duration * 10) / 10 : null, err: film.error?.code ?? null } : null,
        sound: sound ? { local: sound.src.startsWith('lanes-media:') } : null,
        card: m.querySelector('[data-media-file]')?.dataset.mediaFile ?? null,
        web: Boolean(m.querySelector('[data-media-web]')),
        said: m.querySelector('.lanes-media-said')?.textContent ?? null
      }
    })
  const log = {}
  await sleep(1500)

  /* ---------- READ ---------- */
  await openByName('Everything embedded')
  if (content()) key('e')
  await until(() => drawn(pane()).filter((d) => d.img?.w > 0).length >= 3 && !content())
  await until(() => drawn(pane()).filter((d) => d.film?.secs > 0).length >= 2, 4000)
  const read = drawn(pane())
  log.read = read
  const shape = (ds) => ({
    count: ds.length,
    pictures: ds.filter((d) => d.img?.w > 0 && d.img.local).length,
    films: ds.filter((d) => d.film?.secs > 0).length,
    width240: ds.some((d) => d.target === 'diagram.png|240' || (d.target === 'diagram.png' && d.img?.shown === 240)),
    farAway: ds.some((d) => d.target === 'far-away.png' && d.img?.w === 400),
    pdfCard: ds.some((d) => d.card === 'journal/attachments/report.pdf'),
    web: ds.filter((d) => d.web).length,
    nowhere: ds.some((d) => /nowhere-at-all\.png/.test(d.said ?? ''))
  })
  log.readShape = shape(read)
  // The fence's line is code, shown as written; a picture inside a line of
  // words stays words and a link.
  const said = pane()?.innerText ?? ''
  log.fenceIsCode = said.includes('![[diagram.png]]')
  log.inlineIsLink = /see !this here/.test(said)
  log.saidTail = said.slice(-260)

  /* ---------- WRITE ---------- */
  key('e')
  await until(() => Boolean(content()))
  // The editor draws what is in view, so the note is read a screen at a time,
  // top to bottom, each block once — by the line above it.
  const sc = () => pane()?.querySelector('[data-find-scope]')
  const whole = async () => {
    const by = new Map()
    const folded = new Map()
    sc().scrollTop = 0
    for (let i = 0; i < 40; i++) {
      await sleep(700)
      for (const b of content().querySelectorAll('.cm-md-media-block')) {
        const line = b.previousElementSibling
        // Each embed in the fixture is written once, so its line is its name.
        const at = line?.textContent ?? `?${i}`
        const [d] = drawn(b)
        if (d && (!by.has(at) || (d.img?.w ?? 0) > (by.get(at).img?.w ?? 0) || (d.film?.secs ?? 0) > (by.get(at).film?.secs ?? 0))) by.set(at, d)
      }
      for (const l of content().querySelectorAll('.cm-line.cm-md-media')) folded.set(l.textContent, l.classList.contains('cm-md-media-off'))
      const s = sc()
      if (s.scrollTop + s.clientHeight >= s.scrollHeight - 2) break
      s.scrollTop += Math.max(200, s.clientHeight - 150)
    }
    return { drawn: [...by.values()], folded }
  }
  const w1 = await whole()
  log.write = w1.drawn
  log.writeShape = shape(w1.drawn)
  log.blocks = w1.drawn.length
  // With the caret elsewhere each embed's line is folded away: 8 of them.
  log.linesFolded = { folded: [...w1.folded.values()].filter(Boolean).length, all: w1.folded.size }
  // A click on a picture puts the caret on its line, and the line opens.
  sc().scrollTop = 0
  await sleep(400)
  const farOf = () => [...content().querySelectorAll('.lanes-media')].find((m) => m.dataset.media === 'far-away.png')
  for (let i = 0; i < 20 && !farOf(); i++) {
    sc().scrollTop += 200
    await sleep(300)
  }
  farOf()?.scrollIntoView({ block: 'center' })
  await sleep(500)
  farOf()?.querySelector('img')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  await sleep(500)
  const open = [...content().querySelectorAll('.cm-line.cm-md-media')].filter((l) => !l.classList.contains('cm-md-media-off'))
  log.opened = open.map((l) => l.textContent)
  log.clickOpensLine = open.length === 1 && open[0].textContent === '![[far-away.png]]'
  // A new line typed under it draws its picture: the phone's photo, by its name alone.
  document.execCommand('insertText', false, '\n![[2026-12-09 19.00.15 photo.jpg]]')
  await sleep(300)
  document.execCommand('insertText', false, '\n')
  await until(() => [...content().querySelectorAll('.lanes-media')].some((m) => m.dataset.media === '2026-12-09 19.00.15 photo.jpg' && m.querySelector('img')?.naturalWidth === 640))
  const typed = [...content().querySelectorAll('.cm-line.cm-md-media')].find((l) => l.textContent.includes('19.00.15'))
  log.typedDraws = [...content().querySelectorAll('.lanes-media')].some((m) => m.dataset.media === '2026-12-09 19.00.15 photo.jpg' && m.querySelector('img')?.naturalWidth === 640)
  // The caret moved on, so the line it was typed on folds too.
  log.typedFolds = Boolean(typed?.classList.contains('cm-md-media-off'))

  /* ---------- the phone's note ---------- */
  key('e')
  await sleep(800)
  await openByName('A talk at the library')
  if (content()) key('e')
  await until(() => drawn(pane()).some((d) => d.img?.w === 640) && !content())
  const phoneRead = drawn(pane())
  key('e')
  await until(() => Boolean(content()))
  await until(() => drawn(content()).some((d) => d.img?.w === 640))
  const phoneWrite = drawn(content())
  log.phone = { read: phoneRead, write: phoneWrite }
  const phoneOk = (ds) => ds.length === 2 && ds[0].img?.w === 640 && ds[1].sound?.local === true
  log.phoneRead = phoneOk(phoneRead)
  log.phoneWrite = phoneOk(phoneWrite)
  // The photo sits straight under the list's last item in WRITE, as in READ.
  const items = [...content().querySelectorAll('.cm-line')].map((l) => l.textContent)
  log.photoAfterList = items.findIndex((t) => t.includes('gardens')) === items.findIndex((t) => t.includes('photo.jpg')) - 1
  key('e')
  await sleep(600)

  const good = (s) =>
    s.count === 8 && s.pictures === 3 && s.films === 2 && s.width240 && s.farAway && s.pdfCard && s.web === 1 && s.nowhere
  log.pass =
    good(log.readShape) &&
    good(log.writeShape) &&
    log.fenceIsCode &&
    log.inlineIsLink &&
    log.blocks === 8 &&
    log.linesFolded.folded === 8 &&
    log.linesFolded.all === 8 &&
    log.clickOpensLine &&
    log.typedDraws &&
    log.typedFolds &&
    log.phoneRead &&
    log.phoneWrite &&
    log.photoAfterList
  return log
})()
