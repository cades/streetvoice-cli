import assert from 'node:assert/strict'
import { test } from 'node:test'

import { fit } from '../core/fit.ts'
import { createReportReader } from '../core/vlc.ts'

const URL = 'https://akhls.streetvoice.com/music/a.m3u8'

test('reads a report that VLC splits across two writes', () => {
  const read = createReportReader()
  assert.deepEqual(read('VLC media player 3.0.24\r\n> 232\r\n6'), [])
  assert.deepEqual(read(`1\r\n( new input: ${URL} )\r\n( audio volume: 0 )\r\n( state playing )\r\n> `), [
    { state: 'playing', url: URL, length: 232, elapsed: 61 },
  ])
})

test('reads a stopped player as having no song', () => {
  const read = createReportReader()
  assert.deepEqual(read('> \r\n\r\n( audio volume: 0 )\r\n( state stopped )\r\n> '), [
    { state: 'stopped', url: null, length: 0, elapsed: 0 },
  ])
})

test('counts Chinese characters as two columns', () => {
  assert.equal(fit('天堂的路', 8), '天堂的路')
  assert.equal(fit('天堂的路', 7), '天堂的…')
})
