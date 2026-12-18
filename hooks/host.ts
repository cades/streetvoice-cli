import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import { FIRST_SCREEN } from '../core/app.ts'
import type { Host } from '../core/host.ts'
import { IDLE } from '../core/player.ts'
import { NOBODY_PLAYING } from '../core/shared-player.ts'
import type { Shared } from '../core/shared-player.ts'
import type { Heart, Repeat, ThemeId } from '../core/types.ts'
import { DEFAULT_THEME } from './themes/choice.ts'

const SHARED_KEY = 'shared-1'

// The engine follows an atom only within the file that makes it, so register.tsx makes these as well.
const screen = atom({ plugin: 'streetvoice', key: 'screen' } as const, FIRST_SCREEN, { shape: 'screen-1' })
const player = atom({ plugin: 'streetvoice', key: 'player' } as const, IDLE, { shape: 'player-1' })
const repeat = atom({ plugin: 'streetvoice', key: 'repeat' } as const, 'off' as Repeat, { shape: 'repeat-1' })
const heart = atom({ plugin: 'streetvoice', key: 'heart' } as const, null as Heart | null, { shape: 'heart-1' })
const theme = atom({ plugin: 'streetvoice', key: 'theme' } as const, DEFAULT_THEME as ThemeId, { shape: 'theme-1' })

// State saved by an earlier version lacks the fields added since.
const withDefaults = (stored: unknown): Shared => ({ ...NOBODY_PLAYING, ...(stored as Partial<Shared> | undefined) })

export function createHost($: EngineInterface, onPageLoaded: Host['onPageLoaded']): Host {
  return {
    state: {
      screen: { read: () => read($, screen), update: change => update($, screen, change) },
      player: { read: () => read($, player), update: change => update($, player, change) },
      repeat: { read: () => read($, repeat), update: change => update($, repeat, change) },
      heart: { read: () => read($, heart), update: change => update($, heart, change) },
      theme: { read: () => read($, theme), update: change => update($, theme, change) },
    },

    shared: {
      read: async () => withDefaults(await $.store.get(SHARED_KEY)),
      update: async change => {
        while (true) {
          const { value, version } = await $.store.get(SHARED_KEY, { isVersioned: true })
          const before = withDefaults(value)
          const after = change(before)
          if (after === before) return before
          const { isSet } = await $.store.set(SHARED_KEY, after, { ifVersion: version })
          if (isSet) return after
        }
      },
    },

    fetch: (url, request) => $.http.fetch(url, { ...request, redirect: 'manual' }),

    run: argv => $.process.run(argv),

    open: async argv => {
      const { token } = await $.process.open({ argv })
      const output = async function* () {
        while (true) {
          const piece = await $.process.read({ token })
          if ('exit' in piece) return
          if (piece.stream === 'stdout' && 'text' in piece) yield piece.text
        }
      }
      return { output: output(), send: text => $.process.send({ token, text }) }
    },

    openSignInWindow: async () => {
      const window = $.process.spawn({ argv: ['node', `${$.plugin.root}/login/cli.mjs`] })
      let stderr = ''
      for await (const { stream, text } of window) if (stream === 'stderr') stderr += text
      return { exitCode: (await window.result).code, stderr }
    },

    every: (milliseconds, task) => $.clock.every(milliseconds, task),
    toast: text => $.ui.toast(text),
    log: text => $.ui.log(text, { to: 'debug' }),
    showNowPlaying: text => $.ui.status(text),
    onPageLoaded,
  }
}
