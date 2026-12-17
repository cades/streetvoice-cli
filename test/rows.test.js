import assert from 'node:assert/strict'
import { test } from 'node:test'

import { firstCursor, moveCursor, rowsOf, wrap } from '../cli/rows.ts'
import { draw } from '../cli/view.ts'
import { FIRST_SCREEN } from '../core/app.ts'
import { IDLE } from '../core/player.ts'

const playlist = (id, title) => ({ id, title, owner: '小明', songCount: 3 })
const page = {
  kind: 'playlists',
  hasLikes: true,
  groups: [
    { title: '收藏的歌單', playlists: [playlist(1, '睡前聽'), playlist(2, '通勤')] },
    { title: '我建立的歌單', playlists: [] },
  ],
}

test('opening a row opens the playlist it names', async () => {
  const opened = []
  const app = { openLikes: () => {}, openPlaylist: ({ title }, tab) => opened.push([title, tab]) }
  const rows = rowsOf(page, 'mine', undefined, app, 40)
  await rows.find(({ text }) => text === '通勤').open()
  assert.deepEqual(opened, [['通勤', 'mine']])
})

test('the cursor stops only on rows that open something', () => {
  const rows = rowsOf(page, 'mine', undefined, { openLikes: () => {} }, 40)
  const textAt = ({ selected }) => rows[selected].text
  let cursor = firstCursor(rows)
  assert.equal(textAt(cursor), '♥ 喜歡的歌')
  cursor = moveCursor(rows, cursor, 1, 20)
  assert.equal(textAt(cursor), '睡前聽')
  cursor = moveCursor(rows, cursor, Infinity, 20)
  assert.equal(textAt(cursor), '通勤')
  assert.equal(textAt(moveCursor(rows, cursor, -Infinity, 20)), '♥ 喜歡的歌')
})

test('the list scrolls to keep the cursor in sight', () => {
  const rows = Array.from({ length: 50 }, (_, index) => ({ text: `${index}`, open: () => {} }))
  assert.deepEqual(moveCursor(rows, { selected: 9, top: 0 }, 1, 10), { selected: 10, top: 1 })
  assert.deepEqual(moveCursor(rows, { selected: 10, top: 10 }, -1, 10), { selected: 9, top: 9 })
})

test('text without anything to open scrolls instead', () => {
  const rows = Array.from({ length: 50 }, (_, index) => ({ text: `${index}` }))
  assert.equal(moveCursor(rows, { selected: 0, top: 0 }, 1, 10).top, 1)
  assert.equal(moveCursor(rows, { selected: 0, top: 0 }, Infinity, 10).top, 40)
})

test('lyrics wrap by width, and English words stay whole', () => {
  assert.deepEqual(wrap('天堂的路\n\n遠', 4), ['天堂', '的路', '', '遠'])
  assert.deepEqual(wrap('never take it slow', 10), ['never take', 'it slow'])
  assert.deepEqual(wrap('never take it slow', 8), ['never', 'take it', 'slow'])
})

test('the screen fills every line, and braces in a title stay text', () => {
  const rows = [{ text: '{bold}歌{/bold}', open: () => {} }]
  const size = { columns: 60, rows: 24 }
  const lines = draw({
    screen: FIRST_SCREEN,
    player: IDLE,
    repeat: 'off',
    heart: null,
    rows,
    cursor: firstCursor(rows),
    notice: '',
    size,
  }).split('\n')
  assert.equal(lines.length, size.rows)
  assert.ok(lines.every(line => !/^(\{[^}]*\})+$/.test(line)), 'blessed drops lines that hold only tags')
  assert.match(lines[3], /\{open\}bold\{close\}歌/)
})
