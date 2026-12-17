import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { test } from 'node:test'

import { closePrograms, nodeAbilities } from '../cli/node-host.ts'

test('a request carries the session headers and does not follow redirects', async t => {
  const seen = []
  const server = createServer((request, response) => {
    seen.push(request)
    response.writeHead(302, { Location: '/accounts/login/' }).end()
  }).listen(0)
  t.after(() => server.close())
  await once(server, 'listening')

  const response = await nodeAbilities.fetch(`http://127.0.0.1:${server.address().port}/api`, {
    method: 'POST',
    headers: { Cookie: 'sessionid=a; csrf-token=t', 'X-CSRFToken': 't', Referer: 'https://streetvoice.com/' },
    body: '{}',
  })

  assert.deepEqual([response.status, response.ok, seen.length], [302, false, 1])
  const { cookie, referer, 'x-csrftoken': csrf } = seen[0].headers
  assert.deepEqual({ cookie, referer, csrf }, { cookie: 'sessionid=a; csrf-token=t', referer: 'https://streetvoice.com/', csrf: 't' })
})

test('a missing program is an error to open and a failure to run', async () => {
  await assert.rejects(nodeAbilities.open(['no-such-program-here']), { code: 'ENOENT' })
  assert.notEqual((await nodeAbilities.run(['no-such-program-here'])).exitCode, 0)
})

test('an open program talks both ways until it is closed', async () => {
  const { output, send } = await nodeAbilities.open(['cat'])
  await send('歌\n')
  const heard = []
  for await (const text of output) {
    heard.push(text)
    closePrograms()
  }
  assert.deepEqual(heard, ['歌\n'])
})
