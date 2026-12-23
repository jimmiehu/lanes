// FIRST-RUN SETUP, WALKED: EVERY SCREEN, THEN THE FOLDER IT WROTE AND THE WINDOW IT OPENED.
//
// A first run opens the setup window instead of the folder dialog
// (src/main/setup.ts). This script runs twice, the way main runs it under
// LANES_SETUP: first in the setup window, where it takes the guided path a
// person new to all this would — Welcome → How it works → Claude → Folder →
// About you → House rules → Permissions → Ready — answering each, and checks
// the Ready screen lists what will be written and that nothing is there yet;
// then, once setup is done, in the main window, where it checks the window
// opened on Start here with /get-to-know-me waiting, unsent, in a new thread,
// in the light theme and English picked. What the setup window saw travels in
// localStorage (one origin, both windows); the files themselves are checked on
// disk afterwards (checks/setup-files.mjs).
//
// Red before: a first run asked for a folder with the system dialog and no more.
// Needs LANES_SETUP=1 (the manifest's env) and the empty fixture.
;(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const q = (sel) => document.querySelector(sel)
  const qa = (sel) => [...document.querySelectorAll(sel)]
  const click = (el) => el && el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  const until = async (fn, ms = 6000) => {
    const end = Date.now() + ms
    while (Date.now() < end) {
      const v = fn()
      if (v) return v
      await sleep(100)
    }
    return fn()
  }
  const type = (el, text) => {
    if (!el) return false
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, text)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  }
  const KEY = 'lanes-check-setup'

  /* ---------- the setup window ---------- */
  if (new URLSearchParams(location.search).get('setup') === '1') {
    const r = {}
    const step = () => q('[data-setup="1"]')?.dataset.setupStep
    const at = async (want) => (await until(() => step() === want)) === true || step() === want
    const next = async (want) => {
      await until(() => q('[data-setup-button="next"]') && !q('[data-setup-button="next"]').disabled)
      click(q('[data-setup-button="next"]'))
      return at(want)
    }
    // One answer in the interview: type it (or not), then Next or Skip, and wait for the next question.
    const answer = async (text, skip = false) => {
      const asked = (await until(() => q('[data-setup-question]'), 3000))?.dataset.setupQuestion
      if (text !== null) type(q('[data-setup-field="answer"]'), text)
      await sleep(80)
      click(q(`[data-setup-button="${skip ? 'skip' : 'answer'}"]`))
      // Claude "types" for a moment between questions; wait for the next one, or the end.
      await until(() => {
        const now = q('[data-setup-question]')?.dataset.setupQuestion
        return (now && now !== asked) || q('[data-setup-button="interview-yes"]')
      }, 3000)
    }
    r.opens = await at('welcome')
    // English, whatever the Mac says: the words below are checked in it.
    click(q('[data-setup-language="en"]'))
    await sleep(300)
    r.english = /Set up a new vault/.test(document.body.textContent)
    r.twoWaysIn = Boolean(q('[data-setup-button="start-new"]') && q('[data-setup-button="start-existing"]'))
    r.noContinueOnWelcome = !q('[data-setup-button="next"]')
    click(q('[data-setup-button="start-new"]'))
    r.idea = await at('idea')
    r.rail = qa('[data-setup-rail]').length === 7
    click(q('[data-setup-idea="1"]'))
    await sleep(100)
    r.ideaOpens = q('[data-setup-idea="1"]')?.getAttribute('aria-expanded') === 'true'
    r.claude = await next('claude')
    // The stand-in CLI answers: signed in.
    r.askedClaude = Boolean(await until(() => q('[data-setup-note="ready"]'), 8000))
    r.folder = await next('folder')
    // A place and a name: main plans the folder, and nothing is made yet.
    r.planned = Boolean(await until(() => !q('[data-setup-button="next"]')?.disabled, 4000))
    r.about = await next('about')
    await answer('Ada')
    await answer('Gardener, writing a book on the side')
    click(q('[data-setup-use="journal"]'))
    click(q('[data-setup-use="projects"]'))
    await sleep(100)
    await answer(null)
    await until(() => q('[data-setup-field="project-0"]'), 3000)
    type(q('[data-setup-field="project-0"]'), 'Garden')
    type(q('[data-setup-field="project-1"]'), 'Book')
    await sleep(100)
    await answer(null)
    click(q('[data-setup-length="short"]'))
    await sleep(100)
    await answer(null)
    await answer(null, true)
    r.interviewOffered = Boolean(await until(() => q('[data-setup-button="interview-yes"]'), 3000))
    click(q('[data-setup-button="interview-yes"]'))
    await sleep(200)
    r.saidBack = q('[data-setup-said="name"]')?.textContent === 'Ada' && /Skipped/.test(q('[data-setup-said="always"]')?.textContent ?? '')
    r.rules = await next('rules')
    // The rules, the folders and the routines, each with a sensible start.
    r.rulesOffered = qa('[data-setup-rule][data-on="1"]').length === 5 && q('[data-setup-rule="log"]')?.dataset.on === '0'
    click(q('[data-setup-rule="link"]'))
    click(q('[data-setup-rule="archive"]'))
    type(q('[data-setup-field="own"]'), 'Dates as 16 Dec 2026')
    await sleep(80)
    click(q('[data-setup-button="add-rule"]'))
    await sleep(150)
    r.layoutOffered = q('[data-setup-layout="projects"]')?.dataset.on === '1'
    const on = () => qa('[data-setup-skill][data-on="1"]').map((e) => e.dataset.setupSkill)
    // Picked for what was said (a journal, projects), the two wiki routines always.
    r.prePicked = ['add-source', 'tidy-up', 'daily-note', 'weekly-review', 'make-page'].every((id) => on().includes(id))
    click(q('[data-setup-skill="weekly-review"]'))
    await sleep(100)
    r.untickSkill = !on().includes('weekly-review')
    r.lanesUiOffered = Boolean(q('[data-setup-lanes-ui="1"]'))
    if (q('[data-setup-lanes-ui="1"]')?.dataset.on !== '1') click(q('[data-setup-lanes-ui="1"]'))
    r.perms = await next('perms')
    r.notesFreely = q('[data-setup-level="standard"]')?.dataset.on === '1' && q('[data-setup-perm="helpers"]')?.dataset.value === 'free'
    click(q('[data-setup-perm="web"] [data-setup-perm-value="free"]'))
    click(q('[data-setup-perm="delete"] [data-setup-perm-value="never"]'))
    await sleep(150)
    r.tuned = q('[data-setup-perm="web"]')?.dataset.value === 'free' && q('[data-setup-perm="delete"]')?.dataset.value === 'never'
    r.ready = await next('ready')
    await until(() => q('[data-setup-plan="1"]'))
    click(q('[data-setup-theme="light"]'))
    await sleep(200)
    const items = qa('[data-setup-item]').map((e) => `${e.dataset.setupItem}:${e.dataset.act}`)
    r.items = items
    const has = (p) => items.includes(`${p}:make`)
    r.planListsAll = [
      'inbox/',
      'projects/',
      'people/',
      'meetings/',
      'sources/',
      'daily/',
      '_templates/',
      'projects/Garden/',
      'projects/Book/',
      'Start here.md',
      'about-me.md',
      '_templates/daily.md',
      'ui/',
      'CLAUDE.md',
      '.claude/settings.json',
      '.claude/skills/'
    ].every(has)
    r.planLeavesOut = !items.some((i) => i.startsWith('archive/') || i.startsWith('log.md'))
    localStorage.setItem(KEY, JSON.stringify(r))
    // The window closes once the main one is up; the walk ends here.
    click(q('[data-setup-button="finish"]'))
    await until(() => document.documentElement.dataset.setupFinished === '1', 10000)
    r.finished = document.documentElement.dataset.setupFinished === '1'
    localStorage.setItem(KEY, JSON.stringify(r))
    return { setup: true, finished: r.finished }
  }

  /* ---------- the main window, after ---------- */
  const out = {}
  let walked = null
  try {
    walked = JSON.parse(localStorage.getItem(KEY) ?? 'null')
  } catch {}
  out.walked = walked
  // Start here, open as a note.
  out.startHere = Boolean(
    await until(() => qa('[data-pane]').some((p) => /Start here/.test(p.textContent) && /Welcome\. Lanes setup laid this folder out/.test(p.textContent)), 10000)
  )
  // The interview, waiting in a thread's composer and not sent.
  out.interviewWaits = Boolean(await until(() => qa('textarea').some((t) => t.value === '/get-to-know-me'), 6000))
  out.notSent = !qa('[data-pane]').some((p) => /1 turn/.test(p.textContent))
  // One blank thread, not two.
  out.oneNewThread = qa('[data-tab]').filter((e) => /^New thread$/.test(e.textContent.trim())).length <= 1
  const st = (await window.lanes.bootstrap()).state
  out.state = {
    theme: st.theme,
    safety: st.safety,
    language: st.language,
    newNoteFolder: st.newNoteFolder,
    lanes: (st.lanes ?? []).map((l) => `${l.name}:${l.folder}`)
  }
  out.stateOk =
    st.theme === 'light' &&
    st.safety === 'standard' &&
    st.language === 'en' &&
    st.newNoteFolder === 'inbox' &&
    JSON.stringify(out.state.lanes) === JSON.stringify(['Garden:projects/Garden', 'Book:projects/Book'])
  const skills = (await window.lanes.skills()).map((s) => s.id)
  out.skills = skills
  out.skillsOk = ['get-to-know-me', 'add-source', 'tidy-up', 'daily-note', 'make-page'].every((id) => skills.includes(id)) && !skills.includes('weekly-review')
  const about = await window.lanes.note('about-me.md')
  out.aboutOk = Boolean(about && /\*\*Name:\*\* Ada/.test(about.body) && /short and direct/.test(about.body))
  const claude = await window.lanes.note('CLAUDE.md')
  out.claudeOk = Boolean(
    claude && claude.body.includes('@about-me.md') && claude.body.includes('<!-- /lanes:setup -->') && claude.body.includes('## House rules') && claude.body.includes('Dates as 16 Dec 2026')
  )
  const w = walked ?? {}
  const steps = ['opens', 'english', 'twoWaysIn', 'noContinueOnWelcome', 'idea', 'rail', 'ideaOpens', 'claude', 'askedClaude', 'folder', 'planned', 'about', 'interviewOffered', 'saidBack', 'rules', 'rulesOffered', 'layoutOffered', 'prePicked', 'untickSkill', 'lanesUiOffered', 'perms', 'notesFreely', 'tuned', 'ready', 'planListsAll', 'planLeavesOut']
  out.walkOk = Boolean(walked) && steps.every((k) => w[k] === true)
  out.walkFailed = steps.filter((k) => w[k] !== true)
  out.pass = out.walkOk && out.startHere && out.interviewWaits && out.notSent && out.oneNewThread && out.stateOk && out.skillsOk && out.aboutOk && out.claudeOk
  return out
})()
