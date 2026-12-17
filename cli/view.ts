import blessed from 'blessed'

import { fit, fitPair, widthOf } from '../core/fit.ts'
import {
  clock,
  heartText,
  isLikedSong,
  nowPlayingText,
  playedPercent,
  REPEAT_LABEL,
  STATUS_LABEL,
  TABS,
} from '../core/labels.ts'
import { currentSong } from '../core/player.ts'
import { CHART_STYLES } from '../core/streetvoice.ts'
import type { Heart, Page, Player, Repeat, Screen } from '../core/types.ts'
import type { Cursor, Row } from './rows.ts'

export type Size = { columns: number; rows: number }

type Scene = {
  screen: Screen
  player: Player
  repeat: Repeat
  heart: Heart | null
  rows: Row[]
  cursor: Cursor
  notice: string
  size: Size
}

const LINES_AROUND_BODY = 7
const BAR_CELLS = 20
const HELP = 'Enter 播放  j 上一首  k 暫停  l 下一首  ←→ 快轉  h 喜歡  r 循環  / 搜尋  b 返回  q 離開'

export const SEARCH_LABEL = '找歌：'
export const SEARCH_LINE = 1

export const bodyHeight = ({ rows }: Size) => Math.max(1, rows - LINES_AROUND_BODY)

// blessed swallows a line that has colour codes but no text.
const paint = (text: string, ...tags: string[]) =>
  text === '' ? '' : tags.reduce((painted, tag) => `{${tag}}${painted}{/${tag}}`, blessed.escape(text))

const choices = (items: readonly { id: string; label: string }[], chosen: string) =>
  items.map(({ id, label }) => (id === chosen ? paint(` ${label} `, 'inverse') : ` ${label} `)).join('')

const belowTabs = ({ tab, style, keyword }: Screen) => {
  if (tab === 'chart') return choices(CHART_STYLES, style) + paint('  Tab 換曲風', 'gray-fg')
  if (tab === 'search') return SEARCH_LABEL + blessed.escape(keyword)
  return ''
}

const heading = (page: Page, columns: number) => {
  if (page.kind !== 'songs' && page.kind !== 'lyrics') return ''
  const isInsidePlaylist = page.kind === 'songs' && page.parent !== null
  return paint(fit(`${isInsidePlaylist ? '‹ ' : ''}${page.title}`, columns), 'bold')
}

const bodyLine = ({ text, detail = '', look }: Row, isSelected: boolean, columns: number) => {
  const fitted = fitPair(text, detail, columns)
  if (isSelected) {
    const line = `${fitted.main} ${fitted.detail}`
    return paint(line + ' '.repeat(Math.max(0, columns - widthOf(line))), 'inverse')
  }
  const main = look === undefined ? blessed.escape(fitted.main) : paint(fitted.main, look === 'dim' ? 'gray-fg' : 'bold')
  return fitted.detail === '' ? main : `${main} ${paint(fitted.detail, 'gray-fg')}`
}

const body = ({ rows, cursor, size }: Scene) => {
  const height = bodyHeight(size)
  const shown = rows.slice(cursor.top, cursor.top + height)
  const lines = shown.map((row, index) =>
    bodyLine(row, row.open !== undefined && cursor.top + index === cursor.selected, size.columns),
  )
  return [...lines, ...Array<string>(height - lines.length).fill('')]
}

const progressLine = ({ player, repeat, heart, size }: Scene) => {
  const song = currentSong(player)
  if (player.status === 'failed') return paint(fit(player.reason, size.columns), 'red-fg')
  if (song === undefined) return REPEAT_LABEL[repeat]

  const played = Math.round((playedPercent(player) / 100) * BAR_CELLS)
  const bar = paint('━'.repeat(played), 'cyan-fg') + paint('━'.repeat(BAR_CELLS - played), 'gray-fg')
  const time = `${clock(player.elapsed)} / ${clock(player.length)}`
  const labels = [time, STATUS_LABEL[player.status], heartText(isLikedSong(heart, song)), REPEAT_LABEL[repeat]]
  return `${bar} ${labels.filter(label => label !== '').join('  ')}`
}

export const draw = (scene: Scene) => {
  const { screen, player, notice, size } = scene
  const song = currentSong(player)
  const tabs = TABS.map(({ id, label }, index) => ({ id, label: `${index + 1} ${label}` }))
  return [
    choices(tabs, screen.tab),
    belowTabs(screen),
    heading(screen.page, size.columns),
    ...body(scene),
    paint(fit(notice, size.columns), 'yellow-fg'),
    blessed.escape(fit(song === undefined ? '還沒放歌' : nowPlayingText(song), size.columns)),
    progressLine(scene),
    paint(fit(HELP, size.columns), 'gray-fg'),
  ].join('\n')
}
