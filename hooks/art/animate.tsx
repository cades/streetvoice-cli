import type { ClientSurface, RenderElement } from 'claude-code'

import type { Run } from './frames.ts'

export type ArtProps = { isPlaying: boolean; seed: number }

export const FRAME_MS = 66
export const FRAME_SECONDS = FRAME_MS / 1000

type Clocked<S> = S & { t: number }

type Draw<S> = (state: Clocked<S>, isMoving: boolean) => { cells: Run[][]; next: S }

// Per instance: the draw that saw the newest props, and how to stop its timer.
const draws = new WeakMap<object, Draw<never>>()
const timers = new WeakMap<object, () => void>()

/**
 * Draws one frame, and keeps a timer stepping the frames only while a song plays in a window
 * that has the focus and the viewer has not asked for less motion. Otherwise the frame holds.
 */
export function animate<S extends object>(
  props: ArtProps,
  surface: ClientSurface<Clocked<S>>,
  first: S,
  draw: Draw<S>,
): RenderElement {
  const isMoving = props.isPlaying && surface.isWindowFocused && !surface.isMotionReduced
  const stateOf = () => surface.state ?? { ...first, t: 0 }
  draws.set(surface, draw as Draw<never>)

  const stop = timers.get(surface)
  if (isMoving && stop === undefined) {
    const tick = () => {
      const now = stateOf()
      const latest = (draws.get(surface) ?? draw) as Draw<S>
      surface.setState({ ...latest(now, true).next, t: now.t + 1 })
    }
    timers.set(surface, surface.every(FRAME_MS, tick))
  } else if (!isMoving && stop !== undefined) {
    stop()
    timers.delete(surface)
  }

  const { Box, Text } = surface.elements
  return (
    <Box flexDirection="column">
      {draw(stateOf(), isMoving).cells.map(runs => (
        <Text>
          {runs.map(({ text, color, backgroundColor }) => (
            <Text color={color} backgroundColor={backgroundColor}>
              {text}
            </Text>
          ))}
        </Text>
      ))}
    </Box>
  )
}
