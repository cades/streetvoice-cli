import blessed from 'blessed'

type Unicode = {
  charWidth: (text: string | number, index?: number) => number
  chars: { all: RegExp }
}

const FIRST_EMOJI = 0x1f300
const LAST_EMOJI = 0x1faff
const EMOJI_PAIRS = '\\ud83c[\\udf00-\\udfff]|\\ud83d[\\udc00-\\udfff]|\\ud83e[\\udc00-\\udeff]'

/**
 * blessed gives an emoji one column, but terminals draw it in two, which shifts the rest of the line.
 * It drops the cell after a wide character, so `chars.all` has to match too: it puts a filler there.
 */
export const countEmojiAsTwoColumns = () => {
  const { unicode } = blessed as unknown as { unicode: Unicode }
  const { charWidth, chars } = unicode
  chars.all = new RegExp(`(${EMOJI_PAIRS}|${chars.all.source.slice(1, -1)})`, 'g')
  unicode.charWidth = (text, index = 0) => {
    const point = typeof text === 'number' ? text : (text.codePointAt(index) ?? 0)
    return point >= FIRST_EMOJI && point <= LAST_EMOJI ? 2 : charWidth(text, index)
  }
}
