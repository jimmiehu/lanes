// A GUARDED QUESTION READS AS PLAIN WORDS, AND ITS ANSWER IS A QUIET LINE.
//
// Before: a refused command came up as "ASKS TO / Run a command" with the raw
// command in mono, and the yes went back to the CLI as a message in the
// reader's own voice ("Approved. Go ahead with Bash: wc -w …"), so code sat
// in the thread as their bubble, on the Mac and on the phone.
//
// Now: the card says what Claude wants in Claude's own words (the Bash
// description), the command waits behind Show command, and the buttons are
// Allow, Always allow <what> and No. Always allow writes a rule into the
// vault's .claude/settings.json (the runner's `after` reads it back), so the
// same command does not ask again. A delete never offers "from now on". Each
// answer leaves one quiet line, never a bubble.
//
// Wants the `ask` stand-in and safety Guarded (manifest).
;(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const click = (el) => el && el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  const pane = () => document.querySelector('[data-pane="0"]')
  const set = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set
  const ask = () => pane()?.querySelector('[data-ask]')
  const text = () => pane()?.innerText ?? ''
  const count = (re) => (text().match(re) ?? []).length
  const until = async (fn, tries = 60) => {
    for (let i = 0; i < tries; i += 1) {
      if (fn()) return true
      await sleep(250)
    }
    return false
  }
  const send = async (words) => {
    const c = pane().querySelector('textarea')
    c.focus()
    set.call(c, words)
    c.dispatchEvent(new Event('input', { bubbles: true }))
    await sleep(200)
    c.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
  }
  const log = {}
  await sleep(2600)

  // --- one: a word count, asked in plain words ---
  await send('How long is each chapter?')
  log.asked = await until(() => Boolean(ask()))
  const card = ask()
  log.title = card?.querySelector('[data-ask-title]')?.textContent ?? null
  log.plainWords = log.title === 'Count the words in each chapter'
  log.commandHidden = Boolean(card) && !/wc -w/.test(card.innerText) && !card.querySelector('[data-ask-cmd]')
  log.noOldCard = !/ASKS TO/.test(text())
  click(card?.querySelector('[data-ask-more]'))
  await sleep(200)
  log.cmdShown = ask()?.querySelector('[data-ask-cmd]')?.textContent ?? null
  log.showCommandWorks = /wc -w chapters\/\*\.md/.test(log.cmdShown ?? '')
  const always = ask()?.querySelector('[data-ask-answer="always"]')
  log.alwaysSays = always?.textContent ?? null
  log.alwaysNamesIt = /word counts/.test(log.alwaysSays ?? '')

  click(always)
  log.answered = await until(() => /Counted: 1,204 words\./.test(text()))
  log.cardGone = !ask()
  const quiet = pane().querySelector('[data-quiet="always"]')
  log.quietSays = quiet?.innerText ?? null
  log.quietLine = /Allowed from now on/.test(log.quietSays ?? '')
  log.noBubble = !/Approved/.test(text())

  // --- two: the same command again does not ask ---
  await sleep(800)
  await send('And how long is each chapter now?')
  let askedAgain = false
  const second = await until(() => {
    if (ask()) askedAgain = true
    return count(/Counted: 1,204 words\./g) >= 2
  })
  log.secondRanWithoutAsking = second && !askedAgain

  // --- three: a delete asks, offers no "from now on", and a no is a quiet line ---
  await sleep(800)
  await send('Please tidy the drafts.')
  log.deleteAsked = await until(() => Boolean(ask()))
  log.deleteTitle = ask()?.querySelector('[data-ask-title]')?.textContent ?? null
  log.deleteNoAlways = Boolean(ask()) && !ask().querySelector('[data-ask-answer="always"]')
  click(ask()?.querySelector('[data-ask-answer="no"]'))
  log.leftIt = await until(() => /All right, I left it\./.test(text()))
  log.deniedLine = /Not allowed\. Claude carries on without it\./.test(
    pane().querySelector('[data-quiet="denied"]')?.innerText ?? ''
  )
  log.noDenialBubble = !/No — do not/.test(text())

  log.pass =
    log.asked &&
    log.plainWords &&
    log.commandHidden &&
    log.noOldCard &&
    log.showCommandWorks &&
    log.alwaysNamesIt &&
    log.answered &&
    log.cardGone &&
    log.quietLine &&
    log.noBubble &&
    log.secondRanWithoutAsking &&
    log.deleteAsked &&
    log.deleteNoAlways &&
    log.leftIt &&
    log.deniedLine &&
    log.noDenialBubble
  return JSON.stringify(log, null, 1)
})()
