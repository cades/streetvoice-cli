import { expect, mock, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'
import type { On } from 'claude-code'

import { NOBODY_PLAYING } from '../core/shared-player.ts'
import { IDLE } from '../core/player.ts'

const PANE = {
  plugin: 'streetvoice',
  component: 'Pane',
  requestId: 'streetvoice',
  surface: 'terminal',
  props: {
    title: 'StreetVoice',
    isFocused: true,
    bodyColumns: 56,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const

const rawSong = (id: number) => ({
  type: 'song',
  id,
  name: `歌${id}`,
  length: 200,
  user: { profile: { nickname: '樂團' } },
  enable: true,
  public: true,
  is_blocked: false,
})
const rawPlaylist = (name: string) => ({ type: 'playlist', id: 7, name, public_songs_count: 3, user: { profile: { nickname: '小明' } } })
const pageOf = (results: unknown[]) => ({ next: null, results })

type World = { stored?: Record<string, unknown>;  cookie?: string; isExpired?: boolean; unplayable?: number[]; songIds?: number[]; liked?: number[]; isLikeRefused?: boolean; playlistName?: string }

const simulate = (on: On, { stored = {}, cookie, isExpired = false, unplayable = [], songIds = [1, 2, 3], liked = [], isLikeRefused = false, playlistName = '睡前聽' }: World) => {
  const toVlc: string[] = []
  const fetched: { url: string; method: string; cookie: string | undefined; csrf: string | undefined }[] = []
  const toasts: string[] = []
  const vlcOutput: string[] = []
  let wakeReader: (() => void) | null = null
  const clock = mock.clock(on)
  mock.store(on, stored)
  const statuses: (string | undefined)[] = []

  on('command.register', () => ({ value: { command: 'streetvoice' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.focus', { plugin: '*' }, () => ({}))
  on('ui.status', (_, e) => {
    statuses.push(e.text)
    return { value: undefined }
  })
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  on('ui.toast', (_, e) => {
    toasts.push(String(e.text))
    return { value: undefined }
  })
  on('process.run', () => ({
    value: { exitCode: cookie === undefined ? 44 : 0, stdout: cookie ? encodeURIComponent(cookie) : '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false },
  }))
  on('process.open', () => ({ value: { token: 'vlc' } }) as never)
  on('process.send', (_, e) => {
    toVlc.push((e as unknown as { text: string }).text)
    return { value: undefined } as never
  })
  on('process.read', async () => {
    while (vlcOutput.length === 0) await new Promise<void>(resolve => (wakeReader = resolve))
    return { value: { stream: 'stdout', text: vlcOutput.shift() } } as never
  })
  on('http.fetch', (_, e) => {
    fetched.push({ url: e.url, method: e.init?.method ?? 'GET', cookie: e.init?.headers?.Cookie, csrf: e.init?.headers?.['X-CSRFToken'] })
    const reply = (status: number, body: unknown) => ({
      value: { status, ok: status < 300, headers: {}, text: JSON.stringify(body) },
    })
    const songId = Number(/song\/(\d+)\/hls/.exec(e.url)?.[1])
    if (songId) {
      return unplayable.includes(songId)
        ? reply(404, {})
        : reply(200, { file: `https://akhls.streetvoice.com/${songId}.m3u8` })
    }
    if (e.url.endsWith('/accounts/login/')) {
      const text = '<input type="hidden" name="csrfmiddlewaretoken" value="tok">'
      return { value: { status: 200, ok: true, headers: {}, text } }
    }
    if (e.url.includes('/like_status/')) {
      const { ids } = JSON.parse(String(e.init?.body)) as { ids: number[] }
      return reply(200, ids.map(id => ({ id, is_like: liked.includes(id) })))
    }
    if (/song\/\d+\/likes/.test(e.url)) return isLikeRefused ? reply(403, {}) : reply(200, {})
    if (e.url.includes('/user/me/') && isExpired) return reply(403, {})
    if (e.url.includes('/subscribed_playlists/')) return reply(200, pageOf([{ id: 1, playlist: rawPlaylist(playlistName) }]))
    if (e.url.includes('/user/me/playlists/')) return reply(200, pageOf([]))
    if (e.url.includes('/playlist/7/songs/')) {
      return reply(200, pageOf(songIds.map(id => ({ type: 'playlist_song', id: id + 100, song: rawSong(id) }))))
    }
    return reply(404, {})
  })

  return {
    toVlc,
    fetched,
    toasts,
    statuses,
    clock,
    vlcSays: async (text: string) => {
      vlcOutput.push(text)
      wakeReader?.()
      await clock.settle()
    },
  }
}

const report = (songId: number, elapsed: number) =>
  `200\r\n${elapsed}\r\n( new input: https://akhls.streetvoice.com/${songId}.m3u8 )\r\n( state playing )\r\n`
const STOPPED = '\r\n\r\n( state stopped )\r\n'

type PaneProps = { bodyColumns?: number; scroll?: { offset: number; bodyRows: number } }

const mountPane = ($: Parameters<TestBody>[0], props: PaneProps = {}) => $.ui.mount({ ...PANE, props: { ...PANE.props, ...props } })

const openPane = async ($: Parameters<TestBody>[0], clock: ReturnType<typeof mock.clock>, props: PaneProps = {}) => {
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.command.run({ command: 'streetvoice', args: '' } as never)
  await clock.settle()
  return mountPane($, props)
}

test('without an account the pane offers to sign in', async ($, on) => {
  const { clock, fetched } = simulate(on, {})
  const ui = await openPane($, clock)
  expect(await ui.find({ key: 'sign-in' })).toBeDefined()
  expect(fetched).toEqual([])
  await ui.unmount()
})

test('an expired account asks to sign in again', async ($, on) => {
  const { clock } = simulate(on, { cookie: 'sessionid=old', isExpired: true })
  const ui = await openPane($, clock)
  expect(await ui.find({ type: 'Text', text: /登入過期/ })).toBeDefined()
  expect(await ui.find({ key: 'sign-in' })).toBeDefined()
  await ui.unmount()
})

test('a saved playlist plays through, one song after another', async ($, on) => {
  const { clock, toVlc, fetched, vlcSays } = simulate(on, { cookie: 'sessionid=abc' })
  const ui = await openPane($, clock)

  await ui.press({ key: 'playlist-0-7' })
  await clock.settle()
  await ui.press({ key: 'song-0' })
  await clock.settle()
  expect(toVlc).toEqual(['clear\nadd https://akhls.streetvoice.com/1.m3u8\n'])

  await vlcSays(report(1, 5))
  await vlcSays(STOPPED)
  expect(toVlc.at(-1)).toBe('clear\nadd https://akhls.streetvoice.com/2.m3u8\n')

  await vlcSays(STOPPED)
  expect(toVlc.at(-1)).toBe('clear\nadd https://akhls.streetvoice.com/2.m3u8\n')

  const reads = fetched.filter(({ url, method }) => method === 'GET' && url.includes('/api/'))
  expect(reads.every(({ cookie }) => cookie === 'sessionid=abc')).toBe(true)
  expect(fetched.filter(({ url }) => url.includes('/hls/')).every(({ cookie }) => cookie === undefined)).toBe(true)
  await ui.unmount()
})

test('a song that cannot be played is skipped', async ($, on) => {
  const { clock, toVlc, toasts } = simulate(on, { cookie: 'sessionid=abc', unplayable: [1] })
  const ui = await openPane($, clock)
  await ui.press({ key: 'playlist-0-7' })
  await clock.settle()
  await ui.press({ key: 'song-0' })
  await clock.settle()
  expect(toasts.some(text => text.includes('跳過「歌1」'))).toBe(true)
  expect(toVlc).toEqual(['clear\nadd https://akhls.streetvoice.com/2.m3u8\n'])
  await ui.unmount()
})

test('three unplayable songs in a row stop the player', async ($, on) => {
  const { clock, toVlc } = simulate(on, {
    cookie: 'sessionid=abc',
    unplayable: [1, 2, 3, 4],
    songIds: [1, 2, 3, 4, 5],
  })
  const ui = await openPane($, clock)
  await ui.press({ key: 'playlist-0-7' })
  await clock.settle()
  await ui.press({ key: 'song-0' })
  await clock.settle()
  expect(toVlc).toEqual([])
  expect(await ui.find({ type: 'Text', text: /連續 3 首播不了/ })).toBeDefined()
  await ui.unmount()
})

const playFirstSong = async (ui: Awaited<ReturnType<typeof openPane>>, clock: ReturnType<typeof mock.clock>) => {
  await ui.press({ key: 'playlist-0-7' })
  await clock.settle()
  await ui.press({ key: 'song-0' })
  await clock.settle()
}

test('the heart likes the current song, then takes it back', async ($, on) => {
  const { clock, fetched } = simulate(on, { cookie: 'sessionid=abc' })
  const ui = await openPane($, clock)
  await playFirstSong(ui, clock)
  expect((await ui.find({ key: 'heart' }))?.text).toContain('♡')

  await ui.press({ key: 'heart' })
  await clock.settle()
  expect((await ui.find({ key: 'heart' }))?.text).toContain('♥')
  await ui.press({ key: 'heart' })
  await clock.settle()
  expect((await ui.find({ key: 'heart' }))?.text).toContain('♡')

  const writes = fetched.filter(({ url }) => url.endsWith('/song/1/likes/'))
  expect(writes.map(({ method }) => method)).toEqual(['POST', 'DELETE'])
  expect(writes[0]).toEqual({
    url: 'https://streetvoice.com/api/v5/song/1/likes/',
    method: 'POST',
    cookie: 'sessionid=abc; csrf-token=tok',
    csrf: 'tok',
  })
  await ui.unmount()
})

test('a song liked earlier shows a full heart', async ($, on) => {
  const { clock } = simulate(on, { cookie: 'sessionid=abc', liked: [1] })
  const ui = await openPane($, clock)
  await playFirstSong(ui, clock)
  expect((await ui.find({ key: 'heart' }))?.text).toContain('♥')
  await ui.unmount()
})

test('a refused like leaves the heart as it was and says so', async ($, on) => {
  const { clock, toasts } = simulate(on, { cookie: 'sessionid=abc', isLikeRefused: true })
  const ui = await openPane($, clock)
  await playFirstSong(ui, clock)
  await ui.press({ key: 'heart' })
  await clock.settle()
  expect((await ui.find({ key: 'heart' }))?.text).toContain('♡')
  expect(toasts.some(text => text.includes('403'))).toBe(true)
  await ui.unmount()
})

const lastSongSent = (toVlc: string[]) => toVlc.filter(text => text.startsWith('clear')).at(-1)
const playing = (songId: number) => `clear\nadd https://akhls.streetvoice.com/${songId}.m3u8\n`

test('without repeat the player stops after the last song', async ($, on) => {
  const { clock, toVlc, vlcSays } = simulate(on, { cookie: 'sessionid=abc', songIds: [1] })
  const ui = await openPane($, clock)
  await playFirstSong(ui, clock)
  await vlcSays(report(1, 5))
  await vlcSays(STOPPED)
  expect(toVlc).toEqual([playing(1)])
  expect(await ui.find({ type: 'Text', text: /播完了/ })).toBeDefined()
  await ui.unmount()
})

test('repeating all goes from the last song back to the first, and the other way', async ($, on) => {
  const { clock, toVlc, vlcSays } = simulate(on, { cookie: 'sessionid=abc', songIds: [1, 2] })
  const ui = await openPane($, clock)
  await playFirstSong(ui, clock)
  await ui.press({ key: 'repeat' })
  await clock.settle()
  expect((await ui.find({ key: 'repeat' }))?.text).toContain('全部')

  await vlcSays(report(1, 5))
  await vlcSays(STOPPED)
  expect(lastSongSent(toVlc)).toBe(playing(2))
  await vlcSays(report(2, 5))
  await vlcSays(STOPPED)
  expect(lastSongSent(toVlc)).toBe(playing(1))

  await ui.press({ key: 'previous' })
  await clock.settle()
  expect(lastSongSent(toVlc)).toBe(playing(2))
  await ui.unmount()
})

test('repeating one replays the song until the person skips it', async ($, on) => {
  const { clock, toVlc, vlcSays } = simulate(on, { cookie: 'sessionid=abc', songIds: [1, 2] })
  const ui = await openPane($, clock)
  await playFirstSong(ui, clock)
  await ui.press({ key: 'repeat' })
  await ui.press({ key: 'repeat' })
  await clock.settle()
  expect((await ui.find({ key: 'repeat' }))?.text).toContain('單首')

  await vlcSays(report(1, 5))
  await vlcSays(STOPPED)
  expect(toVlc).toEqual([playing(1), playing(1)])

  await ui.press({ key: 'next' })
  await clock.settle()
  expect(lastSongSent(toVlc)).toBe(playing(2))

  await ui.press({ key: 'repeat' })
  await clock.settle()
  expect((await ui.find({ key: 'repeat' }))?.text).toContain('關')
  await ui.unmount()
})

const song = (id: number) => ({ id, title: `歌${id}`, artist: '樂團', seconds: 200 })
const playedElsewhere = {
  'shared-1': {
    ...NOBODY_PLAYING,
    leader: 'another session',
    sign: 5,
    repeat: 'all',
    player: { queue: [song(1), song(2)], index: 1, status: 'playing', elapsed: 65, length: 200, reason: '' },
  },
}

test('the pane shows what another session is playing, and its buttons go to that session', async ($, on) => {
  const { clock, toVlc, statuses } = simulate(on, { cookie: 'sessionid=abc', stored: playedElsewhere })
  const ui = await openPane($, clock)
  expect(await ui.find({ type: 'Text', text: /1:05 \/ 3:20/ })).toBeDefined()
  expect(statuses.at(-1)).toMatch(/歌2/)
  await ui.press({ key: 'toggle' })
  await clock.advance(1200)
  expect(toVlc).toEqual([])
  await ui.unmount()
})

test('closing the session gives up the song, and clearing the conversation does not', async ($, on) => {
  const { clock, toVlc } = simulate(on, { cookie: 'sessionid=abc' })
  const ui = await openPane($, clock)
  await playFirstSong(ui, clock)
  const ending = { sessionId: 'one', resume: { id: 'one' } }
  await $.session.end({ ...ending, reason: 'clear' } as never)
  expect(toVlc.at(-1)).not.toBe('quit\n')
  await $.session.end({ ...ending, reason: 'prompt_input_exit' } as never)
  expect(toVlc.at(-1)).toBe('quit\n')
  await ui.unmount()
})

test('the pane starts in synthwave and says so', async ($, on) => {
  const { clock } = simulate(on, {})
  const ui = await openPane($, clock)
  expect(await ui.find({ type: 'Text', text: /t 主題：合成器浪潮/ })).toBeDefined()
  await ui.unmount()
})

const sharedWithTheme = (theme: string) => ({ 'shared-1': { ...NOBODY_PLAYING, theme } })

test('a theme saved earlier is used', async ($, on) => {
  const { clock } = simulate(on, { stored: sharedWithTheme('record-shop') })
  const ui = await openPane($, clock)
  expect(await ui.find({ type: 'Text', text: /主題：黑膠唱片行/ })).toBeDefined()
  await ui.unmount()
})

test('/sv theme switches to the next theme, names it and shares it', async ($, on) => {
  const written: unknown[] = []
  on('store.set', { key: 'shared-1' }, (_, e, next) => {
    written.push(e.value)
    return next(e)
  })
  simulate(on, {})
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect(await $.command.run({ command: 'streetvoice', args: 'theme' } as never)).toMatchObject({ text: '主題：黑膠唱片行' })
  expect(written.at(-1)).toMatchObject({ theme: 'record-shop' })
  expect(await $.command.run({ command: 'streetvoice', args: 'theme' } as never)).toMatchObject({ text: '主題：合成器浪潮' })
})

test('switching themes leaves the music and the page alone', async ($, on) => {
  const { clock, toVlc, vlcSays } = simulate(on, { cookie: 'sessionid=abc' })
  const ui = await openPane($, clock)
  await playFirstSong(ui, clock)
  await vlcSays(report(1, 5))
  const sent = toVlc.length

  await $.command.run({ command: 'streetvoice', args: 'theme' } as never)
  await clock.settle()
  expect(toVlc).toHaveLength(sent)
  expect(await ui.find({ key: 'song-0' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /0:05/ })).toBeDefined()
  await ui.unmount()
})

test('state saved before themes existed opens in synthwave', async ($, on) => {
  const beforeThemes = { leader: null, sign: 3, orders: [], player: IDLE, repeat: 'all', heart: null, accountChanges: 0 }
  const { clock } = simulate(on, { stored: { 'shared-1': beforeThemes } })
  const ui = await openPane($, clock)
  expect(await ui.find({ type: 'Text', text: /主題：合成器浪潮/ })).toBeDefined()
  expect((await ui.find({ key: 'repeat' }))?.text).toContain('全部')
  await ui.unmount()
})

test('a theme chosen in another window shows here on the next look at the shared player', async ($, on) => {
  // Registered before mock.store, so it wraps it and answers first.
  let chosenElsewhere: string | undefined
  on('store.get', { key: 'shared-1' }, async (_, e, next) => {
    const answer = await next(e)
    if (chosenElsewhere === undefined || answer.deny !== undefined) return answer
    return { ...answer, value: { ...NOBODY_PLAYING, ...(answer.value as object | undefined), theme: chosenElsewhere } }
  })
  const { clock } = simulate(on, {})
  const ui = await openPane($, clock)
  expect(await ui.find({ type: 'Text', text: /主題：合成器浪潮/ })).toBeDefined()

  chosenElsewhere = 'record-shop'
  await clock.advance(400)
  expect(await ui.find({ type: 'Text', text: /主題：黑膠唱片行/ })).toBeDefined()
  await ui.unmount()
})

const FOCUS_GLOW = '"backgroundColor":"#ff2a6d"'

test('liked songs and every playlist look like something to open', async ($, on) => {
  const { clock } = simulate(on, { cookie: 'sessionid=abc' })
  const ui = await openPane($, clock)
  const likes = await ui.find({ key: 'likes' })
  expect(likes?.text).toContain('喜歡的歌')
  expect(likes?.text).toContain('›')
  expect(likes?.children).toContainEqual(expect.objectContaining({ type: 'Box' }))
  expect((await ui.find({ key: 'playlist-0-7' }))?.text).toContain('›')
  await ui.unmount()
})

test('the focused row glows and the others do not', async ($, on) => {
  const { clock } = simulate(on, { cookie: 'sessionid=abc' })
  const ui = await openPane($, clock)
  expect(JSON.stringify(await ui.find({ key: 'likes' }))).toContain(FOCUS_GLOW)
  expect(JSON.stringify(await ui.find({ key: 'playlist-0-7' }))).not.toContain(FOCUS_GLOW)

  const move = { component: 'Pane', requestId: 'streetvoice', plugin: 'streetvoice', origin: { kind: 'person' } }
  await $.ui.focus({ ...move, element: 'playlist-0-7' } as never)
  await clock.settle()
  expect(JSON.stringify(await ui.find({ key: 'playlist-0-7' }))).toContain(FOCUS_GLOW)
  expect(JSON.stringify(await ui.find({ key: 'likes' }))).not.toContain(FOCUS_GLOW)
  await ui.unmount()
})

test('a long playlist name is cut short and keeps its arrow', async ($, on) => {
  const { clock } = simulate(on, { cookie: 'sessionid=abc', playlistName: '很'.repeat(60) })
  const expectCutWithArrow = async (ui: Awaited<ReturnType<typeof mountPane>>) => {
    const row = await ui.find({ key: 'playlist-0-7' })
    expect(row?.text).toContain('…')
    expect(row?.text).toContain('›')
    await ui.unmount()
  }
  await expectCutWithArrow(await openPane($, clock))
  await expectCutWithArrow(await mountPane($, { bodyColumns: 40 }))
})

test('nothing played yet says so', async ($, on) => {
  const { clock } = simulate(on, { cookie: 'sessionid=abc' })
  const ui = await openPane($, clock)
  expect(await ui.find({ type: 'Text', text: /還沒放歌/ })).toBeDefined()
  await ui.unmount()
})

test('five hundred songs still draw', async ($, on) => {
  const { clock } = simulate(on, { cookie: 'sessionid=abc', songIds: Array.from({ length: 500 }, (_, index) => index + 1) })
  const ui = await openPane($, clock)
  await ui.press({ key: 'playlist-0-7' })
  await clock.settle()
  expect(await ui.drawn()).toBeDefined()
  expect(await ui.find({ key: 'song-499' })).toBeDefined()
  await ui.unmount()
})

const drawnIn = async (ui: Awaited<ReturnType<typeof mountPane>>, key: string) => JSON.stringify(await ui.drawn({ in: key }))

test('the art moves while a song plays', async ($, on) => {
  const { clock, vlcSays } = simulate(on, { cookie: 'sessionid=abc' })
  const ui = await openPane($, clock)
  await playFirstSong(ui, clock)
  await vlcSays(report(1, 5))
  for (const key of ['sunset', 'spectrum']) {
    const before = await drawnIn(ui, key)
    await ui.advance(500)
    expect(await drawnIn(ui, key)).not.toBe(before)
  }
  await ui.unmount()
})

test('the art holds still when motion is reduced or the window is elsewhere', async ($, on) => {
  const { clock, vlcSays } = simulate(on, { cookie: 'sessionid=abc' })
  const ui = await openPane($, clock)
  await playFirstSong(ui, clock)
  await vlcSays(report(1, 5))
  const holdsStill = async () => {
    const before = await drawnIn(ui, 'sunset')
    await ui.advance(500)
    expect(await drawnIn(ui, 'sunset')).toBe(before)
  }

  await ui.setMotionReduced(true)
  await holdsStill()
  await ui.setMotionReduced(false)
  await ui.setWindowFocused(false)
  await holdsStill()
  await ui.unmount()
})

test('the art holds still when nothing plays', async ($, on) => {
  const { clock } = simulate(on, { cookie: 'sessionid=abc' })
  const ui = await openPane($, clock)
  for (const key of ['sunset', 'spectrum']) {
    const before = await drawnIn(ui, key)
    await ui.advance(500)
    expect(await drawnIn(ui, key)).toBe(before)
  }
  await ui.unmount()
})

test('a short pane drops the art and keeps the list', async ($, on) => {
  const { clock } = simulate(on, { cookie: 'sessionid=abc' })
  const ui = await openPane($, clock, { scroll: { offset: 0, bodyRows: 18 } })
  expect(await ui.find({ key: 'sunset' })).toBeUndefined()
  expect(await ui.find({ key: 'likes' })).toBeDefined()
  await ui.unmount()
})

test('VS Code gets the theme without the art', async ($, on) => {
  const { clock } = simulate(on, { cookie: 'sessionid=abc' })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.command.run({ command: 'streetvoice', args: '' } as never)
  await clock.settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })
  expect(await ui.find({ key: 'sunset' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /主題：合成器浪潮/ })).toBeDefined()
  await ui.unmount()
})

const RECORD_SHOP = sharedWithTheme('record-shop')

test('the record shop keeps every player key', async ($, on) => {
  const { clock } = simulate(on, { cookie: 'sessionid=abc', stored: RECORD_SHOP })
  const ui = await openPane($, clock)
  for (const key of ['previous', 'toggle', 'next', 'repeat']) expect(await ui.find({ key })).toBeDefined()
  await playFirstSong(ui, clock)
  expect(await ui.find({ key: 'heart' })).toBeDefined()
  await ui.unmount()
})

test('record shop entries have a cover, a name and an arrow', async ($, on) => {
  const { clock } = simulate(on, { cookie: 'sessionid=abc', stored: RECORD_SHOP, playlistName: '很'.repeat(60) })
  const ui = await openPane($, clock)
  const likes = await ui.find({ key: 'likes' })
  expect(likes?.text).toContain('喜歡的歌')
  expect(likes?.text).toContain('›')
  expect(JSON.stringify(likes)).toContain('#c2386b')
  const playlist = await ui.find({ key: 'playlist-0-7' })
  expect(playlist?.text).toContain('…')
  expect(playlist?.text).toContain('›')
  await ui.unmount()
})

test('the record spins only while a song plays', async ($, on) => {
  const { clock, vlcSays } = simulate(on, { cookie: 'sessionid=abc', stored: RECORD_SHOP })
  const ui = await openPane($, clock)
  const still = await drawnIn(ui, 'vinyl')
  await ui.advance(500)
  expect(await drawnIn(ui, 'vinyl')).toBe(still)

  await playFirstSong(ui, clock)
  await vlcSays(report(1, 5))
  const before = await drawnIn(ui, 'vinyl')
  await ui.advance(500)
  expect(await drawnIn(ui, 'vinyl')).not.toBe(before)
  await ui.unmount()
})

test('the record shop says when nothing plays and when playback fails', async ($, on) => {
  const { clock } = simulate(on, {
    cookie: 'sessionid=abc',
    stored: RECORD_SHOP,
    unplayable: [1, 2, 3, 4],
    songIds: [1, 2, 3, 4, 5],
  })
  const ui = await openPane($, clock)
  expect(await ui.find({ type: 'Text', text: /還沒放歌/ })).toBeDefined()
  await playFirstSong(ui, clock)
  expect(await ui.find({ type: 'Text', text: /連續 3 首播不了/ })).toBeDefined()
  await ui.unmount()
})

test('a short pane keeps the record shop player without the record', async ($, on) => {
  const { clock } = simulate(on, { cookie: 'sessionid=abc', stored: RECORD_SHOP })
  const ui = await openPane($, clock, { scroll: { offset: 0, bodyRows: 14 } })
  expect(await ui.find({ key: 'vinyl' })).toBeUndefined()
  expect(await ui.find({ key: 'toggle' })).toBeDefined()
  await ui.unmount()
})

test('a narrow pane drops the art rather than squeeze it', async ($, on) => {
  const { clock } = simulate(on, { cookie: 'sessionid=abc' })
  const synthwave = await openPane($, clock, { bodyColumns: 40 })
  expect(await synthwave.find({ key: 'sunset' })).toBeUndefined()
  expect(await synthwave.find({ key: 'spectrum' })).toBeUndefined()
  expect(await synthwave.find({ key: 'likes' })).toBeDefined()
  await synthwave.unmount()

  await $.command.run({ command: 'streetvoice', args: 'theme' } as never)
  const recordShop = await mountPane($, { bodyColumns: 40 })
  expect(await recordShop.find({ key: 'vinyl' })).toBeUndefined()
  expect(await recordShop.find({ key: 'toggle' })).toBeDefined()
  await recordShop.unmount()
})
