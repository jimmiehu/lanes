// THE QUICK PROMPT: A FEW WORDS FROM ANYWHERE, INTO A THREAD.
//
//  - Its key (the Shortcuts menu's item, as its accelerator runs it) brings
//    up the panel: a field, empty, with the caret in it, and under it New
//    thread chosen and the thread open in Lanes named beside it. Main was told
//    which thread that is.
//  - ↵ starts a new thread with the words, in the threads' pane, sent at
//    once; the panel goes away and its field is empty after.
//  - ⌘↵ sends the words to the thread the panel named instead, past its
//    composer: a draft waiting there stays as it was, and no tab is added.
//  - esc puts it away and keeps the words; up again, they are there, and New
//    thread is chosen again. ⇥ moves the choice to the open thread, and ↵
//    then sends there.
//  - ⇧↵ is a new line, not a send. Words that are only space send nothing.
//  - The key pressed while it is up puts it away.
//  - Shortcuts and keys has its key, ⌃⇧Space to start, on a row of its own,
//    always anywhere; the state file keeps it.
//
// Wants the stand-in CLI (`ok`), the sample vault and a fresh state. Red
// before: no quick prompt — no panel, no `devQuick`.
;(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const pane = (i) => document.querySelector(`[data-pane="${i}"]`)
  const waitFor = async (test, ms = 8000) => {
    for (let t = 0; t < ms && !(await test()); t += 50) await sleep(50)
    return Boolean(await test())
  }
  const click = (el) => el?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  const keydown = (init, on = window) => on.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))
  const cmd = (k) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, metaKey: true, bubbles: true, cancelable: true }))
  const composer = () => pane(0)?.querySelector('textarea') ?? null
  const setComposer = async (text) => {
    const c = composer()
    if (!c) return false
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(c, text)
    c.dispatchEvent(new Event('input', { bubbles: true }))
    await sleep(200)
    return true
  }
  const tabs = () => pane(0)?.querySelectorAll('[data-tab-index]').length ?? 0
  const said = (text) => [...(pane(0)?.querySelectorAll('[data-msg-role="you"]') ?? [])].some((m) => m.textContent.includes(text))
  const quick = (op, arg) => window.lanes.devQuick(op, arg)
  const probe = () => quick('probe')
  const up = async () => (await probe())?.visible === true
  const state = async () => (await window.lanes.bootstrap()).state
  const log = {}
  await sleep(2000)

  /* ---------- a thread open in Lanes ---------- */

  cmd('t')
  await sleep(600)
  await setComposer('The thread that is open')
  keydown({ key: 'Enter' }, composer())
  log['a thread open to start with'] = await waitFor(() => said('The thread that is open'), 8000)
  await sleep(1500)
  const startTabs = tabs()

  /* ---------- up, by its key ---------- */

  console.log('lanes-check:edge _prompt')
  log['its key brings the panel up'] = await waitFor(up, 4000)
  let p = await probe()
  log['the field empty, the caret in it'] = p.page?.text === '' && p.page?.focused === true
  log['New thread chosen'] = p.page?.chosen === 'new'
  log['the open thread named beside it'] = typeof p.page?.open === 'string' && p.page.open.length > 0 && p.shown?.id?.length === 36
  log.shown = JSON.stringify(p.shown)
  log['it stands across the screen, a quarter down'] = p.bounds?.width === 620 && p.bounds?.y > 0

  /* ---------- ↵: a new thread ---------- */

  await quick('type', 'Plan the week')
  await sleep(150)
  await quick('type', '{shift+enter}')
  await quick('type', 'with Friday free')
  await sleep(250)
  p = await probe()
  log['⇧↵ is a new line, not a send'] = p.visible === true && p.page?.text === 'Plan the week\nwith Friday free'
  log['the card grows with its words'] = Array.isArray(p.page?.card) && p.page.card[1] > 100
  await sleep(300)
  await quick('shot', 'panel')
  await quick('type', '{enter}')
  log['↵: the panel goes away'] = await waitFor(async () => !(await up()), 3000)
  log['↵: a new thread, in a tab of its own'] = await waitFor(() => tabs() === startTabs + 1, 4000)
  log['↵: its words sent at once'] = await waitFor(() => said('Plan the week'), 8000)
  p = await probe()
  log['the field empty after'] = p.page?.text === ''
  await sleep(1500)

  /* ---------- ⌘↵: into the open thread, past its draft ---------- */

  await setComposer('A draft of my own')
  const before = tabs()
  console.log('lanes-check:edge _prompt')
  await waitFor(up, 4000)
  p = await probe()
  log['up again: the open thread is now the new one'] = p.shown?.id && p.shown.id !== JSON.parse(log.shown)?.id
  await quick('type', 'And Monday too')
  await sleep(150)
  await quick('type', '{meta+enter}')
  log['⌘↵: the panel goes away'] = await waitFor(async () => !(await up()), 3000)
  log['⌘↵: the words in the open thread'] = await waitFor(() => said('And Monday too'), 8000)
  log['⌘↵: no tab added'] = tabs() === before
  log['⌘↵: the draft in its composer stays'] = composer()?.value === 'A draft of my own'
  await sleep(1200)

  /* ---------- esc keeps the words; ⇥ moves the choice ---------- */

  console.log('lanes-check:edge _prompt')
  await waitFor(up, 4000)
  await quick('type', 'Words for later')
  await sleep(150)
  await quick('type', '{esc}')
  log['esc: put away'] = await waitFor(async () => !(await up()), 3000)
  log['esc: nothing sent'] = !said('Words for later')
  await sleep(300)
  console.log('lanes-check:edge _prompt')
  await waitFor(up, 4000)
  p = await probe()
  log['up again: the words kept'] = p.page?.text === 'Words for later'
  log['up again: New thread chosen again'] = p.page?.chosen === 'new'
  await quick('type', '{tab}')
  await sleep(200)
  p = await probe()
  log['⇥: the open thread chosen'] = p.page?.chosen === 'open'
  await quick('shot', 'open-chosen')
  const before2 = tabs()
  await quick('type', '{enter}')
  log['⇥ then ↵: into the open thread'] = await waitFor(() => said('Words for later'), 8000)
  log['⇥ then ↵: no tab added'] = tabs() === before2
  await sleep(1000)

  /* ---------- space is no words; the key again puts it away ---------- */

  console.log('lanes-check:edge _prompt')
  await waitFor(up, 4000)
  await quick('type', '   ')
  await quick('type', '{enter}')
  await sleep(500)
  log['only space: nothing sent, still up'] = (await up()) && tabs() === before2
  await sleep(300)
  console.log('lanes-check:edge _prompt')
  log['the key again: put away'] = await waitFor(async () => !(await up()), 3000)

  /* ---------- its key in Shortcuts and keys ---------- */

  console.log('lanes-check:edge _edit')
  const panel = () => document.querySelector('.em-ed.on')
  await waitFor(() => Boolean(panel()), 3000)
  const row = panel()?.querySelector('[data-edge-erow="_prompt"]')
  log['Shortcuts and keys: a row of its own'] = Boolean(row)
  log['with its key'] = /⌃.*⇧.*Space|⌃.*⇧.*Leertaste/.test(row?.querySelector('[data-rec]')?.textContent ?? '') || /Space|Leertaste/.test(row?.textContent ?? '')
  log['always anywhere'] = Boolean(row?.querySelector('[data-edge-prompt-globe].on'))
  await sleep(400)
  console.log('lanes-check:shot keys')
  await sleep(300)
  click(panel()?.querySelector('.em-done'))
  await waitFor(() => !panel(), 2000)
  log['kept in the state file'] = (await state()).edgeMenu?.promptKey === '⌃⇧Space'

  // The panel up once more, with words, for the check's own picture beside the window's.
  console.log('lanes-check:edge _prompt')
  await waitFor(up, 4000)
  await quick('type', 'Draft the release notes for Lanes 0.3')
  await sleep(400)
  await quick('shot', 'final')

  const pass = Object.entries(log).every(([k, v]) => ['shown'].includes(k) || v === true)
  return { ...log, errs: window.__errs, pass }
})()
