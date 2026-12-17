import assert from 'node:assert/strict'
import { test } from 'node:test'

import { nodeAbilities } from '../cli/node-host.ts'
import { createStreetVoice, StreetVoiceError } from '../core/streetvoice.ts'

const streetVoice = createStreetVoice((path, { method = 'GET', body }) =>
  nodeAbilities.fetch(`https://streetvoice.com${path}`, {
    method,
    headers: {},
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }),
)

const isNamedSong = ({ id, title }) => Number.isInteger(id) && title.length > 0

test('the live chart lists songs, and the first one can be streamed', async () => {
  const songs = await streetVoice.chart('all')
  assert.ok(songs.length >= 50)
  assert.ok(songs.every(isNamedSong))
  const stream = await fetch(await streetVoice.streamUrl(songs[0].id))
  assert.ok((await stream.text()).startsWith('#EXTM3U'))
})

test('live search and featured playlists find songs', async () => {
  const [found, groups] = await Promise.all([streetVoice.search('茄子蛋'), streetVoice.featuredPlaylists()])
  assert.ok(found.length > 0 && found.every(isNamedSong))
  const playlist = groups.flatMap(({ playlists }) => playlists).find(({ songCount }) => songCount > 0)
  assert.ok((await streetVoice.playlistSongs(playlist.id)).length > 0)
})

test('a song that does not exist has no stream', async () => {
  await assert.rejects(streetVoice.streamUrl(0), error => error instanceof StreetVoiceError && error.status === 404)
})
