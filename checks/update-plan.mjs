// What a development run would have installed, read after it quit.
//
// src/main/update.ts swaps nothing in development — the bundle would be
// Electron's — and writes what it would have done to its follow home instead.
// update-ready.js and update-quit.js run this after the app has gone, to hold
// that to the install they mean: a restart that reopens, or a quit that does
// not — with "Installing the update" shown while it was prepared (its picture
// kept as installing.png), and the note for the next launch left
// (install.json).
//
//   node checks/update-plan.mjs <follow home> reopen|quit
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const [home, want] = process.argv.slice(2)
const file = join(home ?? '', 'swap-plan.json')
const ready = JSON.parse(readFileSync(join(home, 'ready.json'), 'utf8'))
const plan = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null
const mark = existsSync(join(home, 'install.json')) ? JSON.parse(readFileSync(join(home, 'install.json'), 'utf8')) : null
const shot = join(home, 'installing.png')
const checks = {
  // The install it means: a restart that reopens, or a quit that does not.
  planned: plan !== null && plan.from === ready.app && plan.reopen === (want === 'reopen'),
  // "Installing the update" was on screen while it was prepared, and what it showed is kept.
  shown: plan?.shown === true && existsSync(shot) && statSync(shot).size > 1000,
  // The note the next launch reads: from this app, to the update, with what it brings.
  marked: mark !== null && mark.to === ready.commit && typeof mark.from === 'string' && Array.isArray(mark.notes) && mark.notes.length === 2 && mark.reopen === (want === 'reopen')
}
const good = Object.values(checks).every(Boolean)
console.log(JSON.stringify({ want, plan, mark, checks, pass: good }))
process.exit(good ? 0 : 1)
