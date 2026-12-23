// For --shot: the card that offers threads started on the iPhone, as it stands
// when you come back to the Mac with three of them waiting (see from-phone.js
// for what it holds). Passes once the card shows all three.
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const until = async (fn, ms) => {
    for (let t = 0; t < ms; t += 250) {
      if (await fn()) return true
      await sleep(250)
    }
    return Boolean(await fn())
  }
  const list = async () => (await window.lanes.fromPhone()).map((x) => x.id)
  const railRow = (id) => document.querySelector(`[data-rail-row="chat"][data-rail-id="${CSS.escape(id)}"]`)
  await sleep(2600)
  const words = [
    'What does the allotment society want by Friday',
    'Order the bike light, the cheaper one',
    'Draft a reply to Grace about the reading list'
  ]
  for (const w of words) {
    const n = (await list()).length
    console.log(`lanes-check:phone-start ${w}`)
    await until(async () => (await list()).length > n, 15000)
    await sleep(400)
  }
  const ids = await list()
  await until(() => ids.every((id) => railRow(id)), 25000)
  console.log('lanes-check:back')
  const shown = await until(() => document.querySelectorAll('[data-from-phone-row]').length === 3, 6000)
  await sleep(1400)
  return { pass: shown, rows: document.querySelectorAll('[data-from-phone-row]').length }
})()
