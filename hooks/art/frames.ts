import { mix, ramp } from './color.ts'

/** Rows of `#rrggbb` pixels; always an even number of rows, two to a terminal row. */
export type Pixels = readonly (readonly string[])[]

export type Run = { text: string; color: string; backgroundColor: string }

export const SUNSET_SIZE = { columns: 56, rows: 7 } as const
export const SPECTRUM_SIZE = { columns: 56, rows: 3 } as const
export const VINYL_SIZE = { columns: 18, rows: 9 } as const
export const COVER_SIZE = { columns: 5, rows: 2 } as const

export const ARM_COLOR = '#c9c2b5'

const HALF_BLOCK = '▀'
const WHITE = '#ffffff'

// A pixel is the top or bottom half of a terminal cell, a little narrower than it is tall.
const PIXEL_ASPECT = 0.9

const NIGHT = '#13072a'
const DUSK = '#5a1460'
const GROUND = '#1a0830'
const MOUNTAIN = '#2a0f45'
const PINK = '#ff2a6d'
const CYAN = '#05d9e8'
const PURPLE = '#7b2cbf'
const YELLOW = '#ffd166'
const ORANGE = '#ff7a45'

const RECORD_SHOP_BACKGROUND = '#1a1410'
const CREAM = '#f3e9d2'
const MUSTARD = '#ffd166'
const TAN = '#8a7a66'

const canvas = (columns: number, rows: number, paint: (x: number, y: number) => string): string[][] =>
  Array.from({ length: rows }, (_, y) => Array.from({ length: columns }, (_, x) => paint(x, y)))

const put = (pixels: string[][], x: number, y: number, color: string) => {
  const row = pixels[y]
  if (row !== undefined && x >= 0 && x < row.length) row[x] = color
}

const wrap = (value: number, size: number) => ((value % size) + size) % size

const merged = (cells: readonly Run[]): Run[] =>
  cells.reduce<Run[]>((runs, cell) => {
    const last = runs.at(-1)
    if (last?.color === cell.color && last.backgroundColor === cell.backgroundColor) last.text += cell.text
    else runs.push({ ...cell })
    return runs
  }, [])

const halfBlocks = (top: readonly string[], bottom: readonly string[]): Run[] =>
  top.map((color, x) => ({ text: HALF_BLOCK, color, backgroundColor: bottom[x] ?? color }))

export const cellsOf = (pixels: Pixels): Run[][] => {
  const rows: Run[][] = []
  for (let y = 0; y + 1 < pixels.length; y += 2) rows.push(merged(halfBlocks(pixels[y] ?? [], pixels[y + 1] ?? [])))
  return rows
}

const HORIZON = 8
const SUN_RADIUS = 6.4

export const sunsetFrame = (travel: number): Pixels => {
  const { columns } = SUNSET_SIZE
  const rows = SUNSET_SIZE.rows * 2
  const middle = columns / 2
  const pixels = canvas(columns, rows, (_, y) => {
    if (y < HORIZON) return mix(NIGHT, DUSK, y / (HORIZON - 1))
    return y === HORIZON ? PINK : GROUND
  })

  const stripeShift = Math.floor(travel * 3)
  for (let y = 0; y < HORIZON; y++) {
    for (let x = 0; x < columns; x++) {
      const distance = Math.hypot((x + 0.5 - middle) * PIXEL_ASPECT, y + 0.5 - HORIZON)
      const isGap = y >= 4 && wrap(y - stripeShift, 3) === 0
      if (distance <= SUN_RADIUS && !isGap) {
        put(pixels, x, y, ramp([YELLOW, ORANGE, PINK], (y - (HORIZON - SUN_RADIUS)) / SUN_RADIUS))
      }
    }
  }

  for (let x = 0; x < columns; x++) {
    if (x >= 15 && x <= 40) continue
    const height = Math.round(1.6 + 1.3 * Math.sin(x * 0.7) + 0.8 * Math.sin(x * 1.9))
    for (let y = HORIZON - 1; y > HORIZON - 1 - height; y--) put(pixels, x, y, MOUNTAIN)
  }

  for (let lane = -9; lane <= 9; lane++) {
    for (let y = HORIZON + 1; y < rows; y++) {
      put(pixels, Math.round(middle + lane * 5 * ((y - HORIZON) / 2.2)), y, mix(GROUND, CYAN, 0.55))
    }
  }

  for (let line = 0; line < 6; line++) {
    const depth = wrap(line - travel * 1.4, 6) + 0.7
    const y = Math.round(HORIZON + 4.2 / depth)
    if (y <= HORIZON || y >= rows) continue
    const color = mix(GROUND, PINK, Math.min(1, 1.2 / depth + 0.25))
    for (let x = 0; x < columns; x++) put(pixels, x, y, color)
  }

  return pixels
}

const TITLE = 'STREETVOICE'
const PALE_CYAN = '#d1f7ff'

/** The sunset as cells, its first row spelling the title in spaced-out letters. */
export const sunsetCells = (travel: number): Run[][] => {
  const pixels = sunsetFrame(travel)
  const top = pixels[0] ?? []
  const bottom = pixels[1] ?? []
  const start = Math.floor((SUNSET_SIZE.columns - (TITLE.length * 2 - 1)) / 2)
  const titled = halfBlocks(top, bottom).map((cell, x) => {
    const index = (x - start) / 2
    const letter = Number.isInteger(index) ? TITLE[index] : undefined
    if (letter === undefined) return cell
    return {
      text: letter,
      color: ramp([CYAN, PALE_CYAN, PINK], index / (TITLE.length - 1)),
      backgroundColor: mix(top[x] ?? NIGHT, bottom[x] ?? NIGHT, 0.5),
    }
  })
  return [merged(titled), ...cellsOf(pixels.slice(2))]
}

const BARS = 28
const PEAK_FALL_PER_FRAME = 0.4

/** How high bar `index` jumps at `time` seconds, 0 to 1. */
const beat = (index: number, time: number) => {
  const pulse = Math.pow(Math.max(0, Math.sin(time * Math.PI * 1.9)), 3)
  const value =
    0.45 * Math.abs(Math.sin(time * 2.3 + index * 0.9)) +
    0.35 * Math.abs(Math.sin(time * 4.1 + index * 2.3)) +
    0.4 * pulse * (index % 3 === 0 ? 1 : 0.6)
  return Math.min(1, value)
}

export const spectrumFrame = (
  phase: number,
  isPlaying: boolean,
  peaks: readonly number[],
): { pixels: Pixels; peaks: number[] } => {
  const { columns } = SPECTRUM_SIZE
  const rows = SPECTRUM_SIZE.rows * 2
  const floor = rows - 1
  const pixels = canvas(columns, rows, () => NIGHT)

  const nextPeaks = Array.from({ length: BARS }, (_, index) => {
    const x = index * 2
    const height = isPlaying ? Math.round(beat(index, phase * 1.3) * rows) : 0
    const peak = isPlaying ? Math.max(height, (peaks[index] ?? 0) - PEAK_FALL_PER_FRAME) : 0
    const color = ramp([CYAN, PURPLE, PINK, YELLOW], index / (BARS - 1))
    for (let y = floor; y > floor - height; y--) put(pixels, x, y, mix(color, WHITE, (floor - y) / 14))
    const peakY = floor - Math.round(peak)
    if (isPlaying && peakY >= 0 && peakY <= floor - height) put(pixels, x, peakY, WHITE)
    return peak
  })

  return { pixels, peaks: nextPeaks }
}

const VINYL_RADIUS = 8.6
const LABEL_RADIUS = 0.36
const SPINDLE_RADIUS = 0.08
const ARM_PIVOT = [16.6, 0.6] as const

export const vinylFrame = (spin: number, isPlaying: boolean): Pixels => {
  const { columns } = VINYL_SIZE
  const rows = VINYL_SIZE.rows * 2
  const pixels = canvas(columns, rows, (x, y) => {
    const dx = (x + 0.5 - columns / 2) * PIXEL_ASPECT
    const dy = y + 0.5 - rows / 2
    const reach = Math.hypot(dx, dy) / VINYL_RADIUS
    const angle = Math.atan2(dy, dx)
    if (reach >= 1) return RECORD_SHOP_BACKGROUND
    if (reach < SPINDLE_RADIUS) return CREAM
    if (reach < LABEL_RADIUS) return Math.cos(angle - spin) > 0.75 ? MUSTARD : ORANGE
    const groove = Math.floor(reach * 9) % 2 === 1 ? '#151312' : '#24201d'
    const sheen = Math.pow(Math.max(0, Math.cos(2 * (angle + 0.8))), 8)
    return mix(groove, '#6b5d4d', sheen * 0.55)
  })

  const [pivotX, pivotY] = ARM_PIVOT
  const [tipX, tipY] = isPlaying ? [11.5, 10.5] : [16, 6]
  const steps = 25
  for (let step = 0; step <= steps; step++) {
    const along = step / steps
    put(pixels, Math.round(pivotX + (tipX - pivotX) * along), Math.round(pivotY + (tipY - pivotY) * along), ARM_COLOR)
  }
  put(pixels, Math.round(pivotX), Math.round(pivotY), TAN)

  return pixels
}

// Each digit picks a colour from the palette: 0 base, 1 light, 2 accent, 3 dark.
const COVER_ART = [
  ['00020', '00000', '11111', '32323'], // moon over the road
  ['01001', '10010', '00100', '33333'], // rain
  ['22222', '11111', '22222', '11111'], // stripes
  ['02020', '20202', '02020', '20202'], // checks
  ['00200', '02220', '00000', '33333'], // sunrise
] as const

const COVER_PALETTES = [
  ['#1f2347', '#c2386b', '#ffd166', '#0e0f1c'],
  ['#1f6f68', '#a8e6df', '#f3e9d2', '#12403c'],
  ['#ff7a45', '#f3e9d2', '#ffd166', '#8a3b1f'],
  ['#3d2c5e', '#e0b0ff', '#ff7a45', '#1e1530'],
  ['#2f4a2a', '#c9d98f', '#ffd166', '#18261a'],
] as const

const HEART = ['01010', '11111', '01110', '00100'] as const
const HEART_PALETTE = ['#c2386b', CREAM] as const

const paint = (art: readonly string[], palette: readonly string[]): Pixels =>
  art.map(row => [...row].map(digit => palette[Number(digit)] ?? palette[0] ?? '#000000'))

const scramble = (id: number) => {
  let hash = Math.imul(id ^ 0x9e3779b9, 0x85ebca6b)
  hash ^= hash >>> 13
  hash = Math.imul(hash, 0xc2b2ae35)
  return (hash ^ (hash >>> 16)) >>> 0
}

export const coverPattern = (cover: 'likes' | number): Pixels => {
  if (cover === 'likes') return paint(HEART, HEART_PALETTE)
  const hash = scramble(cover)
  const art = COVER_ART[hash % COVER_ART.length] ?? COVER_ART[0]
  const palette = COVER_PALETTES[Math.floor(hash / COVER_ART.length) % COVER_PALETTES.length] ?? COVER_PALETTES[0]
  return paint(art, palette)
}
