import { createAccount } from './account.ts'
import type { Host } from './host.ts'
import { remember } from './memory.ts'
import { createPlayer, currentSong, messageOf } from './player.ts'
import { sharePlayer } from './shared-player.ts'
import { CHART_STYLES, createStreetVoice, StreetVoiceError } from './streetvoice.ts'
import type { Send } from './streetvoice.ts'
import type { Heart, Page, Playlist, Repeat, Screen, Song, Tab, ThemeId } from './types.ts'

const ORIGIN = 'https://streetvoice.com'

const NEXT_REPEAT: Record<Repeat, Repeat> = { off: 'all', all: 'one', one: 'off' }

export const FIRST_SCREEN: Screen = { tab: 'mine', style: 'all', keyword: '', page: { kind: 'loading' } }

export const createApp = (surroundings: Host) => {
  const screen = remember(surroundings.state.screen)
  const player = remember(surroundings.state.player)
  const host = { ...surroundings, state: { ...surroundings.state, screen, player } }
  const account = createAccount(host)

  const logToDebug = (error: unknown) => host.log(messageOf(error))

  let csrfToken: string | null = null

  const readCsrfToken = async () => {
    // A mod cannot see Set-Cookie; the sign-in form carries the same token.
    const { text } = await host.fetch(`${ORIGIN}/accounts/login/`, { method: 'GET', headers: {} })
    const token = /name="csrfmiddlewaretoken" value="(\w+)"/.exec(text)?.[1]
    if (token === undefined) throw new Error('街聲的登入頁改版了，拿不到防偽碼')
    return token
  }

  const send: Send = async (path, { method = 'GET', body, needsAccount = method === 'GET' }) => {
    const headers: Record<string, string> = {}
    const session = needsAccount ? await account.cookie() : null
    if (session !== null) headers.Cookie = session
    if (session !== null && method !== 'GET') {
      csrfToken ??= await readCsrfToken()
      headers.Cookie = `${session}; csrf-token=${csrfToken}`
      headers['X-CSRFToken'] = csrfToken
      headers.Referer = `${ORIGIN}/`
    }
    if (body !== undefined) headers['Content-Type'] = 'application/json'

    return host.fetch(`${ORIGIN}${path}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
  }

  const streetVoice = createStreetVoice(send)
  const vlcPlayer = createPlayer(host, {
    streamUrl: streetVoice.streamUrl,
    onSongChange: () => {
      void followLyrics().catch(logToDebug)
      void refreshHeart().catch(logToDebug)
    },
    onSessionClosing: () => void leave().catch(logToDebug),
  })
  const { join, leave, tellAccountChanged, repeat, heart, theme, music } = sharePlayer(host, vlcPlayer, {
    redraw: async () => {
      await screen.redraw()
      await player.redraw()
    },
    onSongChange: () => void followLyrics().catch(logToDebug),
    onAccountChange: () => {
      account.forget()
      csrfToken = null
      void followAccount().catch(logToDebug)
    },
  })
  let latestPage = 0
  let isSavingLike = false
  let isSigningIn = false

  const show = async (change: Partial<Screen>, load: () => Promise<Page>) => {
    latestPage += 1
    const request = latestPage
    await screen.update(now => ({ ...now, ...change, page: { kind: 'loading' } }))
    const page = await load().catch((error): Page => ({ kind: 'message', text: messageOf(error) }))
    if (request !== latestPage) return
    await screen.update(now => ({ ...now, page }))
    await host.onPageLoaded(await screen.read())
  }

  const songs = async (title: string, found: Promise<Song[]>, parent: Tab | null = null): Promise<Page> => ({
    kind: 'songs',
    title,
    songs: await found,
    parent,
  })

  const loadMine = async (): Promise<Page> => {
    if (isSigningIn) return { kind: 'signing-in' }
    if ((await account.cookie()) === null) return { kind: 'signed-out', text: '登入後才看得到你收藏的歌單。' }
    try {
      return { kind: 'playlists', groups: await streetVoice.myPlaylists(), hasLikes: true }
    } catch (error) {
      const isExpired = error instanceof StreetVoiceError && (error.status === 401 || error.status === 403)
      if (isExpired) return { kind: 'signed-out', text: '登入過期了，再登入一次就好。' }
      throw error
    }
  }

  const loadLyrics = async (): Promise<Page> => {
    const song = currentSong(await player.read())
    if (song === undefined) return { kind: 'message', text: '先放一首歌，這裡就會有歌詞。' }
    return { kind: 'lyrics', title: song.title, text: (await streetVoice.lyrics(song.id)) || '這首沒有附歌詞。' }
  }

  const openChart = (style: string) =>
    show({ tab: 'chart', style }, () => songs('即時排行', streetVoice.chart(style)))

  const search = (keyword: string) =>
    show({ tab: 'search', keyword }, async () =>
      keyword === ''
        ? { kind: 'message', text: '輸入歌名或歌手，按 Enter。' }
        : songs(`「${keyword}」的搜尋結果`, streetVoice.search(keyword)),
    )

  const openTab = async (tab: Tab) => {
    const { style, keyword } = await screen.read()
    if (tab === 'mine') await show({ tab }, loadMine)
    if (tab === 'chart') await openChart(style)
    if (tab === 'search') await search(keyword)
    if (tab === 'playlists') {
      await show({ tab }, async () => ({
        kind: 'playlists',
        groups: await streetVoice.featuredPlaylists(),
        hasLikes: false,
      }))
    }
    if (tab === 'lyrics') await show({ tab }, loadLyrics)
  }

  const followLyrics = async () => {
    if ((await screen.read()).tab === 'lyrics') await openTab('lyrics')
  }

  const followAccount = async () => {
    if ((await screen.read()).tab === 'mine') await openTab('mine')
  }

  const showHeart = async (songId: number, isLiked: boolean) => {
    const isStillCurrent = currentSong(await player.read())?.id === songId
    if (isStillCurrent) await heart.update((): Heart => ({ songId, isLiked }))
  }

  const refreshHeart = async () => {
    const song = currentSong(await player.read())
    if (song === undefined || (await account.cookie()) === null) return
    await showHeart(song.id, await streetVoice.isLiked(song.id))
  }

  const toggleLike = async () => {
    const song = currentSong(await player.read())
    if (song === undefined || isSavingLike) return
    if ((await account.cookie()) === null) {
      host.toast('先登入街聲，才能按喜歡')
      return
    }
    isSavingLike = true
    try {
      const known = await heart.read()
      const wasLiked = known?.songId === song.id ? known.isLiked : await streetVoice.isLiked(song.id)
      await streetVoice.setLiked(song.id, !wasLiked)
      await showHeart(song.id, !wasLiked)
      host.toast(wasLiked ? `♡ 取消喜歡「${song.title}」` : `♥ 喜歡「${song.title}」`)
    } catch (error) {
      csrfToken = null
      host.toast(`沒存成功：${messageOf(error)}`)
    } finally {
      isSavingLike = false
    }
  }

  const showMine = (page: Page) => {
    latestPage += 1
    return screen.update((now): Screen => ({ ...now, tab: 'mine', page }))
  }

  return {
    join,
    leave,
    music,
    toggleLike,
    openTab,
    changeRepeat: () => repeat.update(now => NEXT_REPEAT[now]),
    changeTheme: (change: (now: ThemeId) => ThemeId) => theme.update(change),
    openChart,
    search,

    changeStyle: async (step: 1 | -1) => {
      const { tab, style } = await screen.read()
      if (tab !== 'chart') return
      const index = CHART_STYLES.findIndex(({ id }) => id === style)
      const next = CHART_STYLES.at((index + step) % CHART_STYLES.length)
      if (next !== undefined) await openChart(next.id)
    },

    goBack: async () => {
      const { page } = await screen.read()
      if (page.kind === 'songs' && page.parent !== null) await openTab(page.parent)
    },

    openPlaylist: (playlist: Playlist, parent: Tab) =>
      show({}, () => songs(playlist.title, streetVoice.playlistSongs(playlist.id), parent)),

    openLikes: () => show({}, () => songs('喜歡的歌', streetVoice.likedSongs(), 'mine')),

    signIn: async () => {
      if (isSigningIn) return
      isSigningIn = true
      await showMine({ kind: 'signing-in' })
      try {
        await account.signIn()
      } catch (error) {
        isSigningIn = false
        await showMine({ kind: 'signed-out', text: messageOf(error) })
        return
      }
      isSigningIn = false
      csrfToken = null
      await tellAccountChanged()
      host.toast('街聲登入好了')
      void refreshHeart().catch(logToDebug)
      await openTab('mine')
    },

    signOut: async () => {
      await account.signOut()
      csrfToken = null
      await tellAccountChanged()
      await heart.update(() => null)
      await openTab('mine')
    },
  }
}

export type App = ReturnType<typeof createApp>
