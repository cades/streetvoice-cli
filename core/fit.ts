const WIDE =
  /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6\u{1f300}-\u{1faff}\u{20000}-\u{3fffd}]/u

const cellsOf = (character: string) => (WIDE.test(character) ? 2 : 1)

export const widthOf = (text: string) => [...text].reduce((sum, character) => sum + cellsOf(character), 0)

export const fit = (text: string, cells: number) => {
  if (widthOf(text) <= cells) return text

  let kept = ''
  let used = 1
  for (const character of text) {
    used += cellsOf(character)
    if (used > cells) break
    kept += character
  }
  return `${kept}…`
}

export const fitPair = (main: string, detail: string, cells: number) => {
  const fittedMain = fit(main, cells)
  const left = cells - widthOf(fittedMain) - 1
  return { main: fittedMain, detail: left >= 4 ? fit(detail, left) : '' }
}
