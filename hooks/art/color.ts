const channelsOf = (hex: string) => [1, 3, 5].map(start => parseInt(hex.slice(start, start + 2), 16))

const hexOf = (channels: number[]) =>
  `#${channels.map(value => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0')).join('')}`

const clamp = (at: number) => Math.max(0, Math.min(1, at))

export const mix = (from: string, to: string, at: number): string => {
  const end = channelsOf(to)
  return hexOf(channelsOf(from).map((value, index) => value + ((end[index] ?? value) - value) * clamp(at)))
}

export const ramp = (stops: readonly string[], at: number): string => {
  const spans = stops.length - 1
  if (spans < 1) return stops[0] ?? '#000000'
  const position = clamp(at) * spans
  const index = Math.min(spans - 1, Math.floor(position))
  return mix(stops[index] ?? '#000000', stops[index + 1] ?? '#000000', position - index)
}
