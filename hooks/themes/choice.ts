import type { ThemeId } from '../../core/types.ts'

export const THEME_IDS: readonly ThemeId[] = ['synthwave', 'record-shop']

export const DEFAULT_THEME: ThemeId = 'synthwave'

export const THEME_STORE_KEY = 'theme-1'

export const THEME_NAME: Record<ThemeId, string> = { synthwave: '合成器浪潮', 'record-shop': '黑膠唱片行' }

export const nextTheme = (id: ThemeId): ThemeId => THEME_IDS[(THEME_IDS.indexOf(id) + 1) % THEME_IDS.length] ?? DEFAULT_THEME

export const themeOf = (stored: unknown): ThemeId =>
  THEME_IDS.find(id => id === stored) ?? DEFAULT_THEME
