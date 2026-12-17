import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { text } from 'node:stream/consumers'
import { fileURLToPath } from 'node:url'

import type { Host } from '../core/host.ts'

const SIGN_IN_PROGRAM = fileURLToPath(new URL('../login/cli.mjs', import.meta.url))
const FETCH_TIMEOUT_MS = 30_000

const children = new Set<ChildProcess>()

const start = async ([command = '', ...args]: string[]) => {
  const child = spawn(command, args)
  children.add(child)
  child.once('close', () => children.delete(child))
  child.stdin.on('error', () => {})
  child.stdout.setEncoding('utf8')
  child.stderr.setEncoding('utf8')
  await once(child, 'spawn').catch(error => {
    children.delete(child)
    throw error
  })
  return child
}

const runToEnd = async (argv: string[]) => {
  const child = await start(argv)
  child.stdin.end()
  const [stdout, stderr, [exitCode]] = await Promise.all([
    text(child.stdout),
    text(child.stderr),
    once(child, 'close') as Promise<[number | null]>,
  ])
  return { exitCode, stdout, stderr }
}

export const closePrograms = () => {
  for (const child of children) child.kill()
}

export type Abilities = Omit<Host, 'state' | 'shared' | 'toast' | 'log' | 'showNowPlaying' | 'onPageLoaded'>

export const nodeAbilities: Abilities = {
  fetch: async (url, request) => {
    const response = await fetch(url, {
      ...request,
      redirect: 'manual',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    }).catch(error => {
      throw new Error('連不上街聲，檢查一下網路', { cause: error })
    })
    return { status: response.status, ok: response.ok, text: await response.text() }
  },

  run: async argv => {
    const { exitCode, stdout } = await runToEnd(argv).catch(() => ({ exitCode: null, stdout: '' }))
    return { exitCode: exitCode ?? 1, stdout }
  },

  open: async argv => {
    const child = await start(argv)
    child.stderr.resume()
    return {
      output: child.stdout,
      send: async input => {
        child.stdin.write(input)
      },
    }
  },

  openSignInWindow: () => runToEnd([process.execPath, SIGN_IN_PROGRAM]),

  every: (milliseconds, task) => {
    const timer = setInterval(task, milliseconds)
    return { cancel: () => clearInterval(timer) }
  },
}
