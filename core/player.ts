import type { Host, RunningProgram } from './host.ts'
import { nowPlayingText } from './labels.ts'
import type { Player, Song } from './types.ts'
import {
  createReportReader,
  playCommand,
  QUIT,
  REPORT_REQUEST,
  seekCommand,
  TOGGLE_PAUSE,
  VLC_ARGUMENTS,
  VLC_COMMANDS,
} from './vlc.ts'
import type { VlcReport } from './vlc.ts'

const REPORT_EVERY_MS = 1000
const MAX_REPORTS_BEFORE_START = 15
const MAX_FAILURES_IN_A_ROW = 3
const SEEK_SETTLE_MS = 300
const REPORTS_UNTIL_SEEK_SHOWS = 2
const SEEK_TOLERANCE_SECONDS = 4

export const IDLE: Player = { queue: [], index: 0, status: 'idle', elapsed: 0, length: 0, reason: '' }

export const currentSong = ({ queue, index }: Player) => queue[index]

export const isOver = ({ status }: Player) => status === 'idle' || status === 'ended' || status === 'failed'

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))

type Dependencies = {
  streamUrl: (songId: number) => Promise<string>
  onSongChange: () => void
  onSessionClosing: () => void
}

export const createPlayer = (host: Host, { streamUrl, onSongChange, onSessionClosing }: Dependencies) => {
  const { player, repeat } = host.state
  let vlc: Promise<RunningProgram> | null = null
  let running: RunningProgram | null = null
  let reporting: { cancel: () => void } | null = null
  let latestRequest = 0
  let currentUrl: string | null = null
  let hasStarted = false
  let reportsBeforeStart = 0
  let failuresInARow = 0
  let direction: 1 | -1 = 1
  let pendingSeek = 0
  let seekTimer: { cancel: () => void } | null = null
  let uncheckedSeek: { target: number; reports: number; isRetry: boolean } | null = null

  const logToDebug = (error: unknown) => host.log(messageOf(error))

  const change = (fields: Partial<Player>) => player.update(now => ({ ...now, ...fields }))

  const halt = async (status: 'ended' | 'failed', reason = '') => {
    currentUrl = null
    failuresInARow = 0
    host.showNowPlaying(undefined)
    await change({ status, reason, elapsed: 0 })
  }

  const forgetVlc = () => {
    reporting?.cancel()
    reporting = null
    running = null
    vlc = null
  }

  const listen = async (program: RunningProgram) => {
    const readReports = createReportReader()
    const hear = async () => {
      for await (const text of program.output) {
        for (const report of readReports(text)) await onReport(report).catch(logToDebug)
      }
    }
    const isSessionClosing = await hear().then(
      () => false,
      () => true,
    )
    if (running !== program) return
    forgetVlc()
    if (isSessionClosing) onSessionClosing()
    else if (currentUrl !== null) await halt('failed', 'VLC 被關掉了')
  }

  const launchVlc = async () => {
    for (const command of VLC_COMMANDS) {
      const program = await host.open([command, ...VLC_ARGUMENTS]).catch(() => null)
      if (program === null) continue
      running = program
      void listen(program).catch(logToDebug)
      reporting = host.every(REPORT_EVERY_MS, () => void requestReport().catch(logToDebug))
      return program
    }
    throw new Error('找不到 VLC，請先安裝：brew install --cask vlc')
  }

  const tellVlc = async (text: string) => {
    vlc ??= launchVlc()
    const launching = vlc
    const program = await launching.catch(error => {
      if (vlc === launching) vlc = null
      throw error
    })
    await program.send(text)
  }

  const requestReport = async () => {
    const { status } = await player.read()
    if (currentUrl !== null && (status === 'loading' || status === 'playing')) await tellVlc(REPORT_REQUEST)
  }

  const onReport = async ({ state, url, length, elapsed }: VlcReport) => {
    if (currentUrl === null) return
    if (url === currentUrl && elapsed > 0) {
      hasStarted = true
      failuresInARow = 0
    }
    if (!hasStarted) {
      reportsBeforeStart += 1
      if (reportsBeforeStart > MAX_REPORTS_BEFORE_START) await skipUnplayable('VLC 放不出來')
      return
    }
    if (state === 'stopped') {
      await onSongEnd()
      return
    }
    if (url !== currentUrl || !(await hasSeekLanded(elapsed))) return

    const before = await player.read()
    const status = state === 'paused' ? 'paused' : 'playing'
    if (before.status !== status || before.elapsed !== elapsed || before.length !== length) {
      await change({ status, elapsed, length })
    }
  }

  const skipUnplayable = async (reason: string) => {
    const now = await player.read()
    failuresInARow += 1
    if (failuresInARow >= MAX_FAILURES_IN_A_ROW) {
      await halt('failed', `連續 ${MAX_FAILURES_IN_A_ROW} 首播不了（${reason}）`)
      return
    }
    host.toast(`跳過「${currentSong(now)?.title}」：${reason}`)
    await move(direction)
  }

  const play = async (queue: Song[], index: number, startAt = 0) => {
    latestRequest += 1
    const request = latestRequest
    const song = queue[index]
    currentUrl = null
    hasStarted = false
    reportsBeforeStart = 0
    uncheckedSeek = null

    if (song === undefined) {
      await halt('ended')
      return
    }

    await player.update(() => ({ queue, index, status: 'loading', elapsed: startAt, length: song.seconds, reason: '' }))
    host.showNowPlaying(nowPlayingText(song))
    onSongChange()

    let url: string
    try {
      url = await streamUrl(song.id)
      if (!/^https:\/\/\S+$/.test(url)) throw new Error('播放網址怪怪的')
    } catch (error) {
      if (request === latestRequest) await skipUnplayable(messageOf(error))
      return
    }
    if (request !== latestRequest) return

    currentUrl = url
    try {
      await tellVlc(playCommand(url, startAt))
    } catch (error) {
      if (request === latestRequest) await halt('failed', messageOf(error))
    }
  }

  const move = async (step: 1 | -1) => {
    const { queue, index } = await player.read()
    const isRepeatingAll = (await repeat.read()) === 'all'
    const target = index + step
    if (target < 0) await play(queue, isRepeatingAll ? queue.length - 1 : 0)
    else if (target < queue.length) await play(queue, target)
    else if (isRepeatingAll) await play(queue, 0)
    else await halt('ended')
  }

  const onSongEnd = async () => {
    direction = 1
    const { queue, index } = await player.read()
    if ((await repeat.read()) === 'one') await play(queue, index)
    else await move(1)
  }

  const sendSeek = async (target: number, isRetry: boolean) => {
    uncheckedSeek = { target, reports: 0, isRetry }
    await tellVlc(seekCommand(target))
  }

  // While a song is still buffering, VLC sometimes lands far from where it was asked to go.
  const hasSeekLanded = async (elapsed: number) => {
    if (uncheckedSeek === null) return true
    uncheckedSeek.reports += 1
    if (uncheckedSeek.reports < REPORTS_UNTIL_SEEK_SHOWS) return false
    const { target, isRetry } = uncheckedSeek
    uncheckedSeek = null
    if (isRetry || Math.abs(elapsed - target) <= SEEK_TOLERANCE_SECONDS) return true
    await sendSeek(target, true)
    return false
  }

  const seek = async () => {
    const seconds = pendingSeek
    pendingSeek = 0
    const { status, elapsed, length } = await player.read()
    if (status !== 'playing' && status !== 'paused') return
    const target = Math.min(Math.max(elapsed + seconds, 0), length)
    if (currentUrl !== null) await sendSeek(target, false)
    await change({ elapsed: target })
  }

  return {
    quit: async () => {
      latestRequest += 1
      currentUrl = null
      const leaving = vlc
      forgetVlc()
      const program = await leaving?.catch(() => null)
      await program?.send(QUIT)
    },

    playFrom: async (queue: Song[], index: number) => {
      direction = 1
      failuresInARow = 0
      await play(queue, index)
    },

    skip: async (step: 1 | -1) => {
      direction = step
      failuresInARow = 0
      await move(step)
    },

    togglePause: async () => {
      const { queue, index, status, elapsed } = await player.read()
      if (status === 'paused' && currentUrl === null) {
        await play(queue, index, elapsed)
      } else if (status === 'playing' || status === 'paused') {
        await tellVlc(TOGGLE_PAUSE)
        await change({ status: status === 'playing' ? 'paused' : 'playing' })
      } else if (status === 'ended' || status === 'failed') {
        await play(queue, index)
      }
    },

    // VLC lands in the wrong place when seeks arrive in quick succession, so key presses add up to one.
    seekBy: (seconds: number) => {
      pendingSeek += seconds
      seekTimer?.cancel()
      const timer = host.every(SEEK_SETTLE_MS, () => {
        timer.cancel()
        void seek().catch(logToDebug)
      })
      seekTimer = timer
    },
  }
}

export type LocalPlayer = ReturnType<typeof createPlayer>
