import type { ThemeId } from '../../core/types.ts'
import type { Theme } from './contract.ts'
import { synthwave } from './synthwave.tsx'

export const THEMES: Record<ThemeId, Theme> = { synthwave, 'record-shop': synthwave }
