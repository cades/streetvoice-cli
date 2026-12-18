import type { ThemeId } from '../../core/types.ts'
import type { Theme } from './contract.ts'
import { recordShop } from './record-shop.tsx'
import { synthwave } from './synthwave.tsx'

export const THEMES: Record<ThemeId, Theme> = { synthwave, 'record-shop': recordShop }
