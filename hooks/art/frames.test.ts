import { expect, test } from 'claude-code/testing'

import { mix, ramp } from './color.ts'
import { ARM_COLOR, cellsOf, coverPattern, spectrumFrame, sunsetCells, sunsetFrame, vinylFrame } from './frames.ts'
import type { Pixels } from './frames.ts'

test('two pixel rows become one row of half blocks, same colours merged', () => {
  const pixels = [['#111111', '#111111', '#222222'], ['#333333', '#333333', '#444444']]
  expect(cellsOf(pixels)).toEqual([[
    { text: '▀▀', color: '#111111', backgroundColor: '#333333' },
    { text: '▀', color: '#222222', backgroundColor: '#444444' },
  ]])
})

test('mix and ramp blend colours and clamp the ends', () => {
  expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080')
  expect(ramp(['#000000', '#ffffff'], 2)).toBe('#ffffff')
})

test('a playlist always gets the same cover, and liked songs get the heart', () => {
  expect(coverPattern(7)).toEqual(coverPattern(7))
  expect(coverPattern(7)).toHaveLength(4)
  expect(coverPattern(7).every(row => row.length === 5)).toBe(true)
  expect(new Set(coverPattern('likes').flat())).toEqual(new Set(['#c2386b', '#f3e9d2']))
})

test('the arm rests on a playing record and lifts off a stopped one', () => {
  const onDisc = (pixels: Pixels) => pixels.slice(4).flatMap(row => row.slice(0, 14)).filter(c => c === ARM_COLOR).length
  expect(onDisc(vinylFrame(0, true))).toBeGreaterThan(0)
  expect(onDisc(vinylFrame(0, false))).toBe(0)
})

test('a stopped spectrum is flat and its peaks fall to the floor', () => {
  const { pixels, peaks } = spectrumFrame(1.3, false, Array(28).fill(0))
  expect(new Set(pixels.flat())).toEqual(new Set(['#13072a']))
  expect(peaks.every(p => p === 0)).toBe(true)
})

test('the sunset grid moves as it travels', () => {
  expect(sunsetFrame(0)).toHaveLength(14)
  expect(sunsetFrame(0)[0]).toHaveLength(56)
  expect(sunsetFrame(0)).not.toEqual(sunsetFrame(0.5))
})

test('the sunset spells STREETVOICE across its first row and keeps every row 56 cells wide', () => {
  const rows = sunsetCells(0)
  expect(rows).toHaveLength(7)
  expect(rows[0]?.map(({ text }) => text).join('').replaceAll('▀', '')).toBe('STREETVOICE')
  expect(rows.every(runs => [...runs.map(({ text }) => text).join('')].length === 56)).toBe(true)
})
