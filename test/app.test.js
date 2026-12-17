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
    every: () => ({ cancel: () => {} }),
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

  return { app: createApp(host), state, toVlc, toasts, vlcPlays, signInWindows: () => signInWindows }
}

test('songs that share a title each play themselves', async () => {
  const { app, toVlc } = simulate()
  const songs = [song(1, '晚安'), song(2, '晚安')]
  await app.music.playFrom(songs, 1)
  assert.deepEqual(toVlc, [playCommand(2)])
})

test('seeking moves from where the song is and stays inside it', async () => {
  const { app, state, toVlc, vlcPlays } = simulate()
  await app.music.seekBy(15)
  await app.music.playFrom([song(1)], 0)
  await app.music.seekBy(15)
  assert.deepEqual(toVlc, [playCommand(1)])

  await vlcPlays(1, 100)
  await app.music.seekBy(15)
  assert.equal(toVlc.at(-1), 'seek 115\n')
  assert.equal(state.player.now().elapsed, 115)
  await app.music.seekBy(-300)
  assert.equal(toVlc.at(-1), 'seek 0\n')
  await app.music.seekBy(900)
  assert.equal(toVlc.at(-1), 'seek 200\n')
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
