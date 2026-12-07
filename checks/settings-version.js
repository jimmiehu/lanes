// SETTINGS SAYS WHICH LANES THIS IS: the version, and the build it came from.
//
// "Am I running the newest Lanes?" is answered where you would look for it:
// at the foot of Settings (⌘,), and at the foot of the full Settings' rail
// beside its sections. Both say `Lanes <version>` — package.json's, the number
// a release on GitHub carries — and `build <commit>`, the commit the app was
// built from, with a `+` when its tree had changes. The version is held to
// Electron's own reading of package.json, which it puts in the user agent
// (`lanes/<version>`), so the label is not just agreeing with itself.
//
// Red before: neither says a version; the rail says only `build <commit>`.
// Writes nothing; spends no turns.
;(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const click = (el) => el && el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  const key = (k, opts = {}) =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...opts }))
  const q = (sel) => document.querySelector(sel)
  const log = {}
  await sleep(2600)

  log.electronSays = /\blanes\/(\S+)/i.exec(navigator.userAgent)?.[1] ?? null
  const BUILD = /^build ([0-9a-f]{7,40}\+?|local)$/
  // One place's line: what it says, and that all of it can be seen.
  const read = (where) => {
    const line = q(`[data-version-line="${where}"]`)
    const version = line?.querySelector('[data-version]')
    const build = line?.querySelector('[data-build]')
    const shown = (el) => Boolean(el) && el.getBoundingClientRect().height > 0 && el.scrollWidth <= el.clientWidth + 1
    return {
      version: version?.textContent ?? null,
      build: build?.textContent ?? null,
      saysTheVersion: Boolean(log.electronSays) && version?.textContent === `Lanes ${log.electronSays}`,
      saysTheBuild: BUILD.test(build?.textContent ?? ''),
      allOfItShown: shown(version) && shown(build)
    }
  }

  key(',', { metaKey: true })
  await sleep(600)
  log.panel = read('panel')

  click(q('[data-settings-more="1"]'))
  await sleep(600)
  log.rail = read('rail')

  // Both say the same thing about the same app.
  log.same = log.panel.version === log.rail.version && log.panel.build === log.rail.build

  log.pass = Boolean(
    log.electronSays &&
      log.panel.saysTheVersion &&
      log.panel.saysTheBuild &&
      log.panel.allOfItShown &&
      log.rail.saysTheVersion &&
      log.rail.saysTheBuild &&
      log.rail.allOfItShown &&
      log.same
  )
  return JSON.stringify(log, null, 1)
})()
