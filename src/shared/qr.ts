/**
 * A QR CODE, MADE HERE: THE PAIRING LINK, DRAWN FOR THE PHONE'S CAMERA.
 *
 * Settings → iPhone shows the pairing link (src/shared/link.ts) as a QR code
 * the phone scans. Lanes depends on nothing to draw it and asks no service:
 * this is the standard (ISO/IEC 18004) cut down to what a pairing link needs —
 * byte mode, error correction level M, versions 1 to 10 (up to 213 bytes) —
 * and nothing else. Pure, so checks/qr.mjs can read the codes back.
 *
 * The layout, the Reed–Solomon arithmetic and the mask rules follow the
 * standard as Project Nayuki's QR Code generator (MIT) sets it out.
 */

export interface QrCode {
  size: number
  /** modules[y][x], true for dark. */
  modules: boolean[][]
  version: number
  mask: number
}

/** Level M, versions 1–10: error correction codewords per block, and blocks. */
const ECC_PER_BLOCK = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26]
const BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5]
/** Format bits for level M. */
const LEVEL_M = 0

export const QR_MAX_VERSION = 10

function rawModules(ver: number): number {
  let n = (16 * ver + 128) * ver + 64
  if (ver >= 2) {
    const align = Math.floor(ver / 7) + 2
    n -= (25 * align - 10) * align - 55
    if (ver >= 7) n -= 36
  }
  return n
}

function dataCodewords(ver: number): number {
  return Math.floor(rawModules(ver) / 8) - ECC_PER_BLOCK[ver] * BLOCKS[ver]
}

function alignmentPositions(ver: number): number[] {
  if (ver === 1) return []
  const count = Math.floor(ver / 7) + 2
  const size = ver * 4 + 17
  const step = Math.ceil((ver * 4 + 4) / (count * 2 - 2)) * 2
  const out = [6]
  for (let pos = size - 7; out.length < count; pos -= step) out.splice(1, 0, pos)
  return out
}

/* ---------- Reed–Solomon over GF(256), x^8 + x^4 + x^3 + x^2 + 1 ---------- */

export function gfMul(x: number, y: number): number {
  let z = 0
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d)
    z ^= ((y >>> i) & 1) * x
  }
  return z & 0xff
}

export function rsDivisor(degree: number): number[] {
  const out = new Array<number>(degree).fill(0)
  out[degree - 1] = 1
  let root = 1
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      out[j] = gfMul(out[j], root)
      if (j + 1 < degree) out[j] ^= out[j + 1]
    }
    root = gfMul(root, 0x02)
  }
  return out
}

export function rsRemainder(data: readonly number[], divisor: readonly number[]): number[] {
  const out = new Array<number>(divisor.length).fill(0)
  for (const b of data) {
    const factor = b ^ (out.shift() as number)
    out.push(0)
    divisor.forEach((coef, i) => (out[i] ^= gfMul(coef, factor)))
  }
  return out
}

/* ---------- the bits ---------- */

function bitsOf(bytes: Uint8Array, ver: number): number[] {
  const bits: number[] = []
  const put = (val: number, len: number): void => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1)
  }
  put(0b0100, 4)
  put(bytes.length, ver <= 9 ? 8 : 16)
  for (const b of bytes) put(b, 8)
  const cap = dataCodewords(ver) * 8
  put(0, Math.min(4, cap - bits.length))
  put(0, (8 - (bits.length % 8)) % 8)
  const out: number[] = []
  for (let i = 0; i < bits.length; i += 8) out.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0))
  for (let pad = 0xec; out.length < dataCodewords(ver); pad ^= 0xec ^ 0x11) out.push(pad)
  return out
}

function withEcc(data: number[], ver: number): number[] {
  const blocks = BLOCKS[ver]
  const eccLen = ECC_PER_BLOCK[ver]
  const raw = Math.floor(rawModules(ver) / 8)
  const shortCount = blocks - (raw % blocks)
  const shortLen = Math.floor(raw / blocks)
  const div = rsDivisor(eccLen)
  const all: number[][] = []
  for (let i = 0, k = 0; i < blocks; i++) {
    const dat = data.slice(k, k + shortLen - eccLen + (i < shortCount ? 0 : 1))
    k += dat.length
    const ecc = rsRemainder(dat, div)
    if (i < shortCount) dat.push(0)
    all.push(dat.concat(ecc))
  }
  const out: number[] = []
  for (let i = 0; i < all[0].length; i++) {
    all.forEach((block, j) => {
      if (i !== shortLen - eccLen || j >= shortCount) out.push(block[i])
    })
  }
  return out
}

/* ---------- the grid ---------- */

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0
]

export function formatBits(mask: number): number {
  const data = (LEVEL_M << 3) | mask
  let rem = data
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537)
  return ((data << 10) | rem) ^ 0x5412
}

function versionBits(ver: number): number {
  let rem = ver
  for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25)
  return (ver << 12) | rem
}

class Grid {
  ver: number
  size: number
  dark: boolean[][]
  fixed: boolean[][]
  constructor(ver: number) {
    this.ver = ver
    this.size = ver * 4 + 17
    this.dark = Array.from({ length: this.size }, () => new Array<boolean>(this.size).fill(false))
    this.fixed = Array.from({ length: this.size }, () => new Array<boolean>(this.size).fill(false))
  }
  set(x: number, y: number, d: boolean): void {
    this.dark[y][x] = d
    this.fixed[y][x] = true
  }
  functionPatterns(): void {
    const n = this.size
    for (let i = 0; i < n; i++) {
      this.set(6, i, i % 2 === 0)
      this.set(i, 6, i % 2 === 0)
    }
    for (const [cx, cy] of [
      [3, 3],
      [n - 4, 3],
      [3, n - 4]
    ]) {
      for (let dy = -4; dy <= 4; dy++) {
        for (let dx = -4; dx <= 4; dx++) {
          const x = cx + dx
          const y = cy + dy
          const dist = Math.max(Math.abs(dx), Math.abs(dy))
          if (x >= 0 && x < n && y >= 0 && y < n) this.set(x, y, dist !== 2 && dist !== 4)
        }
      }
    }
    const pos = alignmentPositions(this.ver)
    const last = pos.length - 1
    pos.forEach((px, i) =>
      pos.forEach((py, j) => {
        if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) this.set(px + dx, py + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1)
        }
      })
    )
    this.format(0)
    if (this.ver >= 7) {
      const bits = versionBits(this.ver)
      for (let i = 0; i < 18; i++) {
        const d = ((bits >>> i) & 1) === 1
        const a = n - 11 + (i % 3)
        const b = Math.floor(i / 3)
        this.set(a, b, d)
        this.set(b, a, d)
      }
    }
  }
  format(mask: number): void {
    const n = this.size
    const bits = formatBits(mask)
    const bit = (i: number): boolean => ((bits >>> i) & 1) === 1
    for (let i = 0; i <= 5; i++) this.set(8, i, bit(i))
    this.set(8, 7, bit(6))
    this.set(8, 8, bit(7))
    this.set(7, 8, bit(8))
    for (let i = 9; i < 15; i++) this.set(14 - i, 8, bit(i))
    for (let i = 0; i < 8; i++) this.set(n - 1 - i, 8, bit(i))
    for (let i = 8; i < 15; i++) this.set(8, n - 15 + i, bit(i))
    this.set(8, n - 8, true)
  }
  codewords(data: number[]): void {
    const n = this.size
    let i = 0
    for (let right = n - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5
      for (let vert = 0; vert < n; vert++) {
        for (let j = 0; j < 2; j++) {
          const x = right - j
          const up = ((right + 1) & 2) === 0
          const y = up ? n - 1 - vert : vert
          if (!this.fixed[y][x] && i < data.length * 8) {
            this.dark[y][x] = ((data[i >>> 3] >>> (7 - (i & 7))) & 1) === 1
            i++
          }
        }
      }
    }
  }
  mask(m: number): void {
    for (let y = 0; y < this.size; y++) {
      for (let x = 0; x < this.size; x++) {
        if (!this.fixed[y][x] && MASKS[m](x, y)) this.dark[y][x] = !this.dark[y][x]
      }
    }
  }
  /** The standard's penalty, rules 1, 2 and 4, and rule 3's finder-like runs. */
  penalty(): number {
    const n = this.size
    const d = this.dark
    let score = 0
    const lines: boolean[][] = []
    for (let y = 0; y < n; y++) lines.push(d[y])
    for (let x = 0; x < n; x++) lines.push(d.map((row) => row[x]))
    const finder = [true, false, true, true, true, false, true]
    for (const line of lines) {
      let run = 1
      for (let i = 1; i <= n; i++) {
        if (i < n && line[i] === line[i - 1]) run++
        else {
          if (run >= 5) score += 3 + (run - 5)
          run = 1
        }
      }
      for (let i = 0; i + 7 <= n; i++) {
        if (!finder.every((f, k) => line[i + k] === f)) continue
        const lightBefore = i >= 4 && [1, 2, 3, 4].every((k) => !line[i - k])
        const lightAfter = i + 11 <= n && [7, 8, 9, 10].every((k) => !line[i + k])
        if (lightBefore || lightAfter) score += 40
      }
    }
    for (let y = 0; y + 1 < n; y++) {
      for (let x = 0; x + 1 < n; x++) {
        const c = d[y][x]
        if (c === d[y][x + 1] && c === d[y + 1][x] && c === d[y + 1][x + 1]) score += 3
      }
    }
    let darkCount = 0
    for (const row of d) for (const c of row) if (c) darkCount++
    const total = n * n
    score += Math.ceil(Math.abs(darkCount * 20 - total * 10) / total - 1) * 10
    return score
  }
}

/** The smallest version that holds these bytes at level M, or null past version 10. */
export function versionFor(length: number): number | null {
  for (let v = 1; v <= QR_MAX_VERSION; v++) {
    const need = 4 + (v <= 9 ? 8 : 16) + length * 8
    if (need <= dataCodewords(v) * 8) return v
  }
  return null
}

/** The QR code for a line of text, or null when it is too long for version 10. */
export function qrCode(text: string): QrCode | null {
  const bytes = new TextEncoder().encode(text)
  const ver = versionFor(bytes.length)
  if (ver === null) return null
  const data = withEcc(bitsOf(bytes, ver), ver)
  let best: { grid: Grid; mask: number; score: number } | null = null
  for (let m = 0; m < 8; m++) {
    const g = new Grid(ver)
    g.functionPatterns()
    g.codewords(data)
    g.mask(m)
    g.format(m)
    const score = g.penalty()
    if (!best || score < best.score) best = { grid: g, mask: m, score }
  }
  const g = (best as { grid: Grid; mask: number }).grid
  return { size: g.size, modules: g.dark, version: ver, mask: (best as { mask: number }).mask }
}

/** The code as one SVG path in a viewBox of its own size, quiet zone left to whoever draws it. */
export function qrPath(code: QrCode): string {
  const parts: string[] = []
  code.modules.forEach((row, y) => {
    let x = 0
    while (x < code.size) {
      if (!row[x]) {
        x++
        continue
      }
      let w = 1
      while (x + w < code.size && row[x + w]) w++
      parts.push(`M${x} ${y}h${w}v1h-${w}z`)
      x += w
    }
  })
  return parts.join('')
}
