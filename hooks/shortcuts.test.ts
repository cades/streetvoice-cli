import { expect, test } from 'claude-code/testing'

import { FIRST_SCREEN } from '../core/app.ts'
import type { Screen } from '../core/types.ts'
import { shortcutFor } from './shortcuts.ts'

const songs = Array.from({ length: 25 }, (_, index) => ({ id: index + 1, title: `歌${index + 1}`, artist: '', seconds: 200 }))
const songsOn = (tab: Screen['tab']): Screen => ({
  ...FIRST_SCREEN,
  tab,
  page: { kind: 'songs', title: '', songs, parent: null },
})

const press = (key: string, screen: Screen, focused: string | null = null, modifiers: { shift?: true; ctrl?: true } = {}) => {
  const done: string[] = []
  const note = (name: string) => async (value?: unknown) => void done.push(value === undefined ? name : `${name} ${value}`)
  const app = {
    search: note('search'),
    changeStyle: note('style'),
    goBack: note('back'),
    music: { togglePause: note('pause'), seekBy: async (seconds: number) => void done.push(`seek ${seconds}`) },
  }
  const pane = { focus: note('focus'), close: note('close') }
  shortcutFor({ key, ...modifiers }, { app, screen, focused, pane, changeTheme: note('theme') })?.()
  return done[0] ?? null
}

test('keys do what they do in the terminal player', () => {
  const chart = songsOn('chart')
  expect(press('space', chart)).toBe('pause')
  expect(press('left', chart)).toBe('seek -15')
  expect(press('right', chart)).toBe('seek 15')
  expect(press('/', chart)).toBe('search ')
  expect(press('backspace', chart)).toBe('back')
  expect(press('q', chart)).toBe('close')
})

test('tab changes the genre on the chart and keeps its usual job elsewhere', () => {
  expect(press('tab', songsOn('chart'))).toBe('style 1')
  expect(press('tab', songsOn('chart'), null, { shift: true })).toBe('style -1')
  expect(press('tab', songsOn('mine'))).toBe(null)
})

test('page keys jump through the list and stop at its ends', () => {
  const chart = songsOn('chart')
  expect(press('pagedown', chart, 'song-0')).toBe('focus song-10')
  expect(press('pagedown', chart, 'song-20')).toBe('focus song-24')
  expect(press('pageup', chart, 'song-14')).toBe('focus song-4')
  expect(press('home', chart, 'song-14')).toBe('focus song-0')
  expect(press('end', chart, 'song-14')).toBe('focus song-24')
})

test('lyrics have no list to jump through', () => {
  const lyrics: Screen = { ...FIRST_SCREEN, tab: 'lyrics', page: { kind: 'lyrics', title: '', text: '' } }
  expect(press('pagedown', lyrics)).toBe(null)
  expect(press('space', lyrics)).toBe('pause')
})

test('typing a search keeps every key, and so do chords', () => {
  const typed = ['q', 'space', '/', 'left', 'backspace', 'home', 'tab']
  expect(typed.map(key => press(key, songsOn('search'), 'keyword'))).toEqual(typed.map(() => null))
  const emptySearch: Screen = { ...FIRST_SCREEN, tab: 'search', page: { kind: 'message', text: '' } }
  expect(typed.map(key => press(key, emptySearch, 'song-1'))).toEqual(typed.map(() => null))
  expect(press('q', songsOn('search'), 'song-0')).toBe('close')
  expect(press('q', songsOn('chart'), null, { ctrl: true })).toBe(null)
})

test('t changes the theme, except while typing a search', () => {
  expect(press('t', songsOn('chart'))).toBe('theme')
  expect(press('t', songsOn('search'), 'keyword')).toBe(null)
})
