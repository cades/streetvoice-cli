import type { Playlist, PlaylistGroup, Song } from './types.ts'

export const CHART_STYLES = [
  { id: 'all', label: '總榜' },
  { id: 'rock', label: '搖滾' },
  { id: 'folk', label: '民謠' },
  { id: 'hip_hop', label: '嘻哈' },
  { id: 'urban', label: '都會' },
  { id: 'electronic', label: '電子' },
  { id: 'explore', label: '探索' },
] as const

const PAGE_SIZE = 50
const MAX_SONGS = 500

export class StreetVoiceError extends Error {
  readonly status: number

  constructor(status: number) {
    super(`街聲回應 ${status}`)
    this.status = status
  }
}

type Response = { status: number; ok: boolean; text: string }
type Request = { method?: 'GET' | 'POST' | 'DELETE'; body?: unknown; needsAccount?: boolean }
export type Send = (path: string, request: Request) => Promise<Response>

type RawUser = { profile?: { nickname?: string } }
type RawSong = {
  type: 'song'
  id: number
  name: string
  length: number
  lyrics?: string
  user?: RawUser
  enable?: boolean
  public?: boolean
  is_blocked?: boolean
}
type RawPlaylist = { type: 'playlist'; id: number; name: string; public_songs_count?: number; user?: RawUser }
type RawWrapper = { song?: RawSong; playlist?: RawPlaylist; content_object?: RawSong | RawPlaylist }
type RawItem = RawSong | RawPlaylist | RawWrapper
type RawPage = { next: string | null; results: RawItem[] }

const unwrap = (item: RawItem) =>
  'type' in item && (item.type === 'song' || item.type === 'playlist')
    ? item
    : ((item as RawWrapper).song ?? (item as RawWrapper).playlist ?? (item as RawWrapper).content_object)

const isSong = (item: ReturnType<typeof unwrap>): item is RawSong => item?.type === 'song'
const isPlaylist = (item: ReturnType<typeof unwrap>): item is RawPlaylist => item?.type === 'playlist'

const isPlayable = (song: RawSong) => song.enable !== false && song.public !== false && song.is_blocked !== true

const toSong = (song: RawSong): Song => ({
  id: song.id,
  title: song.name,
  artist: song.user?.profile?.nickname ?? '',
  seconds: song.length,
})

const toPlaylist = (playlist: RawPlaylist): Playlist => ({
  id: playlist.id,
  title: playlist.name,
  owner: playlist.user?.profile?.nickname ?? '',
  songCount: playlist.public_songs_count ?? 0,
})

const songsIn = (items: RawItem[]) => items.map(unwrap).filter(isSong).filter(isPlayable).map(toSong)
const playlistsIn = (items: RawItem[]) => items.map(unwrap).filter(isPlaylist).map(toPlaylist)

const withoutTimestamps = (lyrics: string) => lyrics.replace(/\[\d+:\d+(?:[.:]\d+)?\]/g, '')

export const createStreetVoice = (send: Send) => {
  const sendOrThrow = async (path: string, request: Request) => {
    const response = await send(path, request)
    if (!response.ok) throw new StreetVoiceError(response.status)
    return response.text
  }

  const request = async <T>(path: string, options: Request = {}): Promise<T> =>
    JSON.parse(await sendOrThrow(path, options)) as T

  const everyItem = async (path: string) => {
    const items: RawItem[] = []
    let hasMore = true
    while (hasMore && items.length < MAX_SONGS) {
      const page = await request<RawPage>(`${path}?limit=${PAGE_SIZE}&offset=${items.length}`)
      items.push(...page.results)
      hasMore = page.next !== null && page.results.length > 0
    }
    return items
  }

  return {
    chart: async (style: string) => songsIn(await everyItem(`/api/v5/chart/realtime/${style}/`)),

    search: async (keyword: string) => {
      const query = `type=song&limit=${PAGE_SIZE}&q=${encodeURIComponent(keyword)}`
      return songsIn((await request<RawPage>(`/api/v5/search/?${query}`)).results)
    },

    playlistSongs: async (id: number) => songsIn(await everyItem(`/api/v5/playlist/${id}/songs/`)),

    featuredPlaylists: async (): Promise<PlaylistGroup[]> => {
      const sections = await request<{ results: { name: string; playlists: RawPlaylist[] }[] }>(
        '/api/v5/playlist_section/',
      )
      return sections.results.map(({ name, playlists }) => ({ title: name, playlists: playlists.map(toPlaylist) }))
    },

    myPlaylists: async (): Promise<PlaylistGroup[]> => {
      const [saved, created] = await Promise.all([
        everyItem('/api/v5/user/me/subscribed_playlists/'),
        everyItem('/api/v5/user/me/playlists/'),
      ])
      return [
        { title: '收藏的歌單', playlists: playlistsIn(saved) },
        { title: '我建立的歌單', playlists: playlistsIn(created) },
      ]
    },

    likedSongs: async () => songsIn(await everyItem('/api/v5/user/me/likes/')),

    lyrics: async (songId: number) =>
      withoutTimestamps((await request<RawSong>(`/api/v5/song/${songId}/`)).lyrics ?? '').trim(),

    streamUrl: async (songId: number) =>
      (await request<{ file: string }>(`/api/v4/song/${songId}/hls/file/`, { method: 'POST' })).file,

    isLiked: async (songId: number) => {
      const statuses = await request<{ id: number; is_like: boolean }[]>('/api/v5/song/like_status/', {
        method: 'POST',
        body: { ids: [songId] },
        needsAccount: true,
      })
      return statuses.some(({ id, is_like }) => id === songId && is_like)
    },

    setLiked: async (songId: number, isLiked: boolean) => {
      await sendOrThrow(`/api/v5/song/${songId}/likes/`, {
        method: isLiked ? 'POST' : 'DELETE',
        needsAccount: true,
      })
    },
  }
}
