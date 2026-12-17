import { setImmediate as settle } from 'node:timers/promises'

import { createCell, createState } from '../cli/state.ts'
import { createApp } from '../core/app.ts'
import { NOBODY_PLAYING } from '../core/shared-player.ts'
import { REPORT_REQUEST } from '../core/vlc.ts'

export const song = (id, title = `歌${id}`) => ({ id, title, artist: '樂團', seconds: 200 })
export const playCommand = (id, startAt) =>
  `clear\nadd https://akhls.streetvoice.com/${id}.m3u8${startAt === undefined ? '' : ` :start-time=${startAt}`}\n`
const reply = (status, body = {}) => ({ status, ok: status < 300, text: JSON.stringify(body) })

const VLC_EXIT = Symbol('VLC exit')
const SESSION_CLOSING = Symbol('session closing')

const withoutAccount = () => ({ cookie: null })

/** One session of the player. Sessions given the same `shared` cell and `keychain` run on the same computer. */
export const simulate = ({
  keychain = withoutAccount(),
  shared = createCell(NOBODY_PLAYING, () => {}),
  signIn = async () => ({ exitCode: 0, stderr: '' }),
} = {}) => {
  const toVlc = []
  const toasts = []
  const vlcOutput = []
  let wakeReader = () => {}
  let signInWindows = 0
  let timers = []
  let nowPlaying
  const state = createState(() => {})

  const host = {
    state,
    fetch: async url => {
      const songId = /song\/(\d+)\/hls/.exec(url)?.[1]
      if (songId !== undefined) return reply(200, { file: `https://akhls.streetvoice.com/${songId}.m3u8` })
      return url.includes('/user/me/') ? reply(403) : reply(404)
    },
    shared,
    run: async argv => {
      if (argv.includes('delete-generic-password')) keychain.cookie = null
      return keychain.cookie === null ? { exitCode: 44, stdout: '' } : { exitCode: 0, stdout: keychain.cookie }
    },
    open: async () => ({
      output: (async function* () {
        while (true) {
          while (vlcOutput.length === 0) await new Promise(resolve => (wakeReader = resolve))
          const next = vlcOutput.shift()
          if (next === VLC_EXIT) return
          if (next === SESSION_CLOSING) throw new Error('aborted')
          yield next
        }
      })(),
      send: async text => {
        if (text !== REPORT_REQUEST) toVlc.push(text)
      },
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
    showNowPlaying: text => (nowPlaying = text),
    onPageLoaded: () => {},
  }

  const vlcSends = async output => {
    vlcOutput.push(output)
    wakeReader()
    await settle()
  }

  const vlcPlays = (id, elapsed) =>
    vlcSends(`200\r\n${elapsed}\r\n( new input: https://akhls.streetvoice.com/${id}.m3u8 )\r\n( state playing )\r\n`)

  const letTimersFire = async () => {
    for (const task of timers) task()
    await settle()
  }

  return {
    app: createApp(host),
    letTimersFire,
    state,
    toVlc,
    toasts,
    vlcPlays,
    vlcExits: () => vlcSends(VLC_EXIT),
    startsClosing: () => vlcSends(SESSION_CLOSING),
    signInWindows: () => signInWindows,
    nowPlaying: () => nowPlaying,
  }
}
