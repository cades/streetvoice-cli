import { fit, fitPair, widthOf } from '../../core/fit.ts'
import { clock, STATUS_LABEL } from '../../core/labels.ts'
import { ramp } from '../art/color.ts'
import { SUNSET_SIZE } from '../art/frames.ts'
import type { Frame, Palette, Theme } from './contract.ts'
import { card, glow, line, spread } from './line.tsx'
import type { Segment } from './line.tsx'

const BACKGROUND = '#13072a'
const PINK = '#ff2a6d'
const CYAN = '#05d9e8'
const PALE_CYAN = '#d1f7ff'
const PURPLE = '#7b2cbf'
const GREY_PURPLE = '#7a6a9a'
const RULE = '#2a1747'
const WHITE = '#ffffff'

const palette: Palette = {
  background: BACKGROUND,
  text: PALE_CYAN,
  dim: GREY_PURPLE,
  accent: CYAN,
  rule: RULE,
  error: PINK,
  focus: [PINK, PURPLE, BACKGROUND, BACKGROUND],
}

// Claude Code draws a plain Button with a hotkey as `1: 我的`.
const hotkeyWidth = (label: string) => widthOf(`1: ${label}`)
const TAB_GAP = 3

const tabs = ({ ui, tabs: choices }: Frame) => {
  const { Box, Button, Text } = ui
  const underline: Segment[] = [{ text: ' ' }]
  choices.forEach(({ label, isCurrent }, index) => {
    if (index > 0) underline.push({ text: '─'.repeat(TAB_GAP), color: RULE })
    underline.push({ text: (isCurrent ? '━' : '─').repeat(hotkeyWidth(label)), color: isCurrent ? PINK : RULE })
  })
  return (
    <Box flexDirection="column">
      <Box gap={TAB_GAP} paddingLeft={1}>
        {choices.map(({ id, label, hotkey, isCurrent, onPress }) => (
          <Button key={`tab-${id}`} plain hotkey={hotkey} label={label} onPress={onPress}>
            <Text color={isCurrent ? CYAN : GREY_PURPLE} bold={isCurrent}>
              {label}
            </Text>
          </Button>
        ))}
      </Box>
      {line(ui, underline)}
    </Box>
  )
}

const heading = ({ ui, listColumns }: Frame, title: string) =>
  line(ui, [{ text: '  ▍', color: PINK }, { text: fit(title, listColumns - 3), color: CYAN, bold: true }])

const ARROW = ' ›'

const entry: Theme['entry'] = ({ ui, listColumns }, row) => {
  const lead = row.cover === 'likes' ? ' ♥ ' : '   '
  const { main, detail } = fitPair(row.title, row.detail, listColumns - widthOf(lead) - widthOf(ARROW) - 1)
  const left: Segment[] = [
    { text: lead, color: PINK },
    { text: main, color: PALE_CYAN },
  ]
  const right: Segment[] = [
    { text: detail, color: GREY_PURPLE },
    { text: ARROW, color: PINK, bold: true },
  ]
  const segments = spread(left, right, listColumns)
  return card(ui, { key: row.key, label: `${row.title}  ${row.detail} ›`, onPress: row.onPress }, [
    row.isFocused ? glow(segments.map(lit), palette.focus, listColumns) : segments,
  ])
}

const lit = (segment: Segment): Segment => ({ ...segment, color: WHITE, bold: true })

const song: Theme['song'] = ({ ui, listColumns }, row) => {
  const mark = row.isCurrent ? '▶' : ' '
  const { main, detail } = fitPair(`${mark} ${row.number}. ${row.title}`, row.artist, listColumns)
  const segments = spread(
    [{ text: main, color: row.isCurrent ? CYAN : PALE_CYAN, bold: row.isCurrent }],
    [{ text: detail, color: GREY_PURPLE }],
    listColumns,
  )
  return card(ui, { key: row.key, label: `${row.isCurrent ? '▶ ' : ''}${row.number}. ${row.title} – ${row.artist}`, onPress: row.onPress }, [
    row.isFocused ? glow(segments.map(lit), palette.focus, listColumns) : segments,
  ])
}

const progress = ({ nowPlaying, columns }: Frame): Segment[] => {
  const { song, status, reason, elapsed, length } = nowPlaying
  if (status === 'failed') return [{ text: ' ' }, { text: fit(reason, columns - 1), color: palette.error }]
  if (song === undefined) return [{ text: ' ' }, { text: '─'.repeat(columns - 2), color: RULE }]

  const label = STATUS_LABEL[status]
  const time = ` ${clock(elapsed)} / ${clock(length)}${label === '' ? '' : ` ${label}`}`
  const cells = Math.max(0, columns - 2 - widthOf(time))
  const played = length > 0 ? Math.min(cells, Math.round((cells * elapsed) / length)) : 0
  const bar: Segment[] = Array.from({ length: played }, (_, index) =>
    index === played - 1
      ? { text: '█', color: WHITE }
      : { text: '━', color: ramp([CYAN, PURPLE, PINK], index / Math.max(1, played - 1)) },
  )
  return [{ text: ' ' }, ...bar, { text: '─'.repeat(cells - played), color: RULE }, { text: time, color: PALE_CYAN }]
}

const nowPlayingLine = ({ nowPlaying, columns }: Frame): Segment[] => {
  const { song, isLiked, status } = nowPlaying
  if (song === undefined) return [{ text: ' ' }, { text: '還沒放歌', color: GREY_PURPLE }]
  const mark = status === 'paused' ? ' ❚❚ ' : ' ▶ '
  const heart = isLiked ? '♥ ' : ''
  const { main, detail } = fitPair(song.title, song.artist, columns - widthOf(mark) - widthOf(heart) - 2)
  return spread(
    [
      { text: mark, color: PINK, bold: true },
      { text: main, color: WHITE, bold: true },
      ...(detail === '' ? [] : [{ text: ` ${detail}`, color: CYAN }]),
    ],
    [{ text: heart, color: PINK }],
    columns,
  )
}

const bottom = (frame: Frame) => {
  const { ui, art, controls, help, columns } = frame
  const { Box, Button, Text } = ui
  return (
    <Box flexDirection="column" marginTop={1}>
      {art.spectrum}
      {line(ui, nowPlayingLine(frame))}
      {line(ui, progress(frame))}
      <Box gap={3} paddingLeft={1} flexWrap="wrap">
        {controls.map(({ key, hotkey, label, isMain, isDim, onPress }) => (
          <Button key={key} plain hotkey={hotkey} label={label} onPress={onPress}>
            <Text color={isMain ? WHITE : isDim ? GREY_PURPLE : PALE_CYAN} bold={isMain}>
              {label}
            </Text>
          </Button>
        ))}
      </Box>
      {line(ui, [{ text: ` ${fit(help, columns - 1)}`, color: GREY_PURPLE }])}
    </Box>
  )
}

export const synthwave: Theme = {
  id: 'synthwave',
  palette,
  rowsWithArt: 16,
  columnsWithArt: SUNSET_SIZE.columns,
  top: ({ art }) => art.sunset,
  tabs,
  heading,
  entry,
  song,
  bottom,
}
