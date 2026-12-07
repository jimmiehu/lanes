// THE PAIRING CODE IS A QR CODE A CAMERA READS — src/shared/qr.ts.
//
// Settings → iPhone draws the pairing link as a QR code made here, with no
// library and no service. On 30 Nov 2026 every code below was read back by an
// independent decoder (jsQR 1.4.0) to the exact text it was made from, at
// versions 1, 5, 6, 8 and 10; the matrices are pinned here by their digest,
// so a change to the encoder that moves a single module is red. And what can
// be held without a decoder is held: the finder and timing patterns, the
// format bits in both of their places, the dark module, the Reed–Solomon
// arithmetic, and the longest link a code takes.
//
//   node --experimental-strip-types checks/qr.mjs
import { createHash } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const Q = await import(join(here, '..', 'src/shared/qr.ts'))

let pass = 0
let fail = 0
const ok = (name, good, detail = '') => {
  if (good) pass += 1
  else {
    fail += 1
    console.log(`  FAIL ${name}${detail ? `\n       ${detail}` : ''}`)
  }
}

const digest = (c) => createHash('sha256').update(c.modules.map((r) => r.map((b) => (b ? 1 : 0)).join('')).join('\n')).digest('hex').slice(0, 16)

const PINNED = [
  ['lanes://pair?h=100.101.102.103&p=7861&t=' + 'A'.repeat(43) + '&n=simons-mbp-box', 6, 6, '82f58e38567dd0ba'],
  ['x'.repeat(150), 8, 2, '9782fa7f0642d3e6'],
  ['z'.repeat(213), 10, 1, 'f6862dc828d614e5'],
  ['hi', 1, 2, '81240590f3a630b0']
]
for (const [text, version, mask, hash] of PINNED) {
  const c = Q.qrCode(text)
  ok(`“${text.slice(0, 24)}…” is the code a decoder read (v${version}, mask ${mask})`, c && c.version === version && c.mask === mask && digest(c) === hash, c ? `v${c.version} mask ${c.mask} ${digest(c)}` : 'null')
}
ok('214 bytes is past version 10, and makes no code', Q.qrCode('w'.repeat(214)) === null)

for (const text of ['hi', 'lanes://pair?h=100.64.0.1&p=7861&t=' + 'B'.repeat(43) + '&n=m', 'q'.repeat(200)]) {
  const c = Q.qrCode(text)
  const n = c.size
  const m = c.modules
  ok(`v${c.version} is ${c.version * 4 + 17} modules wide`, n === c.version * 4 + 17 && m.length === n && m.every((r) => r.length === n))
  const finder = (x0, y0) => {
    for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) {
      const d = Math.max(Math.abs(x - 3), Math.abs(y - 3))
      if (m[y0 + y][x0 + x] !== (d !== 2)) return false
    }
    return true
  }
  ok(`v${c.version}: three finder patterns`, finder(0, 0) && finder(n - 7, 0) && finder(0, n - 7))
  let timing = true
  for (let i = 8; i < n - 8; i++) timing &&= m[6][i] === (i % 2 === 0) && m[i][6] === (i % 2 === 0)
  ok(`v${c.version}: the timing patterns alternate`, timing)
  ok(`v${c.version}: the dark module`, m[n - 8][8] === true)
  const bits = Q.formatBits(c.mask)
  const bit = (i) => ((bits >>> i) & 1) === 1
  let first = true
  let second = true
  for (let i = 0; i <= 5; i++) first &&= m[i][8] === bit(i)
  first &&= m[7][8] === bit(6) && m[8][8] === bit(7) && m[8][7] === bit(8)
  for (let i = 9; i < 15; i++) first &&= m[8][14 - i] === bit(i)
  for (let i = 0; i < 8; i++) second &&= m[8][n - 1 - i] === bit(i)
  for (let i = 8; i < 15; i++) second &&= m[n - 15 + i][8] === bit(i)
  ok(`v${c.version}: the format bits, level M and mask ${c.mask}, in both places`, first && second)
}

// A block and its error correction divide by the generator: the remainder is nothing.
const div = Q.rsDivisor(18)
const data = Array.from({ length: 50 }, (_, i) => (i * 37 + 11) & 0xff)
const ecc = Q.rsRemainder(data, div)
ok('Reed–Solomon: data and its codewords leave no remainder', Q.rsRemainder(data.concat(ecc), div).every((b) => b === 0))
ok('GF(256): x·1 = x, and 2·0x80 wraps by the QR polynomial to 0x1D', Q.gfMul(0x57, 1) === 0x57 && Q.gfMul(2, 0x80) === 0x1d)

const link = 'lanes://pair?h=100.127.255.254&p=65535&t=' + 'C'.repeat(43) + '&n=' + 'm'.repeat(60)
ok('the longest pairing link takes a code', Q.qrCode(link) !== null, String(link.length))
ok('the SVG path draws dark runs only', /^(M\d+ \d+h\d+v1h-\d+z)+$/.test(Q.qrPath(Q.qrCode('hi'))))

console.log(`qr: ${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
