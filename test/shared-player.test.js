import assert from 'node:assert/strict'
import { test } from 'node:test'

import { createCell } from '../cli/state.ts'
import { FIRST_SCREEN } from '../core/app.ts'
import { IDLE } from '../core/player.ts'
import { NOBODY_PLAYING } from '../core/shared-player.ts'
import { playCommand, simulate, song } from './simulate.js'

const SONGS = [song(1), song(2), song(3)]
const LONG_ENOUGH_TO_BE_GONE = 20

const openSessions = async count => {
  const keychain = { cookie: null }
  const shared = createCell(NOBODY_PLAYING, () => {})
  const signIn = async () => {
    keychain.cookie = 'sessionid=abc'
    return { exitCode: 0, stderr: '' }
  }
  const open = async () => {
    const session = simulate({ shared, keychain, signIn })
    await session.app.join()
    return session
  }
  const sessions = []
  for (let index = 0; index < count; index++) sessions.push(await open())
  const letTimePass = async (times = 3, awake = sessions) => {
    for (let time = 0; time < times; time++) for (const { letTimersFire } of awake) await letTimersFire()
  }
  return { sessions, shared, open, letTimePass }
}

const playerOf = ({ state }) => {
  const { queue, index, status, elapsed } = state.player.now()
  return { title: queue[index]?.title, status, elapsed }
}

test('a song played in one session shows in the other, and in one opened later', async () => {
  const { sessions: [a, b], open, letTimePass } = await openSessions(2)
  await a.app.music.playFrom(SONGS, 1)
  await a.vlcPlays(2, 30)
  await letTimePass()
  const later = await open()
  for (const session of [a, b, later]) {
    assert.deepEqual(playerOf(session), { title: '歌2', status: 'playing', elapsed: 30 })
    assert.match(session.nowPlaying(), /歌2/)
  }
})

test('whichever session is used, one VLC does the playing', async () => {
  const { sessions: [a, b], letTimePass } = await openSessions(2)
  await a.app.music.playFrom(SONGS, 0)
  await a.vlcPlays(1, 10)
  await letTimePass()

  await b.app.music.togglePause()
  await letTimePass()
  assert.equal(a.toVlc.at(-1), 'pause\n')
  assert.equal(playerOf(a).status, 'paused')
  assert.equal(playerOf(b).status, 'paused')

  await b.app.music.skip(1)
  await letTimePass()
  assert.equal(a.toVlc.at(-1), playCommand(2))
  await b.app.music.playFrom([song(9)], 0)
  await letTimePass()
  assert.equal(a.toVlc.at(-1), playCommand(9))
  assert.equal(playerOf(b).title, '歌9')
  assert.deepEqual(b.toVlc, [])
})

test('quick presses in another session all count', async () => {
  const { sessions: [a, b], letTimePass } = await openSessions(2)
  await a.app.music.playFrom(SONGS, 0)
  await a.vlcPlays(1, 10)
  await letTimePass()
  await Promise.all([b.app.music.skip(1), b.app.music.skip(1)])
  await letTimePass()
  assert.equal(playerOf(b).title, '歌3')
})

test('closing the session that plays hands the song to another, at the same second', async () => {
  const { sessions: [a, b], letTimePass } = await openSessions(2)
  await a.app.music.playFrom(SONGS, 0)
  await a.vlcPlays(1, 70)
  await letTimePass()
  await a.app.leave()
  assert.equal(a.toVlc.at(-1), 'quit\n')
  await letTimePass(3, [b])
  assert.deepEqual(b.toVlc, [playCommand(1, 70)])
  await letTimePass()
  assert.equal(a.toVlc.at(-1), 'quit\n')
})

test('Claude Code ends VLC before it says that the session closes, and the song still goes on', async () => {
  const { sessions: [a, b], letTimePass } = await openSessions(2)
  await a.app.music.playFrom(SONGS, 0)
  await a.vlcPlays(1, 70)
  await letTimePass()
  await a.startsClosing()
  await letTimePass()
  await a.app.leave()
  assert.deepEqual(b.toVlc, [playCommand(1, 70)])
  assert.deepEqual(a.toVlc, [playCommand(1)])
})

test('when the person quits VLC the music stops everywhere', async () => {
  const { sessions: [a, b], letTimePass } = await openSessions(2)
  await a.app.music.playFrom(SONGS, 0)
  await a.vlcPlays(1, 70)
  await letTimePass()
  await a.vlcExits()
  await letTimePass(LONG_ENOUGH_TO_BE_GONE)
  assert.deepEqual(b.toVlc, [])
  assert.equal(b.state.player.now().reason, 'VLC 被關掉了')
})

test('a paused song stays paused when its session closes, and goes on from there', async () => {
  const { sessions: [a, b], letTimePass } = await openSessions(2)
  await a.app.music.playFrom(SONGS, 0)
  await a.vlcPlays(1, 70)
  await a.app.music.togglePause()
  await letTimePass()
  await a.app.leave()
  await letTimePass(LONG_ENOUGH_TO_BE_GONE, [b])
  assert.deepEqual(b.toVlc, [])
  await b.app.music.togglePause()
  assert.deepEqual(b.toVlc, [playCommand(1, 70)])
})

test('when the session that plays dies, exactly one other session takes over', async () => {
  const { sessions: [a, b, c], letTimePass } = await openSessions(3)
  await a.app.music.playFrom(SONGS, 0)
  await a.vlcPlays(1, 70)
  await letTimePass()
  await letTimePass(LONG_ENOUGH_TO_BE_GONE, [b, c])
  assert.deepEqual([...b.toVlc, ...c.toVlc], [playCommand(1, 70)])

  await letTimePass(1, [a])
  assert.equal(a.toVlc.at(-1), 'quit\n')
})

test('a session that plays slowly but surely keeps the song', async () => {
  const { sessions: [a, b], letTimePass } = await openSessions(2)
  await a.app.music.playFrom(SONGS, 0)
  await a.vlcPlays(1, 70)
  for (let round = 0; round < 10; round++) {
    await letTimePass(5, [b])
    await letTimePass(5, [a])
  }
  assert.deepEqual(b.toVlc, [])
})

test('music left over from a day without any session does not start by itself', async () => {
  const { sessions: [a], open, letTimePass } = await openSessions(1)
  await a.app.music.playFrom(SONGS, 0)
  await a.vlcPlays(1, 70)
  await letTimePass()
  const nextDay = await open()
  await letTimePass(LONG_ENOUGH_TO_BE_GONE, [nextDay])
  assert.deepEqual(nextDay.toVlc, [])
  assert.deepEqual(playerOf(nextDay), { title: '歌1', status: 'paused', elapsed: 70 })
})

test('a press that a dead session never answered is carried out by the one that takes over', async () => {
  const { sessions: [, b], letTimePass } = await openSessions(2)
  await b.app.music.playFrom(SONGS, 1)
  assert.deepEqual(b.toVlc, [])
  await letTimePass(LONG_ENOUGH_TO_BE_GONE, [b])
  assert.deepEqual(b.toVlc, [playCommand(2)])
})

test('pausing music that only looks like it is playing does not start it', async () => {
  const { sessions: [a], open, letTimePass } = await openSessions(1)
  await a.app.music.playFrom(SONGS, 0)
  await a.vlcPlays(1, 70)
  await letTimePass()
  const later = await open()
  assert.equal(playerOf(later).status, 'playing')
  await later.app.music.togglePause()
  await letTimePass(LONG_ENOUGH_TO_BE_GONE, [later])
  assert.deepEqual(later.toVlc, [])
  assert.equal(playerOf(later).status, 'paused')
})

test('a press made just as another session takes over is not lost', async () => {
  const { sessions: [a, b, c], shared, letTimePass } = await openSessions(3)
  await a.app.music.playFrom(SONGS, 0)
  await a.vlcPlays(1, 70)
  await letTimePass()
  await a.app.leave()
  const { update } = shared
  shared.update = async change => {
    shared.update = update
    await c.app.music.playFrom([song(9)], 0)
    return update(change)
  }
  await letTimePass(3, [b])
  assert.equal(b.toVlc.at(-1), playCommand(9))
})

test('repeat and signing in reach every session', async () => {
  const { sessions: [a, b], letTimePass } = await openSessions(2)
  await b.app.changeRepeat()
  await a.app.openTab('mine')
  assert.equal(a.state.screen.now().page.kind, 'signed-out')
  await b.app.signIn()
  await letTimePass()
  assert.equal(a.state.repeat.now(), 'all')
  assert.match(a.state.screen.now().page.text, /登入過期/)
  await a.app.signOut()
  await letTimePass()
  assert.match(b.state.screen.now().page.text, /登入後/)
})

test('when Claude Code clears what is drawn, the song and the page come back', async () => {
  const { sessions: [a, b], letTimePass } = await openSessions(2)
  await a.app.openTab('lyrics')
  await a.app.music.playFrom(SONGS, 1)
  await a.vlcPlays(2, 30)
  await letTimePass()
  const { screen } = a.state
  const pageBefore = screen.now().page
  await a.state.player.update(() => IDLE)
  await screen.update(() => FIRST_SCREEN)
  await letTimePass()
  for (const session of [a, b]) assert.deepEqual(playerOf(session), { title: '歌2', status: 'playing', elapsed: 30 })
  assert.deepEqual(screen.now().page, pageBefore)
})
