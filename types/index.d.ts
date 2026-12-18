export type Song = { id: number; title: string; artist: string; seconds: number }

export type Playlist = { id: number; title: string; owner: string; songCount: number }

export type PlaylistGroup = { title: string; playlists: Playlist[] }

export type Tab = 'mine' | 'chart' | 'search' | 'playlists' | 'lyrics'

export type Page =
  | { kind: 'loading' }
  | { kind: 'message'; text: string }
  | { kind: 'signed-out'; text: string }
  | { kind: 'signing-in' }
  | { kind: 'playlists'; groups: PlaylistGroup[]; hasLikes: boolean }
  | { kind: 'songs'; title: string; songs: Song[]; parent: Tab | null }
  | { kind: 'lyrics'; title: string; text: string }

export type Screen = { tab: Tab; style: string; keyword: string; page: Page }

export type Player = {
  queue: Song[]
  index: number
  status: 'idle' | 'loading' | 'playing' | 'paused' | 'ended' | 'failed'
  elapsed: number
  length: number
  reason: string
}

export type Heart = { songId: number; isLiked: boolean }

export type Repeat = 'off' | 'all' | 'one'

export type ThemeId = 'synthwave' | 'record-shop'

declare module 'claude-code' {
  interface PluginState {
    streetvoice: {
      screen: Shaped<Screen>
      player: Shaped<Player>
      heart: Shaped<Heart | null>
      repeat: Shaped<Repeat>
      theme: Shaped<ThemeId>
    }
  }
}
