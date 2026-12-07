// READ ALOUD: A NOTE AND A THREAD, IN THE MAC'S OWN VOICES, THE STATUS BAR AS ITS PLAYER.
//
// Asked for as "read out notes and threads". A note's bar has a play button
// beside *pdf* (asked for 26 Nov, in place of the words): it reads the note from
// its title down — or, with words selected, those words — and pressed again
// pauses and goes on. Every message has one beside *copy*, reading from there
// to the end of the thread, naming who speaks as it crosses into the next turn,
// and showing pause while the reading is in it. The bar's ⌖ takes you back to
// the reading from another note, or from a thread scrolled away. Edit → Speech → Read
// Aloud (⌥⌘R) pauses and goes on, and with nothing being read reads the pane
// in focus: its note, or its thread's latest reply; ⌥⌘. stops.
//
// What is read is what the page shows: a link its label, an address its site,
// and no code block, no image. Each note is read in a voice of its language
// (German or English), never one that speaks through a server. While it reads,
// the status bar is the player — back, pause, on, speed, stop — and the
// paragraph being read is washed (the `lanes-speak` highlight), with the pane
// following it. Pause keeps the place: going on starts at the word it was on.
// Settings says when a language has only the small voices a Mac comes with
// (why it sounded thin, 26 Nov), and stops saying it once a Premium voice is there.
//
// Speaking is the window's speech synthesis, stood in for here, as copy-block.js
// stands in for the clipboard: the stand-in records what it is asked to say, in
// which voice, at which rate, and ends each line after a moment. Nothing is
// heard, and the run is the same on a Mac and on a machine with no voices.
//
// Wants the thread fixture (`"fixture": "thread"` in manifest.json). Rows are
// found by their data attributes, so the same run holds in German
// (`--seed '{"language":"de"}'`). Ends paused on a note's paragraph, for the
// capture. See checks/README.md.
;(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const pane = (i) => document.querySelector(`[data-pane="${i}"]`)
  const key = (k, extra = {}) =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key: k, metaKey: true, bubbles: true, ...extra }))
  const click = (el) => el && el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  const waitFor = async (get, tries = 40, ms = 100) => {
    for (let i = 0; i < tries; i++) {
      const v = await get()
      if (v) return v
      await sleep(ms)
    }
    return get()
  }
  const log = {}
  await sleep(2500)

  /* ---------- the stand-in synthesizer ---------- */

  const LINE_MS = 1400
  const said = []
  let current = null
  let timers = []
  const clear = () => {
    timers.forEach(clearTimeout)
    timers = []
  }
  const voices = [
    { name: 'Albert', lang: 'en-US', voiceURI: 'com.apple.speech.synthesis.voice.Albert', localService: true, default: false },
    { name: 'Samantha', lang: 'en-US', voiceURI: 'com.apple.voice.compact.en-US.Samantha', localService: true, default: true },
    { name: 'Daniel', lang: 'en-GB', voiceURI: 'com.apple.voice.compact.en-GB.Daniel', localService: true, default: false },
    { name: 'Anna', lang: 'de-DE', voiceURI: 'com.apple.voice.compact.de-DE.Anna', localService: true, default: false },
    { name: 'Google Deutsch', lang: 'de-DE', voiceURI: 'Google Deutsch', localService: false, default: false }
  ]
  const synth = new EventTarget()
  Object.assign(synth, {
    speaking: false,
    pending: false,
    paused: false,
    getVoices: () => voices,
    speak(u) {
      clear()
      current = u
      said.push({ text: u.text, lang: u.lang, voice: u.voice?.name ?? null, rate: u.rate, at: Date.now() })
      synth.speaking = true
      timers.push(setTimeout(() => current === u && u.onstart?.({}), 20))
      // A word boundary early on — the third word — as an engine reports one.
      const third = u.text.split(/(?<=\s)/).slice(0, 2).join('').length
      timers.push(setTimeout(() => current === u && u.onboundary?.({ charIndex: third, name: 'word' }), 300))
      timers.push(
        setTimeout(() => {
          if (current !== u) return
          current = null
          synth.speaking = false
          u.onend?.({})
        }, LINE_MS)
      )
    },
    cancel() {
      clear()
      const u = current
      current = null
      synth.speaking = false
      u?.onerror?.({ error: 'interrupted' })
    },
    pause() {},
    resume() {}
  })
  class Utterance {
    constructor(text) {
      this.text = text
      this.voice = null
      this.lang = ''
      this.rate = 1
    }
  }
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true })
  window.SpeechSynthesisUtterance = Utterance

  /* ---------- what the window shows of it ---------- */

  const bar = () => document.querySelector('[data-statusbar][data-reading]')
  const status = () => bar()?.dataset.reading ?? 'idle'
  const control = (m) => document.querySelector(`[data-reading-control="${m}"]`)
  const where = () => document.querySelector('[data-reading-where]')?.textContent ?? ''
  const washed = () => {
    const h = CSS.highlights?.get('lanes-speak')
    const r = h ? [...h][0] : null
    return r ? { text: r.toString().replace(/\s+/g, ' ').trim(), range: r } : null
  }
  const last = () => said[said.length - 1]
  const inView = (r, sc) => {
    const a = r.getBoundingClientRect()
    const b = sc.getBoundingClientRect()
    return a.height > 0 && a.bottom > b.top && a.top < b.bottom
  }

  /* ---------- a note ---------- */

  const stamp = Date.now().toString(36)
  const seed = async (title, body) => {
    const made = await window.lanes.noteCreate(title, 'notes')
    await window.lanes.noteWrite(made.path, body)
    return made.path
  }
  const TITLE = `Listening ${stamp}`
  const NOTE = await seed(
    TITLE,
    [
      `# ${TITLE}`,
      '',
      'The first paragraph is the one this check hears, and it goes on for a while so there is time to pause it.',
      '',
      'See [the garden plan](https://www.example.com/garden?x=1) and https://docs.example.org/path for more.',
      '',
      '```sh',
      'npm ci --never-read-this',
      '```',
      '',
      '## A section',
      '',
      '- one thing to hear',
      '- two things to hear',
      '',
      'The last paragraph closes the note.',
      ''
    ].join('\n')
  )
  const DE_TITLE = `Zuhören ${stamp}`
  const DE_NOTE = await seed(
    DE_TITLE,
    `# ${DE_TITLE}\n\nDas ist eine Notiz auf Deutsch, und sie wird mit einer deutschen Stimme gelesen, nicht mit einer englischen.\n`
  )
  log.seeded = { NOTE, DE_NOTE }

  /** Opens a note by the palette, picking its own row. */
  const open = async (path, title) => {
    key('k')
    const box = await waitFor(() => document.querySelector('[data-palette-input]'))
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(box, title)
    box.dispatchEvent(new Event('input', { bubbles: true }))
    const row = await waitFor(() => document.querySelector(`.pal-row[data-pal-id="${CSS.escape(path)}"]`), 80)
    click(row)
    await waitFor(() => pane(1)?.querySelector(`[data-speak-scope="note:${CSS.escape(path)}"]`), 40)
    const mode = (m) => pane(1)?.querySelector(`[data-mode="${m}"]`)
    if (mode('READ') && mode('READ').dataset.on !== '1') click(mode('READ'))
    await sleep(700)
    return Boolean(row)
  }
  const word = () => pane(1)?.querySelector('[data-read-aloud]')

  log.opened = await open(NOTE, TITLE)
  log.wordThere = word()?.dataset.readAloud === 'idle'
  // A play button, not a word.
  log.wordIsAPlayButton = Boolean(word()?.querySelector('svg')) && (word()?.textContent ?? '').trim() === ''
  // And the rest of the bar too (26 Nov): pdf and copy are signs, named in their tooltips.
  const signs = (els) => els.length > 0 && els.every((el) => el.querySelector('svg') && !el.textContent.trim() && el.title)
  log.noteBarIsAllSigns = signs([pane(1)?.querySelector('[data-pdf]'), pane(1)?.querySelector('[data-note-copy]')].filter(Boolean)) && Boolean(pane(1)?.querySelector('[data-note-copy]'))
  click(word())
  await waitFor(() => status() === 'playing', 30)
  log.barPlays = status() === 'playing'
  log.barNamesTheNote = (document.querySelector('[data-reading-title]')?.textContent ?? '') === TITLE
  log.wordSaysPause = word()?.dataset.readAloud === 'playing'
  log.first = last()?.text
  log.titleFirst = log.first === `${TITLE}.`
  log.englishVoice = last()?.voice === 'Samantha'

  // On to the first paragraph: washed, in view, and paused part-way.
  await waitFor(() => said.length >= 2, 40)
  await sleep(450)
  const para = washed()
  log.washed = para?.text
  log.washesTheParagraph = Boolean(para?.text.startsWith('The first paragraph is the one'))
  log.washInView = Boolean(para && inView(para.range, pane(1).querySelector('[data-find-scope]')))
  log.whereSays = where()
  click(control('toggle'))
  await waitFor(() => status() === 'paused', 20)
  const count = said.length
  await sleep(LINE_MS + 300)
  log.pausedStaysQuiet = status() === 'paused' && said.length === count && word()?.dataset.readAloud === 'paused'
  log.pausedKeepsWash = Boolean(washed()?.text.startsWith('The first paragraph'))
  click(control('toggle'))
  await waitFor(() => said.length > count, 20)
  log.resumedAt = last()?.text
  log.resumesAtTheWord = Boolean(last()?.text.startsWith('paragraph is the one this check hears'))

  // The links: their labels and their sites; the code block, never.
  click(control('next'))
  await waitFor(() => last()?.text.startsWith('See'), 20)
  log.links = last()?.text
  log.linksReadAsSaid = last()?.text === 'See the garden plan and docs.example.org for more.'
  click(control('next'))
  await waitFor(() => !last()?.text.startsWith('See'), 20)
  log.afterLinks = last()?.text
  log.codeSkipped = last()?.text === 'A section.' && !said.some((s) => /npm|never-read/.test(s.text))

  // Speed: the next line at the next speed, and Settings holds the same one.
  click(control('speed'))
  await waitFor(() => last()?.rate !== 1, 20)
  log.speedNow = last()?.rate
  log.speedChanges = last()?.rate === 1.2
  click(control('speed'))
  click(control('speed'))
  click(control('speed'))
  click(control('speed'))
  click(control('speed'))
  await sleep(200)
  log.speedBackToOne = last()?.rate === 1

  // Back: the line before, from its start.
  const before = last()?.text
  click(control('back'))
  await sleep(150)
  click(control('back'))
  await waitFor(() => last()?.text !== before, 20)
  log.back = last()?.text
  log.backGoesBack = last()?.text.startsWith('See the garden plan')

  // The bar's own button takes you back to it: another note in front, then
  // the one being read, with its paragraph in view.
  click(control('toggle'))
  await waitFor(() => status() === 'paused', 20)
  const readingHere = washed()?.text
  await open(DE_NOTE, DE_TITLE)
  log.awayInOtherNote = !pane(1)?.querySelector(`[data-speak-scope="note:${CSS.escape(NOTE)}"]`)
  click(control('show'))
  const backHere = await waitFor(() => pane(1)?.querySelector(`[data-speak-scope="note:${CSS.escape(NOTE)}"]`), 40)
  await sleep(900)
  log.showWash = washed()?.text
  log.showBringsTheNote = Boolean(log.awayInOtherNote && backHere && readingHere && washed()?.text === readingHere && inView(washed().range, backHere))
  log.showKeepsPaused = status() === 'paused'
  // The rest wants this note in front, whatever the button did.
  if (!pane(1)?.querySelector(`[data-speak-scope="note:${CSS.escape(NOTE)}"]`)) await open(NOTE, TITLE)

  // Stop: the bar is the bar again, and the wash is gone.
  click(control('stop'))
  await waitFor(() => status() === 'idle', 20)
  await sleep(200)
  log.stopEnds = status() === 'idle' && Boolean(document.querySelector('[data-statusbar]')) && !washed()
  log.wordIdleAgain = word()?.dataset.readAloud === 'idle'

  // A selection: those words, and only those.
  const target = [...pane(1).querySelectorAll('[data-md-runs]')].find((el) => el.textContent.startsWith('The last paragraph'))
  const sel = window.getSelection()
  const r = document.createRange()
  r.selectNodeContents(target)
  sel.removeAllRanges()
  sel.addRange(r)
  document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
  await sleep(250)
  const n0 = said.length
  click(word())
  await waitFor(() => said.length > n0, 20)
  log.selection = last()?.text
  log.readsTheSelection = last()?.text === 'The last paragraph closes the note.'
  await waitFor(() => status() === 'idle', 40)
  log.selectionEnds = status() === 'idle'
  sel.removeAllRanges()
  document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))

  // A German note: a German voice, and never the one that speaks through a server.
  await open(DE_NOTE, DE_TITLE)
  click(word())
  await waitFor(() => said.length > n0 + 1 && last()?.text.startsWith('Das ist'), 40)
  log.germanVoice = last()?.voice
  log.germanNoteGermanVoice = last()?.voice === 'Anna' && last()?.lang === 'de-DE'
  log.neverAServer = !said.some((s) => s.voice === 'Google Deutsch' || s.voice === 'Albert')

  // ⌥⌘R: pause, go on; ⌥⌘. stops.
  console.log('lanes-check:key menu+read')
  await waitFor(() => status() === 'paused', 30)
  log.keyPauses = status() === 'paused'
  console.log('lanes-check:key menu+read')
  await waitFor(() => status() === 'playing', 30)
  log.keyGoesOn = status() === 'playing'
  console.log('lanes-check:key menu+stop')
  await waitFor(() => status() === 'idle', 30)
  log.keyStops = status() === 'idle'

  // ⌥⌘R with nothing being read reads the pane in focus: this note.
  click(pane(1).querySelector('[data-find-scope]'))
  await sleep(200)
  const n1 = said.length
  console.log('lanes-check:key menu+read')
  await waitFor(() => said.length > n1, 30)
  log.keyReadsTheNote = (document.querySelector('[data-reading-title]')?.textContent ?? '') === DE_TITLE
  console.log('lanes-check:key menu+stop')
  await waitFor(() => status() === 'idle', 30)

  /* ---------- a thread ---------- */

  const thread = pane(0)
  const scroller = thread?.querySelector('[data-speak-scope^="chat:"]')
  log.threadThere = Boolean(scroller)
  const msg = (i) => thread?.querySelector(`[data-msg-at="${i}"]`)
  const readFrom = (i) => msg(i)?.querySelector('[data-read-from]')
  log.everyMessageOffersIt = [0, 1, 2, 3, 4, 5].every((i) => Boolean(readFrom(i)))
  log.messageIsAPlayButton = Boolean(readFrom(3)?.querySelector('svg')) && (readFrom(3)?.textContent ?? '').trim() === ''
  // Every action on a message is a sign: copy, play, fork — or edit and resend on yours.
  const acts = (i) => [...(msg(i)?.querySelectorAll('[data-acts] .msg-action') ?? [])]
  log.rowSigns = [acts(3).map((el) => el.dataset.act ?? 'play'), acts(4).map((el) => el.dataset.act ?? 'play')]
  log.messageRowsAreAllSigns =
    signs(acts(3)) && signs(acts(4)) && log.rowSigns[0].join() === 'copy,play,fork' && log.rowSigns[1].join() === 'copy,play,edit,resend'

  // From the long answer: Claude's words, unnamed, washed in that message.
  const n2 = said.length
  click(readFrom(3))
  await waitFor(() => said.length > n2, 30)
  log.threadFirst = last()?.text
  log.threadStartsUnnamed = last()?.text === 'Long answer opens here.'
  await sleep(200)
  log.threadWashInMessage = Boolean(washed()?.range && msg(3)?.contains(washed().range.startContainer))
  log.barNamesTheThread = (document.querySelector('[data-reading-title]')?.textContent ?? '').length > 0
  // The message being read says so on its button; the others still offer to play.
  log.messageButtons = [0, 3].map((i) => readFrom(i)?.dataset.readAloud)
  log.messageShowsItPlays = readFrom(3)?.dataset.readAloud === 'playing' && readFrom(0)?.dataset.readAloud === 'idle'
  // On, paragraph by paragraph, to the turn after it: yours, and named.
  for (let i = 0; i < 20 && !/^You wrote:/.test(last()?.text ?? ''); i++) {
    click(control('next'))
    await sleep(120)
  }
  await sleep(300)
  log.crossed = last()?.text
  log.yoursNamed = last()?.text === 'You wrote: One more thing.'
  const w = washed()
  log.yourWash = w?.text
  log.yourBubbleWashed = Boolean(w && w.range.startContainer.parentElement?.closest('[data-speak-piece="you"]') && w.text === 'One more thing.')
  log.followed = Boolean(w && inView(w.range, scroller))
  click(control('next'))
  await waitFor(() => last()?.text !== 'You wrote: One more thing.', 20)
  log.yourLink = last()?.text
  log.yourLinkIsItsSite = last()?.text === 'Yes calendar.example.com.'
  click(control('next'))
  await waitFor(() => /^Claude:/.test(last()?.text ?? ''), 20)
  log.claudeNamed = last()?.text === 'Claude: Last answer opens here.'

  // Scrolled away to read something else: the bar's button brings you back.
  click(control('toggle'))
  await waitFor(() => status() === 'paused', 20)
  scroller.scrollTop = 0
  await sleep(400)
  log.scrolledAway = Boolean(washed() && !inView(washed().range, scroller))
  click(control('show'))
  await sleep(1000)
  log.showBringsTheThread = Boolean(log.scrolledAway && washed() && inView(washed().range, scroller))
  click(control('toggle'))
  await waitFor(() => status() === 'playing', 20)
  click(control('stop'))
  await waitFor(() => status() === 'idle', 20)

  // ⌥⌘R in the thread pane: its latest reply.
  click(scroller)
  await sleep(200)
  const n3 = said.length
  console.log('lanes-check:key menu+read')
  await waitFor(() => said.length > n3, 30)
  log.latest = last()?.text
  log.keyReadsLatestReply = last()?.text === 'Last answer opens here.'
  // The fenced draft at its end is never read.
  for (let i = 0; i < 14 && status() !== 'idle'; i++) {
    click(control('next'))
    await sleep(120)
  }
  await waitFor(() => status() === 'idle', 30)
  log.endsAtTheEnd = status() === 'idle'
  log.draftNotRead = !said.some((s) => /Quick follow-up|indented line/.test(s.text))
  log.lastLine = last()?.text

  /* ---------- Settings → Interface → Read aloud ---------- */

  key(',')
  await sleep(600)
  click(document.querySelector('[data-settings-more="1"]'))
  await sleep(600)
  click(document.querySelector('[data-settings-tab="interface"]'))
  const de = await waitFor(() => document.querySelector('[data-speech-voice="de"]'), 30)
  const en = document.querySelector('[data-speech-voice="en"]')
  const names = (sel) => [...(sel?.options ?? [])].map((o) => o.textContent)
  log.settingsOffers = { de: names(de), en: names(en) }
  log.settingsGermanLocalOnly = names(de).some((n) => /^Anna/.test(n)) && !names(de).some((n) => /Google/.test(n))
  log.settingsAutoNamesIt = /Samantha/.test(names(en)[0] ?? '')
  const choose = (sel, v) => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(sel, v)
    sel.dispatchEvent(new Event('change', { bubbles: true }))
  }
  choose(en, 'com.apple.voice.compact.en-GB.Daniel')
  click(document.querySelector('[data-speech-rate="1.4"]'))
  await sleep(600)
  const n4 = said.length
  click(document.querySelector('[data-speech-try="en"]'))
  await waitFor(() => said.length > n4, 30)
  log.tried = { voice: last()?.voice, rate: last()?.rate }
  log.settingsPickUsed = last()?.voice === 'Daniel' && last()?.rate === 1.4
  await waitFor(() => status() === 'idle', 30)
  // Back as they were: Automatic, at the voice's own pace.
  choose(en, '')
  click(document.querySelector('[data-speech-rate="1"]'))
  await sleep(500)
  // The stand-in Mac has only small voices, as a Mac comes: Settings says that
  // is why it sounds thin, for both languages, and where the better ones are.
  const thin = () => (document.querySelector('[data-speech-better]')?.dataset.speechBetter ?? '').split(',').filter(Boolean).sort().join(',')
  log.thinSaid = thin()
  log.saysItIsThin = thin() === 'de,en' && Boolean(document.querySelector('[data-speech-get-voices]')) && !document.querySelector('[data-speech-more-voices]')
  // Ava (Premium) downloaded, and back in Lanes: English is no longer thin,
  // German still is, and Automatic names her.
  voices.push({ name: 'Ava (Premium)', lang: 'en-US', voiceURI: 'Ava (Premium)', localService: true, default: false })
  window.dispatchEvent(new Event('focus'))
  await waitFor(() => thin() === 'de', 20)
  log.autoNow = names(document.querySelector('[data-speech-voice="en"]'))[0]
  log.premiumTakesOver = thin() === 'de' && /Ava \(Premium\)/.test(log.autoNow ?? '')
  voices.pop()
  window.dispatchEvent(new Event('focus'))
  await waitFor(() => thin() === 'de,en', 20)
  key('Escape', { metaKey: false })
  await sleep(500)

  /* ---------- for the capture: paused on a note's paragraph ---------- */

  await open(NOTE, TITLE)
  click(word())
  await waitFor(() => said.length && last()?.text === `${TITLE}.`, 30)
  await waitFor(() => /^The first paragraph/.test(last()?.text ?? ''), 30)
  await sleep(350)
  click(control('toggle'))
  await waitFor(() => status() === 'paused', 20)

  log.pass = Boolean(
    log.wordThere &&
      log.wordIsAPlayButton &&
      log.noteBarIsAllSigns &&
      log.barPlays &&
      log.barNamesTheNote &&
      log.wordSaysPause &&
      log.titleFirst &&
      log.englishVoice &&
      log.washesTheParagraph &&
      log.washInView &&
      log.pausedStaysQuiet &&
      log.pausedKeepsWash &&
      log.resumesAtTheWord &&
      log.linksReadAsSaid &&
      log.codeSkipped &&
      log.speedChanges &&
      log.speedBackToOne &&
      log.backGoesBack &&
      log.showBringsTheNote &&
      log.showKeepsPaused &&
      log.stopEnds &&
      log.wordIdleAgain &&
      log.readsTheSelection &&
      log.selectionEnds &&
      log.germanNoteGermanVoice &&
      log.neverAServer &&
      log.keyPauses &&
      log.keyGoesOn &&
      log.keyStops &&
      log.keyReadsTheNote &&
      log.threadThere &&
      log.everyMessageOffersIt &&
      log.messageIsAPlayButton &&
      log.messageRowsAreAllSigns &&
      log.messageShowsItPlays &&
      log.threadStartsUnnamed &&
      log.threadWashInMessage &&
      log.barNamesTheThread &&
      log.yoursNamed &&
      log.yourBubbleWashed &&
      log.followed &&
      log.yourLinkIsItsSite &&
      log.claudeNamed &&
      log.showBringsTheThread &&
      log.keyReadsLatestReply &&
      log.endsAtTheEnd &&
      log.draftNotRead &&
      log.settingsGermanLocalOnly &&
      log.settingsAutoNamesIt &&
      log.saysItIsThin &&
      log.premiumTakesOver &&
      log.settingsPickUsed
  )
  return log
})()
