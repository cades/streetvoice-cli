import { FIRST_SCREEN } from '../core/app.ts'
import type { SharedCell } from '../core/host.ts'
import { IDLE } from '../core/player.ts'
import type { Heart, Player, Repeat, Screen, ThemeId } from '../core/types.ts'

type LocalCell<T> = SharedCell<T> & { now: () => T }

export const createCell = <T>(initial: T, onChange: () => void): LocalCell<T> => {
  let value = initial
  return {
    now: () => value,
    read: async () => value,
    update: async change => {
      value = change(value)
      onChange()
      return value
    },
  }
}

export const createState = (onChange: () => void) => ({
  screen: createCell<Screen>(FIRST_SCREEN, onChange),
  player: createCell<Player>(IDLE, onChange),
  repeat: createCell<Repeat>('off', onChange),
  heart: createCell<Heart | null>(null, onChange),
  theme: createCell<ThemeId>('synthwave', onChange),
})

export type State = ReturnType<typeof createState>
