// LINKS ARE DRAWN IN THE HIGHLIGHT'S COLOUR, OR AS SETTINGS PICKS.
//
// A link in a note or a reply was ink with a grey rule under it, the same ink
// as every word round it, and hard to find in a page. Now it wears the
// highlight colour picked in Settings: its own ink of that hue, deep enough to
// be read (`--hl-ink`), over a rule of the same hue. Settings (⌘,) has a
// Links row under the highlight: INK brings back the look links had, MARKER
// draws ink words on a low band of the highlight itself.
//
// Held over a seeded note with a note link and a web link: in READ both are in
// the yellow highlight's ink (a fresh state's), and in WRITE the same; Settings
// offers ink, colour and marker with colour picked, and its sample wears it;
// the Green swatch turns the links green; MARKER puts them back in ink on a
// band of the highlight, kept in the state file; INK takes the band and the
// attribute away; and in the dark, colour is the phone app's amber whatever the
// highlight, and the marker still the dark theme's own highlight.
//
// Red at the commit before: links in ink, no Links row.
//
// Seeds its own note. Wants a throwaway vault and a fresh state directory.
;(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const key = (k, extra = {}) =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key: k, metaKey: true, bubbles: true, ...extra }))
  const click = (el) => el && el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  const notePane = () => document.querySelector('[data-pane="1"]')
  /** A token as the browser resolves it, as a computed colour comes back. */
  const token = (name) => {
    const probe = document.createElement('span')
    probe.style.color = `var(${name})`
    document.body.appendChild(probe)
    const c = getComputedStyle(probe).color
    probe.remove()
    return c
  }
  const ink = (el) => (el ? getComputedStyle(el).color : null)
  const band = (el) => (el ? getComputedStyle(el).backgroundImage : null)
  const rule = (el) => (el ? getComputedStyle(el).textDecorationColor : null)
  const wiki = () => notePane()?.querySelector('[data-wiki]') ?? null
  const web = () => notePane()?.querySelector('a.lanes-link') ?? null
  const log = {}
  await sleep(2400)

  const stamp = Date.now().toString(36)
  const TITLE = `Links ${stamp}`
  const made = await window.lanes.noteCreate(TITLE, 'notes')
  await window.lanes.noteWrite(
    made.path,
    `# ${TITLE}\n\nAsk [[grace-hopper]] about the beds, and read [the allotment rules](https://example.com/allotment) first.\n`
  )
  key('k')
  await sleep(600)
  const box = document.querySelector('[data-palette-input]')
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(box, TITLE)
  box.dispatchEvent(new Event('input', { bubbles: true }))
  for (let i = 0; i < 60; i++) {
    const row = (document.querySelector('.pal-row[data-pal-on="1"]')?.textContent ?? '').trim()
    if (row.includes(TITLE) && !row.startsWith('+')) break
    await sleep(100)
  }
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  for (let i = 0; i < 40 && !/about the beds/.test(notePane()?.innerText ?? ''); i++) await sleep(150)
  await sleep(400)

  /* ---------- READ, a fresh state: the highlight's colour ---------- */

  log.ink = token('--ink')
  log.yellowInk = token('--hl-ink-yellow')
  log.rootSaysColour = document.documentElement.dataset.links === 'colour'
  log.found = Boolean(wiki()) && Boolean(web())
  log.wikiInk = ink(wiki())
  log.webInk = ink(web())
  log.readInYellow = log.wikiInk === log.yellowInk && log.webInk === log.yellowInk && log.yellowInk !== log.ink
  log.colourRule = rule(wiki())
  // The words round a link keep their ink.
  const para = wiki()?.parentElement
  log.wordsKeepInk = Boolean(para) && ink(para) !== log.yellowInk

  /* ---------- WRITE ---------- */

  key('e')
  for (let i = 0; i < 30 && !notePane()?.querySelector('.cm-content'); i++) await sleep(100)
  await sleep(600)
  const ed = notePane()?.querySelector('.cm-content')
  const edLinks = [...(ed?.querySelectorAll('.cm-md-wiki, .cm-md-link') ?? [])]
  log.writeLinks = edLinks.map((e) => e.textContent)
  log.writeInYellow = edLinks.length >= 2 && edLinks.every((e) => ink(e) === log.yellowInk)
  key('e')
  for (let i = 0; i < 30 && !wiki(); i++) await sleep(100)
  await sleep(500)

  /* ---------- Settings: the look ---------- */

  key(',')
  await sleep(500)
  const picks = [...document.querySelectorAll('[data-links-pick]')].map((s) => s.dataset.linksPick)
  log.picks = picks
  log.offersLooks = picks.join() === 'ink,colour,marker'
  log.colourPicked = document.querySelector('[data-links-pick="colour"]')?.dataset.on === '1'
  log.sampleInYellow = ink(document.querySelector('[data-links-sample]')) === log.yellowInk

  // Another highlight, and the links follow it.
  click(document.querySelector('[data-hl-pick="green"]'))
  await sleep(600)
  log.greenInk = token('--hl-ink-green')
  log.readNowGreen = ink(wiki()) === log.greenInk && ink(web()) === log.greenInk && log.greenInk !== log.yellowInk

  // The marker: ink words on a band of the highlight.
  click(document.querySelector('[data-links-pick="marker"]'))
  await sleep(600)
  log.rootSaysMarker = document.documentElement.dataset.links === 'marker'
  log.markerBand = band(wiki())
  log.markerInInk = ink(wiki()) === log.ink && ink(web()) === log.ink
  log.markerHasBand = /linear-gradient/.test(log.markerBand ?? '') && /linear-gradient/.test(band(web()) ?? '')
  log.keptMarker = (await window.lanes.bootstrap()).state.links === 'marker'

  // Ink: the look links always had.
  click(document.querySelector('[data-links-pick="ink"]'))
  await sleep(600)
  log.rootPlain = !('links' in document.documentElement.dataset)
  log.inkInInk = ink(wiki()) === log.ink && ink(web()) === log.ink
  log.inkNoBand = band(wiki()) === 'none' && band(web()) === 'none'
  log.inkRuleGrey = rule(wiki()) !== log.colourRule
  log.keptInk = (await window.lanes.bootstrap()).state.links === 'ink'

  click(document.querySelector('[data-links-pick="colour"]'))
  await sleep(600)
  key(',')
  await sleep(300)

  /* ---------- the dark ---------- */

  const chip = () => document.querySelector('[title^="Appearance:"]')
  for (let i = 0; i < 3 && document.documentElement.dataset.theme !== 'dark'; i++) {
    click(chip())
    await sleep(500)
  }
  log.dark = document.documentElement.dataset.theme === 'dark'
  log.amber = token('--linkAmber')
  log.darkInk = ink(wiki())
  log.darkAmber = log.dark && log.amber === 'rgb(232, 176, 74)' && log.darkInk === log.amber && ink(web()) === log.amber
  // The marker in the dark: ink words, on the dark theme's own highlight.
  key(',')
  await sleep(500)
  click(document.querySelector('[data-links-pick="marker"]'))
  await sleep(600)
  log.darkMarker = ink(wiki()) === token('--ink') && /linear-gradient/.test(band(wiki()) ?? '')
  click(document.querySelector('[data-links-pick="colour"]'))
  await sleep(400)
  key(',')
  await sleep(300)

  log.pass = Boolean(
    log.rootSaysColour &&
      log.found &&
      log.readInYellow &&
      log.wordsKeepInk &&
      log.writeInYellow &&
      log.offersLooks &&
      log.colourPicked &&
      log.sampleInYellow &&
      log.readNowGreen &&
      log.rootSaysMarker &&
      log.markerInInk &&
      log.markerHasBand &&
      log.keptMarker &&
      log.rootPlain &&
      log.inkInInk &&
      log.inkNoBand &&
      log.inkRuleGrey &&
      log.keptInk &&
      log.darkAmber &&
      log.darkMarker
  )
  return log
})()
