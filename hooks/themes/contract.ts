import type { Elements, RenderElement } from 'claude-code'

import type { Player, Song, Tab, ThemeId } from '../../core/types.ts'

export type Ui = Pick<Elements['terminal'], 'Box' | 'Text' | 'Button'>

export type Palette = {
  background: string
  text: string
  dim: string
  accent: string
  rule: string
  error: string
  /** The focused row's background, left to right; empty when the theme draws no glow. */
  focus: readonly string[]
}

export type Control = {
  key: 'previous' | 'toggle' | 'next' | 'heart' | 'repeat'
  hotkey: 'j' | 'k' | 'l' | 'h' | 'r'
  label: string
  isMain: boolean
  isDim: boolean
  onPress: () => void
}

export type NowPlaying = {
  song: Song | undefined
  isLiked: boolean
  status: Player['status']
  reason: string
  elapsed: number
  length: number
}

export type TabChoice = { id: Tab; label: string; hotkey: string; isCurrent: boolean; onPress: () => void }

export type EntryRow = {
  key: string
  title: string
  detail: string
  cover: 'likes' | number
  isFocused: boolean
  onPress: () => void
}

export type SongRow = {
  key: string
  number: number
  title: string
  artist: string
  isCurrent: boolean
  isFocused: boolean
  onPress: () => void
}

export type Art = { sunset: RenderElement | null; spectrum: RenderElement | null; vinyl: RenderElement | null }

export type Frame = {
  ui: Ui
  /** The pane's width, for the blocks above and below the list. */
  columns: number
  /** What a row in the list has once the scrollbar and the card's focus bar take theirs. */
  listColumns: number
  art: Art
  nowPlaying: NowPlaying
  controls: Control[]
  tabs: TabChoice[]
  /** The key help, ending with `t 主題：<name>`. */
  help: string
}

export type Theme = {
  id: ThemeId
  palette: Palette
  /** Rows the theme's own blocks take when the art shows. */
  rowsWithArt: number
  /** Columns the art needs; a narrower pane draws the theme without it. */
  columnsWithArt: number
  top: (frame: Frame) => RenderElement | null
  tabs: (frame: Frame) => RenderElement
  heading: (frame: Frame, title: string) => RenderElement
  /** A card Button keyed `row.key`: its children hold a Box. */
  entry: (frame: Frame, row: EntryRow) => RenderElement
  /** A card Button keyed `row.key`: its children hold a Box. */
  song: (frame: Frame, row: SongRow) => RenderElement
  bottom: (frame: Frame) => RenderElement
}
