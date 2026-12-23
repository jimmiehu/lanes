#!/usr/bin/env node
// STANDS IN FOR whisper.cpp's whisper-cli in a driven check (checks/recordings.js).
// The "sound" it is handed is a few bytes and then JSON, {"t": [[from, to, words]…]}:
// it writes those as whisper-cli's -oj file would, telling its progress as it goes,
// and stops with an error when the sound says FAIL.
import { readFileSync, writeFileSync } from 'node:fs'
const a = process.argv.slice(2)
const arg = (k) => a[a.indexOf(k) + 1]
const said = readFileSync(arg('-f'), 'utf8')
if (said.includes('FAIL')) {
  console.error('error: failed to read the model')
  process.exit(3)
}
console.error('whisper_print_progress_callback: progress =  50%')
const segs = JSON.parse(said.slice(said.indexOf('{'))).t
const transcription = segs.map(([from, to, text]) => ({ offsets: { from, to }, text: ' ' + text }))
writeFileSync(arg('-of') + '.json', JSON.stringify({ result: { language: 'de' }, transcription }))
console.error('whisper_print_progress_callback: progress = 100%')
