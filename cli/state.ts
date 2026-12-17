import { FIRST_SCREEN } from '../core/app.ts'
import type { Cell } from '../core/host.ts'
import { IDLE } from '../core/player.ts'
import type { Heart, Player, Repeat, Screen } from '../core/types.ts'

type LocalCell<T> = Cell<T> & { now: () => T }

const createCell = <T>(initial: T, onChange: () => void): LocalCell<T> => {
  let value = initial
  return {
    now: () => value,
    read: async () => value,
    update: async change => {
      value = change(value)
      onChange()
    },
  }
}

export const createState = (onChange: () => void) => ({
  screen: createCell<Screen>(FIRST_SCREEN, onChange),
  player: createCell<Player>(IDLE, onChange),
  repeat: createCell<Repeat>('off', onChange),
  heart: createCell<Heart | null>(null, onChange),
})

export type State = ReturnType<typeof createState>
