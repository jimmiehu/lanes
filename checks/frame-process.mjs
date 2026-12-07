// AN ARTIFACT'S PAGE RUNS IN A PROCESS OF ITS OWN — read off a driven run's log.
//
// With LANES_DEBUG_FRAMES, main says, for each frame inside the window as it
// loads, the operating-system process it runs in and the window's own
// (src/main/index.ts). An artifact's page is served under a scheme of its own,
// a site of its own to Chromium, so it is put in a renderer process apart from
// the app's page — the bridge, the app's memory and its page are in another
// process altogether. This holds the run to that: at least one artifact frame
// was seen, and every one ran apart from the window.
//
// Run by checks/manifest.json after artifact-sandbox.js, on its log:
//
//   node checks/frame-process.mjs /private/tmp/lanes-check-logs/artifact-sandbox.log
import { readFileSync } from 'node:fs'

const file = process.argv[2]
let text = ''
try {
  text = readFileSync(file, 'utf8')
} catch (err) {
  console.log(`frame-process: no log to read at ${file}: ${err.message}`)
  process.exit(1)
}
const frames = [...text.matchAll(/^\[frames\] (lanes-artifact:\S*) os=(\d+) window=(\d+)$/gm)].map((m) => ({
  url: m[1],
  os: Number(m[2]),
  window: Number(m[3])
}))
const together = frames.filter((f) => !f.os || f.os === f.window)
for (const f of together) console.log(`  FAIL ${f.url} ran in the window's own process (${f.os})`)
if (!frames.length) console.log('  FAIL no artifact frame was seen (was LANES_DEBUG_FRAMES set?)')
console.log(`frame-process: ${frames.length} artifact frame${frames.length === 1 ? '' : 's'} seen, ${together.length} in the window's process`)
process.exit(frames.length && !together.length ? 0 : 1)
