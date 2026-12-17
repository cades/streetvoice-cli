import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setImmediate as settle } from 'node:timers/promises'

import { createState } from '../cli/state.ts'
import { createApp } from '../core/app.ts'

const song = (id, title = `歌${id}`) => ({ id, title, artist: '樂團', seconds: 200 })
const playCommand = id => `clear\nadd https://akhls.streetvoice.com/${id}.m3u8\n`
const reply = (status, body = {}) => ({ status, ok: status < 300, text: JSON.stringify(body) })

const simulate = ({ cookie = null, signIn = async () => ({ exitCode: 0, stderr: '' }) } = {}) => {
  const toVlc = []
  const toasts = []
  const vlcOutput = []
  let wakeReader = () => {}
  let signInWindows = 0
  let timers = []
  const state = createState(() => {})

  const host = {
    state,
    fetch: async url => {
      const songId = /song\/(\d+)\/hls/.exec(url)?.[1]
      if (songId !== undefined) return reply(200, { file: `https://akhls.streetvoice.com/${songId}.m3u8` })
      return url.includes('/user/me/') ? reply(403) : reply(404)
    },
    run: async () => (cookie === null ? { exitCode: 44, stdout: '' } : { exitCode: 0, stdout: cookie }),
    open: async () => ({
      output: (async function* () {
        while (true) {
          while (vlcOutput.length === 0) await new Promise(resolve => (wakeReader = resolve))
          yield vlcOutput.shift()
        }
      })(),
      send: async text => toVlc.push(text),
    }),
    openSignInWindow: () => {
      signInWindows += 1
      return signIn()
    },
    every: (_milliseconds, task) => {
      timers.push(task)
      return { cancel: () => (timers = timers.filter(timer => timer !== task)) }
    },
    toast: text => toasts.push(text),
    log: () => {},
    showNowPlaying: () => {},
    onPageLoaded: () => {},
  }

  const vlcPlays = async (id, elapsed) => {
    vlcOutput.push(`200\r\n${elapsed}\r\n( new input: https://akhls.streetvoice.com/${id}.m3u8 )\r\n( state playing )\r\n`)
    wakeReader()
    await settle()
  }

  const letTimersFire = async () => {
    for (const task of timers) task()
    await settle()
  }

  return { app: createApp(host), letTimersFire, state, toVlc, toasts, vlcPlays, signInWindows: () => signInWindows }
}

test('songs that share a title each play themselves', async () => {
  const { app, toVlc } = simulate()
  const songs = [song(1, '晚安'), song(2, '晚安')]
  await app.music.playFrom(songs, 1)
  assert.deepEqual(toVlc, [playCommand(2)])
})

test('seeking moves from where the song is and stays inside it', async () => {
  const { app, state, toVlc, vlcPlays, letTimersFire } = simulate()
  const seeks = () => toVlc.filter(text => text.startsWith('seek'))
  const seek = async seconds => {
    app.music.seekBy(seconds)
    await letTimersFire()
  }
  await app.music.playFrom([song(1)], 0)
  await seek(15)
  assert.deepEqual(seeks(), [])

  await vlcPlays(1, 100)
  await seek(15)
  assert.equal(state.player.now().elapsed, 115)
  await seek(-300)
  await seek(900)
  assert.deepEqual(seeks(), ['seek 115\n', 'seek 0\n', 'seek 200\n'])
})

test('quick seeks reach VLC as one', async () => {
  const { app, toVlc, vlcPlays, letTimersFire } = simulate()
  await app.music.playFrom([song(1)], 0)
  await vlcPlays(1, 100)
  app.music.seekBy(15)
  app.music.seekBy(15)
  app.music.seekBy(-15)
  app.music.seekBy(15)
  await letTimersFire()
  assert.deepEqual(toVlc.filter(text => text.startsWith('seek')), ['seek 130\n'])
})

test('a seek that VLC gets wrong is sent once more, and stale positions do not show', async () => {
  const { app, state, toVlc, vlcPlays, letTimersFire } = simulate()
  const seeks = () => toVlc.filter(text => text.startsWith('seek')).length
  await app.music.playFrom([song(1)], 0)
  await vlcPlays(1, 1)
  app.music.seekBy(30)
  await letTimersFire()

  await vlcPlays(1, 2)
  assert.deepEqual([seeks(), state.player.now().elapsed], [1, 31])
  await vlcPlays(1, 9)
  assert.deepEqual([seeks(), state.player.now().elapsed], [2, 31])
  await vlcPlays(1, 31)
  await vlcPlays(1, 32)
  assert.deepEqual([seeks(), state.player.now().elapsed], [2, 32])
})

test('changing genre goes round the list both ways, on the chart only', async () => {
  const { app, state } = simulate()
  const styleAfter = async step => {
    await app.changeStyle(step)
    return state.screen.now().style
  }
  await app.openTab('lyrics')
  assert.equal(await styleAfter(1), 'all')
  await app.openTab('chart')
  assert.equal(await styleAfter(-1), 'explore')
  assert.equal(await styleAfter(1), 'all')
  assert.equal(await styleAfter(1), 'rock')
})

test('going back to the account tab while signing in does not offer a second window', async () => {
  let closeWindow
  const { app, state, signInWindows } = simulate({ signIn: () => new Promise(resolve => (closeWindow = resolve)) })
  const signingIn = app.signIn()
  await settle()
  await app.openTab('lyrics')
  await app.openTab('mine')
  assert.equal(state.screen.now().page.kind, 'signing-in')
  await app.signIn()
  assert.equal(signInWindows(), 1)

  closeWindow({ exitCode: 1, stderr: '視窗關掉了，還沒登入\n' })
  await signingIn
  assert.deepEqual(state.screen.now().page, { kind: 'signed-out', text: '視窗關掉了，還沒登入' })
})

test('an expired session asks to sign in again', async () => {
  const { app, state } = simulate({ cookie: 'sessionid=old' })
  await app.openTab('mine')
  assert.equal(state.screen.now().page.kind, 'signed-out')
  assert.match(state.screen.now().page.text, /登入過期/)
})
