// FIRST-RUN SETUP, WALKED: EVERY SCREEN, THEN THE FOLDER IT WROTE AND THE WINDOW IT OPENED.
//
// A first run opens the setup window instead of the folder dialog
// (src/main/setup.ts). This script runs twice, the way main runs it under
// LANES_SETUP: first in the setup window, where it walks Welcome → Claude Code
// → Folder → Structure → About you → Skills → Look → Ready as a person would,
// answering each, and checks the Ready screen lists what will be written and
// that nothing is there yet; then, once setup is done, in the main window,
// where it checks the window opened on Start here with /get-to-know-me waiting,
// unsent, in a new thread, in the light theme and English picked. What the
// setup window saw travels in localStorage (one origin, both windows); the
// files themselves are checked on disk afterwards (checks/setup-files.mjs).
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
    const next = async (want) => {
      click(q('[data-setup-button="next"]'))
      return (await until(() => step() === want)) === true || step() === want
    }
    r.opens = (await until(() => step() === 'welcome')) === true || step() === 'welcome'
    r.rail = qa('[data-setup-rail]').length === 8
    // English, whatever the Mac says: the words below are checked in it.
    click(q('[data-setup-language="en"]'))
    await sleep(300)
    r.english = /Set up/i.test(document.body.textContent)
    r.noContinueOnWelcome = !q('[data-setup-button="next"]')
    click(q('[data-setup-button="start"]'))
    r.claude = (await until(() => step() === 'claude')) === true || step() === 'claude'
    // The stand-in CLI answers: signed in, or at least asked.
    r.askedClaude = Boolean(await until(() => q('[data-setup-note="ready"], [data-setup-note="signed-out"], [data-setup-note="missing"], [data-setup-note="unknown"]'), 8000))
    r.folder = await next('folder')
    // No folder yet: Continue waits for one.
    r.waitsForFolder = q('[data-setup-button="next"]')?.disabled === true
    click(q('[data-setup-button="pick"]'))
    r.picked = Boolean(await until(() => q('[data-setup-note="folder"]')))
    r.structure = await next('structure')
    // An empty folder is offered a layout, every starter folder ticked.
    r.layoutOffered = q('[data-setup-layout="1"]')?.dataset.on === '1' && qa('[data-setup-role][data-on="1"]').length === 5
    // People untouched; two things worked on.
    click(q('[data-setup-role="people"]'))
    await sleep(100)
    r.untick = q('[data-setup-role="people"]')?.dataset.on === '0'
    type(q('[data-setup-field="project-0"]'), 'Garden')
    type(q('[data-setup-field="project-1"]'), 'Book')
    await sleep(200)
    r.about = await next('about')
    type(q('[data-setup-field="name"]'), 'Ada')
    type(q('[data-setup-field="work"]'), 'Gardener, writing a book on the side')
    click(q('[data-setup-use="journal"]'))
    click(q('[data-setup-use="pages"]'))
    click(q('[data-setup-length="short"]'))
    await sleep(200)
    r.skills = await next('skills')
    const on = () => qa('[data-setup-skill][data-on="1"]').map((e) => e.dataset.setupSkill)
    // Picked for what was said: a journal and pages.
    r.prePicked = ['get-to-know-me', 'daily-note', 'weekly-review', 'make-page'].every((id) => on().includes(id)) && !on().includes('meeting-notes')
    click(q('[data-setup-skill="weekly-review"]'))
    await sleep(100)
    r.untickSkill = !on().includes('weekly-review')
    r.look = await next('look')
    click(q('[data-setup-theme="light"]'))
    click(q('[data-setup-hl="green"]'))
    r.lanesUiOffered = Boolean(q('[data-setup-lanes-ui="1"]'))
    if (q('[data-setup-lanes-ui="1"]')?.dataset.on !== '1') click(q('[data-setup-lanes-ui="1"]'))
    await sleep(200)
    r.ready = await next('ready')
    await until(() => q('[data-setup-plan="1"]'))
    const items = qa('[data-setup-item]').map((e) => `${e.dataset.setupItem}:${e.dataset.act}`)
    r.items = items
    const has = (p) => items.includes(`${p}:make`)
    r.planListsAll = [
      'inbox/',
      'projects/',
      'daily/',
      '_templates/',
      'projects/Garden/',
      'projects/Book/',
      'Start here.md',
      'about-me.md',
      '_templates/daily.md',
      '.claude/skills/get-to-know-me/SKILL.md',
      '.claude/skills/daily-note/SKILL.md',
      '.claude/skills/make-page/SKILL.md',
      'ui/',
      'CLAUDE.md'
    ].every(has)
    r.planLeavesOut = !items.some((i) => i.startsWith('people/') || i.includes('weekly-review'))
    localStorage.setItem(KEY, JSON.stringify(r))
    // The window closes once the main one is up; the walk ends here.
    click(q('[data-setup-button="finish"]'))
    await until(() => document.documentElement.dataset.setupFinished === '1', 8000)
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
    highlight: st.highlight,
    language: st.language,
    newNoteFolder: st.newNoteFolder,
    lanes: (st.lanes ?? []).map((l) => `${l.name}:${l.folder}`)
  }
  out.stateOk =
    st.theme === 'light' &&
    st.highlight === 'green' &&
    st.language === 'en' &&
    st.newNoteFolder === 'inbox' &&
    JSON.stringify(out.state.lanes) === JSON.stringify(['Garden:projects/Garden', 'Book:projects/Book'])
  const skills = (await window.lanes.skills()).map((s) => s.id)
  out.skills = skills
  out.skillsOk = ['get-to-know-me', 'daily-note', 'make-page'].every((id) => skills.includes(id)) && !skills.includes('weekly-review')
  const about = await window.lanes.note('about-me.md')
  out.aboutOk = Boolean(about && /\*\*Name:\*\* Ada/.test(about.body) && /short and direct/.test(about.body))
  const claude = await window.lanes.note('CLAUDE.md')
  out.claudeOk = Boolean(claude && claude.body.includes('@about-me.md') && claude.body.includes('<!-- /lanes:setup -->'))
  const w = walked ?? {}
  const steps = ['opens', 'rail', 'english', 'noContinueOnWelcome', 'claude', 'askedClaude', 'folder', 'waitsForFolder', 'picked', 'structure', 'layoutOffered', 'untick', 'about', 'skills', 'prePicked', 'untickSkill', 'look', 'lanesUiOffered', 'ready', 'planListsAll', 'planLeavesOut']
  out.walkOk = Boolean(walked) && steps.every((k) => w[k] === true)
  out.walkFailed = steps.filter((k) => w[k] !== true)
  out.pass = out.walkOk && out.startHere && out.interviewWaits && out.notSent && out.oneNewThread && out.stateOk && out.skillsOk && out.aboutOk && out.claudeOk
  return out
})()
