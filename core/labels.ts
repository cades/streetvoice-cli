import type { Heart, Player, Repeat, Song, Tab } from './types.ts'

export const TABS: readonly { id: Tab; label: string }[] = [
  { id: 'mine', label: '我的' },
  { id: 'chart', label: '榜單' },
  { id: 'search', label: '搜尋' },
  { id: 'playlists', label: '歌單' },
  { id: 'lyrics', label: '歌詞' },
]

export const STATUS_LABEL: Record<Player['status'], string> = {
  idle: '',
  loading: '載入中…',
  playing: '',
  paused: '暫停',
  ended: '播完了',
  failed: '',
}

export const REPEAT_LABEL: Record<Repeat, string> = { off: '↻ 關', all: '↻ 全部', one: '↻ 單首' }

export const SIGNING_IN_TEXT = '在跳出來的視窗登入街聲，登入好它會自己關掉。'

export const SEEK_SECONDS = 15

export const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

export const nowPlayingText = (song: Song) => `♪ ${song.title} – ${song.artist}`

export const songText = (song: Song, index: number, isCurrent: boolean) =>
  `${isCurrent ? '▶' : ' '} ${index + 1}. ${song.title}`

export const playedPercent = ({ elapsed, length }: Player) =>
  length > 0 ? Math.min(100, Math.round((elapsed / length) * 100)) : 0

export const heartText = (isLiked: boolean) => (isLiked ? '♥ 已喜歡' : '♡ 喜歡')

export const isLikedSong = (heart: Heart | null, song: Song | undefined) =>
  heart !== null && heart.songId === song?.id && heart.isLiked
