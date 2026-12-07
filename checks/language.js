// THE WINDOW SPEAKS GERMAN WHEN ASKED, AND GOES BACK WHEN TOLD.
//
// Where ⌘, lands — the small panel — and Settings → Interface both offer the
// Language: SYSTEM (the default), ENGLISH, DEUTSCH. Picking Deutsch in the
// panel redraws the window at once, nothing relaunched: the panel's head says
// EINSTELLUNGEN and its row Sprache, and in the full Settings, the
// head says EINSTELLUNGEN, the rail's modes say Zuletzt, the composer's
// placeholder and the status bar are German, the page says `lang="de"`, and
// the pick is kept in the state file. Nowhere on screen does a `{name}` show
// through — a placeholder left unfilled in a German sentence. Picking SYSTEM
// goes back to the Mac's language, which on a check host is English.
//
// Red before: Settings had no Language row, and every word was English; and
// at the commit before, ⌘, showed no Language, which was a page further in.
// Writes only the setting; spends no turns.
;(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const click = (el) => el && el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  const key = (k, opts = {}) =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...opts }))
  const q = (sel) => document.querySelector(sel)
  const text = () => document.body.innerText
  const log = {}
  await sleep(2600)

  log.startsEnglish = document.documentElement.lang === 'en' && /\bRecent\b/.test(text())

  key(',', { metaKey: true })
  await sleep(600)
  log.panelOffers = [...document.querySelectorAll('[data-panel-language]')].map((el) => el.dataset.panelLanguage)
  log.panelOffersThree = log.panelOffers.join() === 'system,en,de'
  log.panelSystemPicked = q('[data-panel-language="system"]')?.dataset.on === '1'
  log.panelSaysWhatSystemIs = /now English$/.test(q('[data-panel-language="system"]')?.title ?? '')

  click(q('[data-panel-language="de"]'))
  await sleep(800)
  log.panelGermanPicked = q('[data-panel-language="de"]')?.dataset.on === '1'
  log.panelGerman = /EINSTELLUNGEN/.test(text()) && /\bSprache\b/.test(text())

  click(q('[data-settings-more="1"]'))
  await sleep(600)
  click(q('[data-settings-tab="interface"]'))
  await sleep(400)
  log.offers = [...document.querySelectorAll('[data-language]')].map((el) => el.dataset.language)
  log.offersThree = log.offers.join() === 'system,en,de'
  const de = text()
  log.germanPicked = q('[data-language="de"]')?.dataset.on === '1'
  log.pageSaysDe = document.documentElement.lang === 'de'
  log.settingsHead = /EINSTELLUNGEN/.test(de)
  log.interfaceTab = /Oberfläche/.test(de)
  log.railModes = [...document.querySelectorAll('[data-rail-mode]')].map((el) => el.textContent)
  log.railGerman = log.railModes.includes('Zuletzt') && log.railModes.includes('Ordner')
  log.noEnglishHead = !/\bSETTINGS\b/.test(de)
  // A `{name}` on screen is a German sentence whose placeholder went unfilled.
  log.unfilled = de.match(/\{\w+\}/g) ?? []
  log.nothingUnfilled = log.unfilled.length === 0
  log.kept = (await window.lanes.bootstrap()).state.language
  log.keptDe = log.kept === 'de'

  // Out of Settings, the window itself.
  key('Escape')
  await sleep(500)
  const window_ = text()
  log.statusBar = q('[data-statusbar]')?.innerText ?? null
  log.statusGerman = /Threads|Notizen|abgeglichen/.test(log.statusBar ?? '')
  log.searchGerman = /Threads und Notizen durchsuchen/.test(window_)

  // And back: SYSTEM is the Mac's language — English on a check host.
  key(',', { metaKey: true })
  await sleep(600)
  click(q('[data-settings-more="1"]'))
  await sleep(600)
  click(q('[data-settings-tab="interface"]'))
  await sleep(400)
  click(q('[data-language="system"]'))
  await sleep(800)
  const back = text()
  log.backToSystem = q('[data-language="system"]')?.dataset.on === '1'
  log.backEnglish = /\bSETTINGS\b/.test(back) && !/EINSTELLUNGEN/.test(back) && document.documentElement.lang === 'en'
  log.keptSystem = (await window.lanes.bootstrap()).state.language === 'system'
  key('Escape')
  await sleep(300)

  log.pass = Boolean(
    log.startsEnglish &&
      log.panelOffersThree &&
      log.panelSystemPicked &&
      log.panelSaysWhatSystemIs &&
      log.panelGermanPicked &&
      log.panelGerman &&
      log.offersThree &&
      log.germanPicked &&
      log.pageSaysDe &&
      log.settingsHead &&
      log.interfaceTab &&
      log.railGerman &&
      log.noEnglishHead &&
      log.nothingUnfilled &&
      log.keptDe &&
      log.statusGerman &&
      log.searchGerman &&
      log.backToSystem &&
      log.backEnglish &&
      log.keptSystem
  )
  return JSON.stringify(log, null, 1)
})()
