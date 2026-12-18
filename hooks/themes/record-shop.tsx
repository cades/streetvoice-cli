import { fit, fitPair, widthOf } from '../../core/fit.ts'
import { clock } from '../../core/labels.ts'
import type { Player } from '../../core/types.ts'
import { cellsOf, COVER_SIZE, coverPattern, VINYL_SIZE } from '../art/frames.ts'
import type { Control, Frame, NowPlaying, Palette, Theme, Ui } from './contract.ts'
import { card, line, spread } from './line.tsx'
import type { Segment } from './line.tsx'

const BACKGROUND = '#1a1410'
const CREAM = '#f3e9d2'
const ORANGE = '#ff7a45'
const MUSTARD = '#ffd166'
const TAN = '#8a7a66'
const RULE = '#3a2e24'
const CHIP = '#2e231b'
const RED = '#e0565b'

const palette: Palette = {
  background: BACKGROUND,
  text: CREAM,
  dim: TAN,
  accent: MUSTARD,
  rule: RULE,
  error: RED,
  focus: [],
}

const STATUS: Record<Player['status'], string> = {
  idle: '',
  loading: '… 載入中',
  playing: '▶ 正在播放',
  paused: '❚❚ 已暫停',
  ended: '■ 播完了',
  failed: '',
}

const PROGRESS_CELLS = 20
const VINYL_GAP = 1

const blank = (ui: Ui) => line(ui, [{ text: ' ' }])

const progress = ({ song, status, reason, elapsed, length }: NowPlaying, width: number): Segment[] => {
  if (status === 'failed') return [{ text: fit(reason, width), color: RED }]
  if (song === undefined) return [{ text: '░'.repeat(Math.min(PROGRESS_CELLS, width)), color: RULE }]
  const time = ` ${clock(elapsed)} / ${clock(length)}`
  const cells = Math.max(0, Math.min(PROGRESS_CELLS, width - widthOf(time)))
  const played = length > 0 ? Math.min(cells, Math.round((cells * elapsed) / length)) : 0
  return [
    { text: '█'.repeat(played), color: ORANGE },
    { text: '░'.repeat(cells - played), color: RULE },
    { text: time, color: TAN },
  ]
}

const chips = ({ Box, Button, Text }: Ui, controls: readonly Control[]) => (
  <Box gap={1} flexWrap="wrap">
    {controls.map(({ key, hotkey, label, isMain, isDim, onPress }) => (
      <Button key={key} plain hotkey={hotkey} label={label} onPress={onPress}>
        <Text color={isMain ? BACKGROUND : isDim ? TAN : CREAM} backgroundColor={isMain ? MUSTARD : CHIP} bold={isMain}>
          {` ${label} `}
        </Text>
      </Button>
    ))}
  </Box>
)

const TRANSPORT_CHIPS_COLUMNS = 33

const TRANSPORT = new Set<Control['key']>(['previous', 'toggle', 'next'])

/** Status, song, artist, progress and the buttons; with room beside the record, spaced to its height. */
const player = ({ ui, nowPlaying, controls }: Frame, width: number, isBesideRecord: boolean) => {
  const { song, isLiked, status } = nowPlaying
  const gap = isBesideRecord ? [blank(ui)] : []
  const heart: Segment = isLiked ? { text: '  ♥', color: RED } : { text: '  ♡', color: TAN }
  return [
    ...gap,
    line(ui, [{ text: STATUS[status] === '' ? ' ' : STATUS[status], color: MUSTARD }]),
    song === undefined
      ? line(ui, [{ text: '還沒放歌', color: TAN }])
      : line(ui, [{ text: fit(song.title, width), color: CREAM, bold: true }]),
    song === undefined ? blank(ui) : line(ui, [{ text: fit(song.artist, width - 3), color: ORANGE }, heart]),
    ...gap,
    line(ui, progress(nowPlaying, width)),
    ...gap,
    chips(ui, controls.filter(({ key }) => TRANSPORT.has(key))),
    chips(ui, controls.filter(({ key }) => !TRANSPORT.has(key))),
  ]
}

const top = (frame: Frame) => {
  const { Box } = frame.ui
  if (frame.art.vinyl === null) {
    return (
      <Box flexDirection="column" paddingLeft={1}>
        {player(frame, frame.columns - 1, false)}
      </Box>
    )
  }
  const width = frame.columns - VINYL_SIZE.columns - VINYL_GAP
  return (
    <Box>
      {frame.art.vinyl}
      <Box flexDirection="column" marginLeft={VINYL_GAP} width={width}>
        {player(frame, width, true)}
      </Box>
    </Box>
  )
}

const tabs = ({ ui, tabs: choices, columns }: Frame) => {
  const { Box, Button, Text } = ui
  return (
    <Box flexDirection="column">
      <Box paddingLeft={1}>
        {choices.map(({ id, label, hotkey, isCurrent, onPress }, index) => [
          index > 0 && <Text color={RULE}> · </Text>,
          <Button key={`tab-${id}`} plain hotkey={hotkey} label={label} onPress={onPress}>
            {isCurrent ? (
              <Text color={BACKGROUND} backgroundColor={MUSTARD} bold>
                {` ${label} `}
              </Text>
            ) : (
              <Text color={TAN}>{label}</Text>
            )}
          </Button>,
        ])}
      </Box>
      {line(ui, [{ text: '┄'.repeat(columns), color: RULE }])}
    </Box>
  )
}

const heading = ({ ui, listColumns }: Frame, title: string) => {
  const name = fit(title, listColumns - 6)
  return line(ui, [
    { text: '  ' },
    { text: name, color: MUSTARD, bold: true },
    { text: ` ${'─'.repeat(Math.max(0, listColumns - widthOf(name) - 3))}`, color: RULE },
  ])
}

const COVER_MARGIN = 1
const COVER_GAP = 2
const ARROW: Segment[] = [
  { text: '›', color: MUSTARD, bold: true },
  { text: ' ' },
]

const entry: Theme['entry'] = ({ ui, listColumns }, row) => {
  const [sleeveTop = [], sleeveBottom = []] = cellsOf(coverPattern(row.cover))
  const textColumns = listColumns - COVER_MARGIN - COVER_SIZE.columns - COVER_GAP
  const lead: Segment = { text: ' '.repeat(COVER_MARGIN) }
  const gap: Segment = { text: ' '.repeat(COVER_GAP) }
  const title = fit(row.title, textColumns - widthOf(ARROW.map(({ text }) => text).join('')) - 1)
  return card(ui, { key: row.key, label: `${row.title}  ${row.detail} ›`, onPress: row.onPress }, [
    [lead, ...sleeveTop, gap, ...spread([{ text: title, color: CREAM, bold: true }], ARROW, textColumns)],
    [lead, ...sleeveBottom, gap, { text: fit(row.detail, textColumns), color: TAN }],
  ])
}

const song: Theme['song'] = ({ ui, listColumns }, row) => {
  const mark = row.isCurrent ? '▶' : ' '
  const { main, detail } = fitPair(`${mark} ${row.number}. ${row.title}`, row.artist, listColumns - 1)
  const segments = spread(
    [{ text: main, color: row.isCurrent ? ORANGE : CREAM, bold: row.isCurrent }],
    [{ text: detail, color: TAN }, { text: ' ' }],
    listColumns,
  )
  return card(
    ui,
    { key: row.key, label: `${row.isCurrent ? '▶ ' : ''}${row.number}. ${row.title} – ${row.artist}`, onPress: row.onPress },
    [segments],
  )
}

const bottom = ({ ui, help, columns }: Frame) => {
  const { Box } = ui
  return <Box marginTop={1}>{line(ui, [{ text: ` ${fit(help, columns - 1)}`, color: TAN }])}</Box>
}

export const recordShop: Theme = {
  id: 'record-shop',
  palette,
  rowsWithArt: 13,
  columnsWithArt: VINYL_SIZE.columns + VINYL_GAP + TRANSPORT_CHIPS_COLUMNS,
  top,
  tabs,
  heading,
  entry,
  song,
  bottom,
}
