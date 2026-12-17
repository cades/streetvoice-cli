import type { App } from '../core/app.ts'
import { fit, widthOf } from '../core/fit.ts'
import { SIGNING_IN_TEXT, songText } from '../core/labels.ts'
import type { Page, Song, Tab } from '../core/types.ts'

export type Row = { text: string; detail?: string; look?: 'bold' | 'dim'; open?: () => Promise<unknown> }

export type Cursor = { selected: number; top: number }

export const wrap = (text: string, cells: number): string[] =>
  text.split('\n').flatMap(line => {
    const lines: string[] = []
    let rest = line
    while (widthOf(rest) > cells) {
      const whole = fit(rest, cells + 1).slice(0, -1)
      const lastSpace = whole.lastIndexOf(' ')
      const isMidWord = /[\w']$/.test(whole) && /^[\w']/.test(rest.slice(whole.length))
      const end = isMidWord && lastSpace > 0 ? lastSpace : whole.length
      lines.push(rest.slice(0, end).trimEnd())
      rest = rest.slice(end).trimStart()
    }
    return [...lines, rest]
  })

export const rowsOf = (page: Page, tab: Tab, current: Song | undefined, app: App, cells: number): Row[] => {
  switch (page.kind) {
    case 'loading':
      return [{ text: '載入中…', look: 'dim' }]
    case 'message':
      return wrap(page.text, cells).map(text => ({ text, look: 'dim' }))
    case 'signing-in':
      return wrap(SIGNING_IN_TEXT, cells).map(text => ({ text }))
    case 'signed-out':
      return [
        ...wrap(page.text, cells).map(text => ({ text })),
        { text: '' },
        { text: '登入街聲', look: 'bold', open: app.signIn },
      ]
    case 'playlists':
      return [
        ...(page.hasLikes ? [{ text: '♥ 喜歡的歌', open: app.openLikes }] : []),
        ...page.groups.flatMap(({ title, playlists }, index): Row[] => [
          ...(index > 0 || page.hasLikes ? [{ text: '' }] : []),
          { text: title, look: 'bold' },
          ...(playlists.length === 0 ? [{ text: '還沒有歌單', look: 'dim' } as const] : []),
          ...playlists.map(playlist => ({
            text: playlist.title,
            detail: `${playlist.songCount} 首・${playlist.owner}`,
            open: () => app.openPlaylist(playlist, tab),
          })),
        ]),
      ]
    case 'songs':
      if (page.songs.length === 0) return [{ text: '沒有歌', look: 'dim' }]
      return page.songs.map((song, index) => ({
        text: songText(song, index, song.id === current?.id),
        detail: song.artist,
        open: () => app.music.playFrom(page.songs, index),
      }))
    case 'lyrics':
      return wrap(page.text, cells).map(text => ({ text }))
  }
}

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(value, high))

const selectableIn = (rows: Row[]) => rows.flatMap(({ open }, index) => (open === undefined ? [] : [index]))

export const moveCursor = (rows: Row[], { selected, top }: Cursor, step: number, height: number): Cursor => {
  const lastTop = Math.max(0, rows.length - height)
  const selectable = selectableIn(rows)
  if (selectable.length === 0) return { selected, top: clamp(top + step, 0, lastTop) }

  const position = clamp(Math.max(0, selectable.indexOf(selected)) + step, 0, selectable.length - 1)
  const target = selectable[position] ?? 0
  const isFirst = position === 0
  return { selected: target, top: isFirst && target < height ? 0 : clamp(top, target - height + 1, target) }
}

export const firstCursor = (rows: Row[]): Cursor => ({ selected: selectableIn(rows)[0] ?? 0, top: 0 })
