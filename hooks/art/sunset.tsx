import type { ClientModule } from 'claude-code'

import { animate, FRAME_SECONDS } from './animate.tsx'
import type { ArtProps } from './animate.tsx'
import { sunsetCells } from './frames.ts'

const Sunset: ClientModule<ArtProps, { t: number }> = (props, surface) =>
  animate(props, surface, {}, ({ t }) => ({ cells: sunsetCells(t * FRAME_SECONDS), next: {} }))

export default Sunset
