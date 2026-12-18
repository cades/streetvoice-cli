import type { ClientModule } from 'claude-code'

import { animate, FRAME_SECONDS } from './animate.tsx'
import type { ArtProps } from './animate.tsx'
import { cellsOf, vinylFrame } from './frames.ts'

const TURNS_PER_SECOND = 0.55
const RADIANS_PER_FRAME = FRAME_SECONDS * TURNS_PER_SECOND * 2 * Math.PI

const Vinyl: ClientModule<ArtProps, { t: number }> = (props, surface) =>
  animate(props, surface, {}, ({ t }, isMoving) => ({ cells: cellsOf(vinylFrame(t * RADIANS_PER_FRAME, isMoving)), next: {} }))

export default Vinyl
