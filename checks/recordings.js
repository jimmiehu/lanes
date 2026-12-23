// RECORDINGS FROM THE PHONE, IN THE APP: SETTINGS, A READ-ONLY INBOX, A THREAD.
//
// checks/recordings.mjs holds the queue on its own; this holds it inside the
// app, with stand-ins for whisper-cli and afconvert (checks/stand-ins/), and
// the phone stood in for through the link's own door
// (`lanes-check:phone-recording`, index.ts). Holds that:
//
//  1. Settings → iPhone → Recordings says what writes them up (the stand-in
//     model, by name), and where meetings go;
//  2. with the inbox read only, a meeting from the phone is still filed into
//     inbox/transcripts — a new file, as the vault's plumbing — named and
//     headed as the vault's transcripts are, its words timed and its mark in
//     place; typing a note into that folder is still refused;
//  3. a thread is started on it, told the file, and it is offered as one
//     started on the iPhone;
//  4. a voice note goes where the phone's notes go, as voice-note-….md;
//  5. Settings lists both as filed, where.
;(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const click = (el) => el && el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  const key = (k, opts = {}) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...opts }))
  const set = (el, v) => {
    if (!el) return
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const blur = (el) => el && el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
  const q = (sel) => document.querySelector(sel)
  const state = async () => (await window.lanes.bootstrap()).state
  const until = async (fn, ms) => {
    for (let t = 0; t < ms; t += 250) {
      if (await fn()) return true
      await sleep(250)
    }
    return Boolean(await fn())
  }
  const settingsOpen = () => Boolean(q('[data-settings-tab]'))
  const openSettings = async (tab) => {
    if (!settingsOpen()) {
      key(',', { metaKey: true })
      await sleep(600)
      click(q('[data-settings-more="1"]'))
      await sleep(600)
    }
    click(q(`[data-settings-tab="${tab}"]`))
    await sleep(500)
  }
  const log = {}
  await sleep(2000)

  // The inbox read only. In Settings → iPhone: the phone's notes into
  // inbox/phone, meetings into inbox/transcripts.
  await window.lanes.patchState({ readOnlyFolders: ['inbox'] })
  await openSettings('phone')
  set(q('[data-phone-into="1"]'), 'inbox/phone')
  blur(q('[data-phone-into="1"]'))
  await sleep(500)
  set(q('[data-rec-into="1"]'), 'inbox/transcripts')
  blur(q('[data-rec-into="1"]'))
  log.saved = await until(async () => {
    const s = await state()
    return s.phoneLink?.notesInto === 'inbox/phone' && s.phoneLink?.meetingsInto === 'inbox/transcripts' && JSON.stringify(s.readOnlyFolders) === '["inbox"]'
  }, 3000)

  // 1. Settings says what writes them up.
  log.engineReady = await until(() => Boolean(q('[data-rec-engine="ready"]')), 4000)
  log.engineNamed = /Whisper stand-in/.test(q('[data-rec-engine="ready"]')?.textContent ?? '')
  log.intoField = q('[data-rec-into="1"]')?.value === 'inbox/transcripts'
  log.threadsOn = q('[data-rec-threads="1"]')?.checked === true
  log.autoPrompt = (q('[data-rec-after-meeting="1"]')?.getAttribute('placeholder') ?? '').includes('{file}')

  // 2. A meeting from the phone, into the read-only inbox.
  const startedBefore = (await window.lanes.fromPhone()).map((x) => x.id)
  console.log('lanes-check:phone-recording meeting Check-in im Garten')
  let meeting = null
  log.meetingFiled = await until(async () => {
    const r = await window.lanes.recordings()
    meeting = r?.list.find((x) => x.kind === 'meeting') ?? null
    return meeting?.state === 'filed'
  }, 30000)
  log.meetingWhere = /^inbox\/transcripts\/\d{8}-\d{6}-check-in-im-garten\.md$/.test(meeting?.file ?? '')
  const note = meeting?.file ? await window.lanes.note(meeting.file) : null
  // The front matter is the node check's (checks/recordings.mjs); the app shows the rest, read only.
  log.meetingBody = Boolean(
    note?.readOnly &&
      note.body.includes('# Check-in im Garten') &&
      note.body.includes('written up on the Mac by Whisper stand-in') &&
      note.body.includes('**0:00** Hallo aus dem Raum.\n\n*0:03 · marked on the iPhone*\n\n**0:04** Zweiter Punkt: der Garten.')
  )
  if (!log.meetingBody) log.meetingText = note?.body.slice(0, 1200)
  log.stillReadOnly = (await window.lanes.noteCreate('Typed here', 'inbox/transcripts'))?.ok === false

  // 3. A thread on it, told the file, offered as one from the iPhone.
  log.threadStarted = Boolean(meeting?.thread)
  log.offered = await until(async () => (await window.lanes.fromPhone()).some((x) => x.id === meeting?.thread && !startedBefore.includes(x.id)), 10000)

  // 4. A voice note.
  console.log('lanes-check:phone-recording voice')
  let voice = null
  log.voiceFiled = await until(async () => {
    const r = await window.lanes.recordings()
    voice = r?.list.find((x) => x.kind === 'voice') ?? null
    return voice?.state === 'filed'
  }, 30000)
  log.voiceWhere = /^inbox\/phone\/voice-note-\d{4}-\d\d-\d\d-\d\d-\d\d\.md$/.test(voice?.file ?? '')
  const vnote = voice?.file ? await window.lanes.note(voice.file) : null
  log.voiceBody = Boolean(vnote?.body.includes('# Voice note ') && vnote.body.includes('Hallo aus dem Raum.\n\nZweiter Punkt: der Garten.') && !vnote.body.includes('**0:00**'))

  // 5. Settings lists both, filed.
  await sleep(800)
  log.listed = await until(() => document.querySelectorAll('[data-rec-row="filed"]').length >= 2, 5000)
  console.log('lanes-check:shot settings')

  log.meeting = meeting
  log.pass =
    log.saved &&
    log.engineReady &&
    log.engineNamed &&
    log.intoField &&
    log.threadsOn &&
    log.autoPrompt &&
    log.meetingFiled &&
    log.meetingWhere &&
    log.meetingBody &&
    log.stillReadOnly &&
    log.threadStarted &&
    log.offered &&
    log.voiceFiled &&
    log.voiceWhere &&
    log.voiceBody &&
    log.listed
  return log
})()
