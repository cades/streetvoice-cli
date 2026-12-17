import type { Cell } from './host.ts'

export type RememberedCell<T> = Cell<T> & { redraw: () => Promise<void> }

export const isSame = (one: unknown, other: unknown) => JSON.stringify(one) === JSON.stringify(other)

export const drawIfNew = async <T>(drawn: Cell<T>, value: T) => {
  if (!isSame(await drawn.read(), value)) await drawn.update(() => value)
}

/** Claude Code drops what a mod draws from at /clear, while the mod and its music go on. This keeps the value. */
export const remember = <T>(drawn: Cell<T>): RememberedCell<T> => {
  let memory: { value: T } | null = null

  const recall = async () => {
    if (memory !== null) return memory
    const value = await drawn.read()
    return (memory ??= { value })
  }

  return {
    read: async () => (await recall()).value,
    update: async change => {
      const held = await recall()
      held.value = change(held.value)
      await drawn.update(() => held.value)
    },
    redraw: async () => drawIfNew(drawn, (await recall()).value),
  }
}
