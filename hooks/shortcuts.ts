import type { App } from '../core/app.ts'
import { SEEK_SECONDS } from '../core/labels.ts'
import type { Playlist, Screen } from '../core/types.ts'

const ROWS_PER_PAGE = 10

export const KEYWORD_KEY = 'keyword'

export const playlistKey = (groupIndex: number, playlist: Playlist) => `playlist-${groupIndex}-${playlist.id}`

export const songKey = (index: number) => `song-${index}`

export const listKeysOf = ({ tab, page }: Screen): string[] => {
  switch (page.kind) {
    case 'songs':
      return page.songs.map((_, index) => songKey(index))
    case 'signed-out':
      return ['sign-in']
    case 'message':
      return tab === 'search' ? [KEYWORD_KEY] : []
    case 'playlists':
      return [
        ...(page.hasLikes ? ['likes'] : []),
        ...page.groups.flatMap(({ playlists }, index) => playlists.map(playlist => playlistKey(index, playlist))),
      ]
    default:
      return []
  }
}

type KeyPress = { key: string; shift?: true; ctrl?: true; meta?: true }

type Context = {
  app: Pick<App, 'search' | 'changeStyle' | 'goBack'> & { music: Pick<App['music'], 'togglePause' | 'seekBy'> }
  screen: Screen
  focused: string | null
  pane: { focus: (key: string) => unknown; close: () => unknown }
  changeTheme: () => unknown
}

/** What a key does beyond the hotkeys drawn on the Buttons, or null to leave it to Claude Code. */
export const shortcutFor = (
  { key, shift, ctrl, meta }: KeyPress,
  { app, screen, focused, pane, changeTheme }: Context,
): (() => unknown) | null => {
  const isTyping = screen.tab === 'search' && (focused === KEYWORD_KEY || screen.page.kind === 'message')
  if (isTyping || ctrl || meta) return null

  const jump = (step: number) => {
    const keys = listKeysOf(screen)
    const now = Math.max(0, keys.indexOf(focused ?? ''))
    const target = keys[Math.max(0, Math.min(now + step, keys.length - 1))]
    return target === undefined ? null : () => pane.focus(target)
  }

  switch (key) {
    case 'space':
      return () => app.music.togglePause()
    case 'left':
      return () => app.music.seekBy(-SEEK_SECONDS)
    case 'right':
      return () => app.music.seekBy(SEEK_SECONDS)
    case '/':
      return () => app.search('')
    case 'tab':
      return screen.tab === 'chart' ? () => app.changeStyle(shift ? -1 : 1) : null
    case 'backspace':
      return () => app.goBack()
    case 'pageup':
      return jump(-ROWS_PER_PAGE)
    case 'pagedown':
      return jump(ROWS_PER_PAGE)
    case 'home':
      return jump(-Infinity)
    case 'end':
      return jump(Infinity)
    case 'q':
      return () => pane.close()
    case 't':
      return () => changeTheme()
    default:
      return null
  }
}
