import type { Cell, Host } from './host.ts'
import { nowPlayingText } from './labels.ts'
import { drawIfNew, isSame } from './memory.ts'
import { currentSong, IDLE, isOver, messageOf } from './player.ts'
import type { LocalPlayer } from './player.ts'
import type { Heart, Player, Repeat, Song, ThemeId } from './types.ts'

const LOOK_EVERY_MS = 300
const LOOKS_BETWEEN_SIGNS = 4
const LOOKS_UNTIL_GONE = 15

type Order =
  | { kind: 'play'; queue: Song[]; index: number }
  | { kind: 'skip'; step: 1 | -1 }
  | { kind: 'toggle-pause' }
  | { kind: 'seek'; seconds: number }

/** What all sessions see. One of them, the leader, runs VLC and carries out the orders of the others. */
export type Shared = {
  leader: string | null
  /** Goes up whenever the leader writes, which shows that it is still there. */
  sign: number
  orders: Order[]
  player: Player
  repeat: Repeat
  heart: Heart | null
  /** How the Claude Code pane looks; the terminal player has one look. */
  theme: ThemeId
  /** Goes up whenever somebody signs in or out. */
  accountChanges: number
}

export const NOBODY_PLAYING: Shared = {
  leader: null,
  sign: 0,
  orders: [],
  player: IDLE,
  repeat: 'off',
  heart: null,
  theme: 'synthwave',
  accountChanges: 0,
}

type Dependencies = {
  redraw: () => Promise<void>
  onSongChange: () => void
  onAccountChange: () => void
}

const isRunning = ({ status }: Player) => status === 'playing' || status === 'loading'

export const sharePlayer = (host: Host, vlcPlayer: LocalPlayer, { redraw, onSongChange, onAccountChange }: Dependencies) => {
  const { shared, state } = host
  const me = Math.random().toString(36).slice(2)
  let joining: Promise<void> | null = null
  let looking: { cancel: () => void } | null = null
  let isLeader = false
  let looksSinceSign = 0
  let lastSign: number | null = null
  let hasSeenLeaderAlive = false
  let knownAccountChanges: number | null = null
  let ordersDone: Promise<unknown> = Promise.resolve()

  const logToDebug = (error: unknown) => host.log(messageOf(error))

  const run = async (order: Order) => {
    if (order.kind === 'play') await vlcPlayer.playFrom(order.queue, order.index)
    if (order.kind === 'skip') await vlcPlayer.skip(order.step)
    if (order.kind === 'toggle-pause') await vlcPlayer.togglePause()
    if (order.kind === 'seek') vlcPlayer.seekBy(order.seconds)
  }

  const runInTurn = (orders: Order[]) => {
    for (const order of orders) ordersDone = ordersDone.then(() => run(order)).catch(logToDebug)
  }

  const mirrorPlayer = async (player: Player) => {
    const songBefore = currentSong(await state.player.read())
    const song = currentSong(player)
    await drawIfNew(state.player, player)
    host.showNowPlaying(song === undefined || isOver(player) ? undefined : nowPlayingText(song))
    if (song?.id !== songBefore?.id) onSongChange()
  }

  const mirrorRest = async ({ repeat, heart, theme, accountChanges }: Shared) => {
    await drawIfNew(state.repeat, repeat)
    await drawIfNew(state.heart, heart)
    await drawIfNew(state.theme, theme)
    const isNews = knownAccountChanges !== null && knownAccountChanges !== accountChanges
    knownAccountChanges = accountChanges
    if (isNews) onAccountChange()
  }

  const lead = async (now: Shared) => {
    const player = await state.player.read()
    looksSinceSign += 1
    const isSignDue = isRunning(player) && looksSinceSign >= LOOKS_BETWEEN_SIGNS
    if (!isSignDue && now.orders.length === 0 && isSame(player, now.player)) return

    let orders: Order[] = []
    await shared.update(latest => {
      orders = latest.leader === me ? latest.orders : []
      return latest.leader === me ? { ...latest, sign: latest.sign + 1, orders: [], player } : latest
    })
    looksSinceSign = 0
    runInTurn(orders)
  }

  const takeOver = async (seen: Shared) => {
    // Music that nobody was playing when this session arrived waits for the person to press play.
    const isStranded = isRunning(seen.player)
    const player: Player = isStranded ? { ...seen.player, status: 'paused' } : seen.player
    let orders: Order[] = []
    const now = await shared.update(latest => {
      if (latest.leader !== seen.leader || latest.sign !== seen.sign) return latest
      orders = latest.orders
      return { ...latest, leader: me, sign: latest.sign + 1, orders: [], player }
    })
    if (now.leader !== me) return
    isLeader = true
    looksSinceSign = 0
    await mirrorPlayer(player)
    if (isStranded && hasSeenLeaderAlive) runInTurn([{ kind: 'toggle-pause' }])
    // A pause pressed while stranded music still looked like it was playing has already happened.
    const isPauseDone = isStranded && !hasSeenLeaderAlive
    runInTurn(isPauseDone ? orders.filter(({ kind }) => kind !== 'toggle-pause') : orders)
  }

  const follow = async (now: Shared) => {
    const isSigned = lastSign !== now.sign
    if (isSigned && lastSign !== null) hasSeenLeaderAlive = true
    lastSign = now.sign
    const isLeaderNeeded = isRunning(now.player) || now.orders.length > 0
    looksSinceSign = isSigned || !isLeaderNeeded ? 0 : looksSinceSign + 1

    if (now.leader === null || looksSinceSign >= LOOKS_UNTIL_GONE) await takeOver(now)
    else await mirrorPlayer(now.player)
  }

  const look = async () => {
    const now = await shared.read()
    if (isLeader && now.leader !== me) {
      isLeader = false
      await vlcPlayer.quit()
    }
    await mirrorRest(now)
    await (isLeader ? lead(now) : follow(now))
    await redraw()
  }

  const start = async () => {
    await look()
    let isLooking = false
    looking = host.every(LOOK_EVERY_MS, () => {
      if (isLooking) return
      isLooking = true
      void look()
        .catch(logToDebug)
        .finally(() => (isLooking = false))
    })
  }

  const join = () =>
    (joining ??= start().catch(error => {
      joining = null
      throw error
    }))

  const give = async (order: Order) => {
    await join()
    if (isLeader) await run(order)
    else await shared.update(now => ({ ...now, orders: [...now.orders, order] }))
  }

  const sharedCell = <Key extends 'repeat' | 'heart' | 'theme'>(key: Key, local: Cell<Shared[Key]>): Cell<Shared[Key]> => ({
    read: local.read,
    update: async change => {
      await join()
      const now = await shared.update(before => ({ ...before, [key]: change(before[key]) }))
      await local.update(() => now[key])
    },
  })

  return {
    join,

    /** For when the session closes: another one goes on with the song. */
    leave: async () => {
      looking?.cancel()
      if (!isLeader) return
      isLeader = false
      const player = await state.player.read()
      await shared.update(now =>
        now.leader === me ? { ...now, leader: null, sign: now.sign + 1, player } : now,
      )
      await vlcPlayer.quit()
    },

    repeat: sharedCell('repeat', state.repeat),
    heart: sharedCell('heart', state.heart),
    theme: sharedCell('theme', state.theme),

    tellAccountChanged: async () => {
      await join()
      const now = await shared.update(before => ({ ...before, accountChanges: before.accountChanges + 1 }))
      knownAccountChanges = now.accountChanges
    },

    music: {
      playFrom: (queue: Song[], index: number) => give({ kind: 'play', queue, index }),
      skip: (step: 1 | -1) => give({ kind: 'skip', step }),
      togglePause: () => give({ kind: 'toggle-pause' }),
      seekBy: (seconds: number) => give({ kind: 'seek', seconds }),
    },
  }
}
