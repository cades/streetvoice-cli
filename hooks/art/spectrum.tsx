import type { ClientModule } from 'claude-code'

import { animate, FRAME_SECONDS } from './animate.tsx'
import type { ArtProps } from './animate.tsx'
import { cellsOf, spectrumFrame } from './frames.ts'

// Each song starts the bars somewhere else in their rhythm.
const SECONDS_PER_SEED = 0.618

const Spectrum: ClientModule<ArtProps, { t: number; peaks: number[] }> = (props, surface) =>
  animate(props, surface, { peaks: [] as number[] }, ({ t, peaks }, isMoving) => {
    const { pixels, peaks: next } = spectrumFrame(t * FRAME_SECONDS + props.seed * SECONDS_PER_SEED, isMoving, peaks)
    return { cells: cellsOf(pixels), next: { peaks: next } }
  })

export default Spectrum
