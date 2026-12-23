// STARTED ON YOUR IPHONE: THE CARD WHEN YOU ARE BACK AT THE MAC.
//
// Threads the phone starts run here and land in the rail; the window offers
// the ones not opened here yet in a small card when you come back to the Mac
// (src/shared/fromPhone.ts, src/main/fromPhone.ts, components/FromPhone.tsx).
// The phone is stood in for through the link's own door (`lanes-check:phone-start
// <words>`, link.ts `askAsPhone`), and a return by `lanes-check:back`, as an
// unlock says it. Holds that:
//
//  1. a thread the phone starts goes on main's list, and no card comes up
//     while you sit at the Mac: it waits for you to come back;
//  2. back at the Mac, the card offers it, by the rail's name for it — the
//     name the Mac gave it, since a thread the phone starts is named too;
//  3. a second thread started while the card is up joins it, newest first,
//     and the button says "Open both here";
//  4. Open both opens each in a tab of its own in the thread pane, the newest
//     in front; the card goes, and the list is empty;
//  5. a third, offered at the next return and let go with Not now: the card
//     goes, the list is empty, and the thread is still in the rail;
//  6. a fourth, offered at the next return, then opened from the rail instead:
//     the card goes by itself, since it is opened here;
//  7. coming back with nothing on the list raises no card.
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const until = async (fn, ms) => {
    for (let t = 0; t < ms; t += 250) {
      if (await fn()) return true
      await sleep(250)
    }
    return Boolean(await fn())
  }
  const card = () => document.querySelector('[data-from-phone]')
  const rows = () => [...document.querySelectorAll('[data-from-phone-row]')].map((el) => el.getAttribute('data-from-phone-row'))
  const list = async () => (await window.lanes.fromPhone()).map((x) => x.id)
  const railRow = (id) => document.querySelector(`[data-rail-row="chat"][data-rail-id="${CSS.escape(id)}"]`)
  const click = (el) => el && el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  const tabs = async () => (await window.lanes.bootstrap()).state
  /** The phone starts a thread; its id, once main has it on the list. */
  const phoneStarts = async (words) => {
    const before = await list()
    console.log(`lanes-check:phone-start ${words}`)
    let id = null
    await until(async () => {
      id = (await list()).find((x) => !before.includes(x)) ?? null
      return Boolean(id)
    }, 15000)
    return id
  }
  const log = {}
  await sleep(2600)

  log.noCardAtStart = !card()

  // 1. Started from the phone while you sit here: on the list, no card.
  const a = await phoneStarts('Pick up the allotment plan where we left it')
  log.onList = Boolean(a)
  // In the rail first (the stand-in answers, the sweep brings it in), so the
  // card would have something to show if it came up.
  log.inRail = await until(() => Boolean(railRow(a)), 20000)
  await sleep(1500)
  log.waitsForReturn = !card()

  // 2. Back at the Mac: the card offers it.
  console.log('lanes-check:back')
  log.cardOnBack = await until(() => Boolean(card()), 6000)
  log.offersIt = JSON.stringify(rows()) === JSON.stringify([a])
  log.saysOne = /A thread started on your iPhone/.test(card()?.textContent ?? '')
  // By the rail's name for it, which is the name the Mac gave it once the
  // first answer was in (index.ts `nameFromPhone`): the stand-in's namer
  // answers "Stand-in thread". Not the first words, which it went by before.
  log.namedAsRail = await until(
    () => /Stand-in thread/.test(card()?.textContent ?? '') && /Stand-in thread/.test(railRow(a)?.textContent ?? ''),
    8000
  )

  // 3. A second one, while the card is up: it joins it, newest first.
  const b = await phoneStarts('Order the bike light, the cheaper one')
  log.second = Boolean(b)
  log.joins = await until(() => JSON.stringify(rows()) === JSON.stringify([b, a]), 20000)
  log.saysTwo = /2 threads started on your iPhone/.test(card()?.textContent ?? '')
  log.openBoth = document.querySelector('[data-from-phone-open-all]')?.textContent ?? ''

  // 4. Open both: a tab each in the thread pane, the newest in front.
  click(document.querySelector('[data-from-phone-open-all]'))
  log.cardGoesOnOpen = await until(() => !card(), 6000)
  log.listEmptyAfterOpen = await until(async () => (await list()).length === 0, 6000)
  log.bothInTabs = await until(async () => {
    const st = await tabs()
    const ids = st.tabs[0].filter((t) => t.kind === 'chat').map((t) => t.id)
    return ids.includes(a) && ids.includes(b)
  }, 8000)
  {
    const st = await tabs()
    log.newestInFront = st.tabs[0][st.activeTab[0]]?.id === b
  }

  // 5. A third, let go with Not now: still in the rail.
  const c = await phoneStarts('Note what the plumber said about the boiler')
  await until(() => Boolean(railRow(c)), 20000)
  log.noCardWhileHere = !card()
  console.log('lanes-check:back')
  log.cardForThird = await until(() => JSON.stringify(rows()) === JSON.stringify([c]), 6000)
  click(document.querySelector('[data-from-phone-not-now]'))
  log.cardGoesOnNotNow = await until(() => !card(), 4000)
  log.listEmptyAfterNotNow = await until(async () => (await list()).length === 0, 4000)
  log.stillInRail = Boolean(railRow(c))

  // 6. A fourth, opened from the rail: the card goes by itself.
  const d = await phoneStarts('Draft the reply to the allotment society')
  await until(() => Boolean(railRow(d)), 20000)
  console.log('lanes-check:back')
  log.cardForFourth = await until(() => JSON.stringify(rows()) === JSON.stringify([d]), 6000)
  click(railRow(d))
  log.cardGoesWhenOpenedElsewhere = await until(() => !card(), 8000)
  log.listEmptyAfterRail = await until(async () => (await list()).length === 0, 4000)

  // 7. Back with nothing on the list: no card.
  console.log('lanes-check:back')
  await sleep(1500)
  log.noCardWithNothing = !card()

  log.pass =
    log.noCardAtStart &&
    log.onList &&
    log.inRail &&
    log.waitsForReturn &&
    log.cardOnBack &&
    log.offersIt &&
    log.saysOne &&
    log.namedAsRail &&
    log.second &&
    log.joins &&
    log.saysTwo &&
    log.openBoth === 'Open both here' &&
    log.cardGoesOnOpen &&
    log.listEmptyAfterOpen &&
    log.bothInTabs &&
    log.newestInFront &&
    log.noCardWhileHere &&
    log.cardForThird &&
    log.cardGoesOnNotNow &&
    log.listEmptyAfterNotNow &&
    log.stillInRail &&
    log.cardForFourth &&
    log.cardGoesWhenOpenedElsewhere &&
    log.listEmptyAfterRail &&
    log.noCardWithNothing
  return log
})()
