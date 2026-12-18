import type { RenderElement } from 'claude-code'

import { widthOf } from '../../core/fit.ts'
import { ramp } from '../art/color.ts'
import type { Ui } from './contract.ts'

export type Segment = { text: string; color?: string; backgroundColor?: string; bold?: boolean }

export const widthOfAll = (segments: readonly Segment[]) => segments.reduce((sum, { text }) => sum + widthOf(text), 0)

/** The left segments, then spaces, then the right ones: `width` columns in all, at least one space between. */
export const spread = (left: readonly Segment[], right: readonly Segment[], width: number): Segment[] => [
  ...left,
  { text: ' '.repeat(Math.max(1, width - widthOfAll(left) - widthOfAll(right))) },
  ...right,
]

/** Every character on its own background, running through `stops` across `width` columns. */
export const glow = (segments: readonly Segment[], stops: readonly string[], width: number): Segment[] => {
  let column = 0
  return segments.flatMap(segment =>
    [...segment.text].map(character => {
      const piece = { ...segment, text: character, backgroundColor: ramp(stops, column / Math.max(1, width - 1)) }
      column += widthOf(character)
      return piece
    }),
  )
}

const styleOf = ({ color, backgroundColor, bold }: Segment) => ({
  ...(color === undefined ? {} : { color }),
  ...(backgroundColor === undefined ? {} : { backgroundColor }),
  ...(bold === true ? { bold } : {}),
})

export const line = ({ Text }: Ui, segments: readonly Segment[]): RenderElement => (
  <Text wrap="truncate-end">
    {segments.map(segment => (
      <Text {...styleOf(segment)}>{segment.text}</Text>
    ))}
  </Text>
)

type Card = { key: string; label: string; onPress: () => void }

/**
 * A Button that Claude Code draws as a card, with a focus bar in the column at its left.
 * VS Code and the phone draw the label alone.
 */
export const card = (ui: Ui, { key, label, onPress }: Card, rows: readonly (readonly Segment[])[]): RenderElement => {
  const { Box, Button } = ui
  return (
    <Button key={key} label={label} onPress={onPress}>
      <Box flexDirection="column">{rows.map(segments => line(ui, segments))}</Box>
    </Button>
  )
}
