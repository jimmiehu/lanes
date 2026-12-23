// READ ALOUD IN AN ELEVENLABS VOICE: THE KEY, THE VOICES, A NOTE READ, AND THE MAC TAKING OVER.
//
// Asked for 26 Nov: "the option to plug in my ElevenLabs API there in the
// settings to make the voices sound like proper actual voices". Settings →
// Interface → Read aloud → Voices: ElevenLabs. A key pasted is kept (in the
// Keychain, by main) and never shown again but for its last four; a wrong one
// says so; the right one brings the account's voices, and each language gets
// one made in it. A note read then plays ElevenLabs' audio — the Mac's voice
// says nothing — and pause, go on, the speed and ⏭ act on that audio. Back on
// The Mac, nothing goes to ElevenLabs at all: main refuses a line with the
// switch off, whatever the window asks.
//
// 10 Dec: "every now and then … it switches from the proper 11 Labs voice to
// … the on-device voice … Make sure it's always the 11 Labs." A line that
// meets a moment's trouble (ElevenLabs busy) is asked again by main, and comes;
// one still refused after a few tries says so. A line ElevenLabs will not say
// (no characters left) is NOT said by the Mac's voice: the reading pauses on
// it, the bar says why, and play asks for it again. Red before: the Mac's
// voice read on ("macTakesOver"), and a busy line failed at its first try.
//
// Nothing leaves the machine: LANES_CURL points main at
// checks/stand-ins/eleven-curl.sh, which answers as ElevenLabs would — a tone
// for a line, the account's voices, a 401 for a wrong key or no credits, and
// for the voice "Echo" the very config curl was handed, so this can read what
// would have been sent. The Mac's voice is stood in for as in read-aloud.js.
//
// 30 Nov: a real key gave "ElevenLabs did not answer as expected" —
// Lanes cut every answer at 2,000 characters, and a real account's list of
// voices is tens of kilobytes. The stand-in list is now as heavy as a real one,
// and a failure shows ElevenLabs' own status and words: under the line in
// Settings, and on the bar's notice. Red before: the voices never came.
//
// Rows are found by their data attributes, so the run holds in German too.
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

  /* ---------- the Mac's voice, stood in for ---------- */
  log.step = "the Mac voice, stood in for"

  const said = []
  let current = null
  let timers = []
  const synth = new EventTarget()
  Object.assign(synth, {
    speaking: false,
    pending: false,
    paused: false,
    getVoices: () => [{ name: 'Samantha', lang: 'en-US', voiceURI: 'Samantha', localService: true, default: true }],
    speak(u) {
      timers.forEach(clearTimeout)
      current = u
      said.push({ text: u.text, voice: u.voice?.name ?? null })
      synth.speaking = true
      timers = [
        setTimeout(() => {
          if (current !== u) return
          current = null
          synth.speaking = false
          u.onend?.({})
        }, 1200)
      ]
    },
    cancel() {
      timers.forEach(clearTimeout)
      const u = current
      current = null
      synth.speaking = false
      u?.onerror?.({ error: 'interrupted' })
    },
    pause() {},
    resume() {}
  })
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true })
  window.SpeechSynthesisUtterance = class {
    constructor(text) {
      this.text = text
      this.voice = null
      this.lang = ''
      this.rate = 1
    }
  }

  /* ---------- the audio played, watched ---------- */
  log.step = "the audio played, watched"

  const played = []
  let lastAudio = null
  const realPlay = HTMLMediaElement.prototype.play
  HTMLMediaElement.prototype.play = function () {
    played.push({ src: this.src, rate: this.playbackRate })
    lastAudio = this
    return realPlay.call(this)
  }

  const bar = () => document.querySelector('[data-statusbar][data-reading]')
  const status = () => bar()?.dataset.reading ?? 'idle'
  const control = (m) => document.querySelector(`[data-reading-control="${m}"]`)
  const typeInto = (el, text) => {
    if (!el) throw new Error(`no field to type into, at ${log.step}`)
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, text)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const choose = (sel, v) => {
    if (!sel)
      throw new Error(
        `no select, at ${log.step}: engine ${document.querySelector('[data-speech-engine="elevenlabs"]')?.dataset.on}, key ${document.querySelector('[data-eleven-key]')?.dataset.elevenKey}, trouble ${document.querySelector('[data-eleven-trouble]')?.dataset.elevenTrouble}`
      )
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(sel, v)
    sel.dispatchEvent(new Event('change', { bubbles: true }))
  }

  /* ---------- main refuses a line while the switch is off ---------- */
  log.step = "main refuses a line while the switch is off"

  const off = await window.lanes.voiceSay({ text: 'Not to be sent.', lang: 'en', voiceId: 'EchoConfig0000000005', model: 'eleven_multilingual_v2' })
  log.offRefused = off?.trouble === 'off'

  /* ---------- Settings: the switch, the key, the voices ---------- */
  log.step = "Settings: the switch, the key, the voices"

  const openSettings = async () => {
    key(',')
    await sleep(600)
    // The more settings stay open once opened: a second click would close them.
    if (!document.querySelector('[data-settings-tab="interface"]')) {
      click(document.querySelector('[data-settings-more="1"]'))
      await sleep(500)
    }
    click(document.querySelector('[data-settings-tab="interface"]'))
    return waitFor(() => document.querySelector('[data-speech-engine="elevenlabs"]'), 30)
  }
  await openSettings()
  log.macByDefault = document.querySelector('[data-speech-engine="mac"]')?.dataset.on === '1'
  click(document.querySelector('[data-speech-engine="elevenlabs"]'))
  const entry = await waitFor(() => document.querySelector('[data-eleven-key="entry"]'), 30)
  log.asksForAKey = Boolean(entry) && entry.type === 'password'

  // A wrong key: kept, and ElevenLabs' answer said.
  typeInto(entry, 'sk_wrong_key_000000000000')
  await sleep(100)
  click(document.querySelector('[data-eleven-keep]'))
  const wrong = await waitFor(() => document.querySelector('[data-eleven-trouble]'), 40)
  log.wrongKeySaid = wrong?.dataset.elevenTrouble === 'key'
  // And ElevenLabs' own words under it, the status first — and no key in them.
  const wrongDetail = await waitFor(() => document.querySelector('[data-eleven-detail]'), 20)
  log.wrongKeyDetail = wrongDetail?.textContent
  log.saysWhatElevenLabsSaid =
    wrongDetail?.dataset.elevenDetail === 'HTTP 401 · invalid_api_key: Invalid API key' && !/sk_wrong/.test(document.body.innerText)
  click(document.querySelector('[data-eleven-forget-key]'))
  const entry2 = await waitFor(() => document.querySelector('[data-eleven-key="entry"]'), 30)

  // The right one: kept, shown only by its tail, and the voices come.
  typeInto(entry2, 'sk_lanes_check_0123456789abcdef')
  await sleep(100)
  click(document.querySelector('[data-eleven-keep]'))
  const kept = await waitFor(() => document.querySelector('[data-eleven-key="kept"]'), 40)
  log.keptText = kept?.textContent
  log.keyShownByItsTail = Boolean(kept) && /…cdef/.test(kept.textContent) && !/sk_lanes/.test(document.body.innerText)
  const state = await window.lanes.voiceKeyState()
  log.keyState = state
  log.keptSafely = state.kept && state.safe && state.tail === '…cdef' && !('key' in state)
  const en = await waitFor(() => {
    const s = document.querySelector('[data-eleven-voice="en"]')
    return s && !s.disabled && s.value ? s : null
  }, 50)
  const de = document.querySelector('[data-eleven-voice="de"]')
  log.voices = { en: en?.value, de: de?.value }
  log.eachLanguageItsOwn = en?.value === 'Rachel00000000000001' && de?.value === 'Lena0000000000000002'
  log.offered = [...(en?.options ?? [])].map((o) => o.textContent)
  log.yoursFirst = /^My own voice/.test(log.offered[0] ?? '') && !log.offered.some((o) => /No id/.test(o))
  // A list as long as a real account's (tens of kilobytes) came whole, and nothing is said against it.
  log.wholeListNoTrouble = !document.querySelector('[data-eleven-trouble]') && !document.querySelector('[data-eleven-detail]')

  // A request ElevenLabs cannot take: the field and why, as it said them.
  const refused = await window.lanes.voiceSay({ text: 'Unprocessable line.', lang: 'en', voiceId: 'Rachel00000000000001', model: 'eleven_multilingual_v2' })
  log.refused = refused
  log.refusedRequestSaid = refused?.trouble === 'failed' && refused?.detail === 'HTTP 422 · model_id: Input should be a known model'

  // What a line sends: read off the config the stand-in hands back.
  const echo = await window.lanes.voiceSay({ text: 'Probe "line".', lang: 'en', voiceId: 'EchoConfig0000000005', model: 'eleven_multilingual_v2', before: 'Before.', after: 'After.' })
  const sent = echo && 'audio' in echo ? new TextDecoder().decode(echo.audio) : ''
  log.sent = sent
  log.sentToElevenLabsOnly =
    /^url = "https:\/\/api\.elevenlabs\.io\/v1\/text-to-speech\/EchoConfig0000000005\?output_format=mp3_44100_128"$/m.test(sent) &&
    /^proto = "=https"$/m.test(sent) &&
    /^header = "xi-api-key: sk_lanes_check_0123456789abcdef"$/m.test(sent)
  const dataLine = sent.split('\n').find((l) => l.startsWith('data-binary = ')) ?? ''
  const bodySent = dataLine ? JSON.parse(dataLine.slice('data-binary = "'.length, -1).replace(/\\(["\\nrt])/g, (_, c) => ({ n: '\n', r: '\r', t: '\t' })[c] ?? c)) : null
  log.bodySent = bodySent
  log.onlyTheWords = Boolean(bodySent) && bodySent.text === 'Probe "line".' && JSON.stringify(Object.keys(bodySent).sort()) === JSON.stringify(['model_id', 'next_text', 'previous_text', 'text'])

  // A moment's trouble: busy at the first try, so main asks again, and the line comes.
  const run = Date.now().toString(36)
  const flaky = await window.lanes.voiceSay({ text: `Busy once ${run}.`, lang: 'en', voiceId: 'Rachel00000000000001', model: 'eleven_multilingual_v2' })
  log.busyOnceThenSaid = Boolean(flaky && 'audio' in flaky && flaky.audio.length > 100)
  // Busy every time: asked again a few times, then said — within the time a reader waits.
  const t0 = Date.now()
  const busy = await window.lanes.voiceSay({ text: `Always busy ${run}.`, lang: 'en', voiceId: 'Rachel00000000000001', model: 'eleven_multilingual_v2' })
  log.busyTook = Date.now() - t0
  log.busy = busy
  log.stillBusySaid = busy?.trouble === 'busy' && /too_many_concurrent_requests/.test(busy?.detail ?? '') && log.busyTook > 4000 && log.busyTook < 15000

  key('Escape', { metaKey: false })
  await sleep(500)

  /* ---------- a note, read in ElevenLabs' voice ---------- */
  log.step = "a note, read in an ElevenLabs voice"

  const stamp = Date.now().toString(36)
  const TITLE = `Eleven ${stamp}`
  const made = await window.lanes.noteCreate(TITLE, 'notes')
  await window.lanes.noteWrite(
    made.path,
    `# ${TITLE}\n\nThe first paragraph is heard in a voice from ElevenLabs, and not in the Mac's.\n\nThe second paragraph follows it without a gap.\n\nThe third paragraph ends the note.\n`
  )
  key('k')
  const box = await waitFor(() => document.querySelector('[data-palette-input]'))
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(box, TITLE)
  box.dispatchEvent(new Event('input', { bubbles: true }))
  click(await waitFor(() => document.querySelector(`.pal-row[data-pal-id="${CSS.escape(made.path)}"]`), 80))
  await waitFor(() => pane(1)?.querySelector(`[data-speak-scope="note:${CSS.escape(made.path)}"]`), 40)
  const mode = pane(1)?.querySelector('[data-mode="READ"]')
  if (mode && mode.dataset.on !== '1') click(mode)
  await sleep(700)

  click(pane(1)?.querySelector('[data-read-note]'))
  await waitFor(() => played.length >= 1, 50)
  log.firstPlayed = played[0]?.src
  log.playsAudio = played.length >= 1 && /^blob:/.test(played[0].src)
  log.macSaysNothing = said.length === 0
  await waitFor(() => played.length >= 2, 60)
  log.onToTheNext = played.length >= 2 && played[1].src !== played[0].src
  // A line's end leads to the next: the reading moved on by itself.
  log.whereNow = document.querySelector('[data-reading-where]')?.textContent

  // Pause: the audio's own; go on: the same audio, from where it was.
  click(control('toggle'))
  await waitFor(() => status() === 'paused', 20)
  log.pausedTheAudio = status() === 'paused' && lastAudio?.paused === true
  const before = played.length
  const same = lastAudio
  click(control('toggle'))
  await waitFor(() => played.length > before, 20)
  log.goesOnWithTheSameLine = played.length === before + 1 && lastAudio === same

  // The speed: the line's playback rate, at once.
  click(control('speed'))
  await sleep(200)
  log.rateNow = lastAudio?.playbackRate
  log.speedIsThePlaybackRate = lastAudio?.playbackRate === 1.2
  click(control('stop'))
  await waitFor(() => status() === 'idle', 20)
  // And back to the voice's own pace, for the rest.
  await openSettings()
  click(document.querySelector('[data-speech-rate="1"]'))
  await sleep(300)

  /* ---------- ElevenLabs says no: no other voice, a pause, and the bar says why ---------- */
  log.step = "ElevenLabs says no: no other voice, a pause, and the bar says why"

  // Both languages on the spent voice, so no line has another ElevenLabs voice to go to.
  const en2 = await waitFor(() => document.querySelector('[data-eleven-voice="en"]')?.value && document.querySelector('[data-eleven-voice="en"]'), 50)
  choose(en2, 'NoCredits00000000004')
  choose(document.querySelector('[data-eleven-voice="de"]'), 'NoCredits00000000004')
  await sleep(400)
  key('Escape', { metaKey: false })
  await sleep(400)
  const n0 = said.length
  const q0 = played.length
  click(pane(1)?.querySelector('[data-read-note]'))
  const notice = await waitFor(() => document.querySelector('[data-reading-notice]'), 60)
  await sleep(1500)
  log.fellBack = said.slice(n0).map((s) => s.text)
  log.macTakesOver = said.length > n0
  log.noOtherVoice = said.length === n0 && played.length === q0
  log.pausedOnTheLine = status() === 'paused'
  log.notice = notice?.textContent
  log.barSaysWhy = notice?.dataset.readingNotice === 'quota'
  log.noticeDetail = notice?.dataset.readingNoticeDetail
  log.barKeepsElevenLabsWords =
    notice?.dataset.readingNoticeDetail === 'HTTP 401 · quota_exceeded: This request exceeds your quota of 10000.' && /quota_exceeded/.test(notice?.title ?? '')
  // A voice that can speak again, and play: the same line asked for again, in ElevenLabs' voice.
  await openSettings()
  choose(await waitFor(() => document.querySelector('[data-eleven-voice="en"]'), 50), 'Rachel00000000000001')
  choose(document.querySelector('[data-eleven-voice="de"]'), 'Lena0000000000000002')
  await sleep(400)
  key('Escape', { metaKey: false })
  await sleep(400)
  click(control('toggle'))
  await waitFor(() => played.length > q0, 60)
  log.playAsksAgain = played.length > q0 && said.length === n0 && status() === 'playing' && !document.querySelector('[data-reading-notice]')
  click(control('stop'))
  await waitFor(() => status() === 'idle', 20)

  /* ---------- back on the Mac: nothing goes ---------- */
  log.step = "back on the Mac: nothing goes"

  await openSettings()
  const en3 = await waitFor(() => document.querySelector('[data-eleven-voice="en"]')?.value && document.querySelector('[data-eleven-voice="en"]'), 50)
  choose(en3, 'Rachel00000000000001')
  await sleep(300)
  click(document.querySelector('[data-speech-engine="mac"]'))
  await sleep(500)
  key('Escape', { metaKey: false })
  await sleep(400)
  const p0 = played.length
  const n1 = said.length
  click(pane(1)?.querySelector('[data-read-note]'))
  await waitFor(() => said.length > n1, 40)
  log.macAgain = said.length > n1 && played.length === p0
  click(control('stop'))
  await waitFor(() => status() === 'idle', 20)
  const offAgain = await window.lanes.voiceSay({ text: 'Not to be sent.', lang: 'en', voiceId: 'EchoConfig0000000005', model: 'eleven_multilingual_v2' })
  const listAgain = await window.lanes.voiceList()
  log.offRefusedAgain = offAgain?.trouble === 'off' && listAgain?.trouble === 'off'

  /* ---------- for the capture: Settings, ElevenLabs, a key kept ---------- */
  log.step = "for the capture: Settings, ElevenLabs, a key kept"

  await openSettings()
  click(document.querySelector('[data-speech-engine="elevenlabs"]'))
  await waitFor(() => document.querySelector('[data-eleven-voice="en"]')?.value, 40)
  document.querySelector('[data-eleven-settings]')?.scrollIntoView({ block: 'center' })
  await sleep(400)

  log.pass = Boolean(
    log.offRefused &&
      log.macByDefault &&
      log.asksForAKey &&
      log.wrongKeySaid &&
      log.saysWhatElevenLabsSaid &&
      log.keyShownByItsTail &&
      log.keptSafely &&
      log.eachLanguageItsOwn &&
      log.yoursFirst &&
      log.wholeListNoTrouble &&
      log.refusedRequestSaid &&
      log.sentToElevenLabsOnly &&
      log.onlyTheWords &&
      log.playsAudio &&
      log.macSaysNothing &&
      log.onToTheNext &&
      log.pausedTheAudio &&
      log.goesOnWithTheSameLine &&
      log.speedIsThePlaybackRate &&
      log.busyOnceThenSaid &&
      log.stillBusySaid &&
      !log.macTakesOver &&
      log.noOtherVoice &&
      log.pausedOnTheLine &&
      log.playAsksAgain &&
      log.barSaysWhy &&
      log.barKeepsElevenLabsWords &&
      log.macAgain &&
      log.offRefusedAgain
  )
  return log
})()
