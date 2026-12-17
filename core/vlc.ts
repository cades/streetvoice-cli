export const VLC_COMMANDS = ['vlc', '/Applications/VLC.app/Contents/MacOS/VLC']
export const VLC_ARGUMENTS = ['-I', 'rc', '--no-repeat', '--no-loop']
export const REPORT_REQUEST = 'get_length\nget_time\nstatus\n'

export const playCommand = (url: string, startAt: number) =>
  `clear\nadd ${url}${startAt > 0 ? ` :start-time=${startAt}` : ''}\n`
export const seekCommand = (seconds: number) => `seek ${seconds}\n`
export const TOGGLE_PAUSE = 'pause\n'
export const QUIT = 'quit\n'

export type VlcReport = { state: string; url: string | null; length: number; elapsed: number }

export const createReportReader = () => {
  let pending = ''
  let numbers: number[] = []
  let url: string | null = null

  return (output: string): VlcReport[] => {
    const lines = (pending + output).split('\n')
    pending = lines.pop() ?? ''
    const reports: VlcReport[] = []

    for (const raw of lines) {
      const line = raw.replace(/\r$/, '').replace(/^(> ?)+/, '')
      const state = /^\( state (\w+) \)$/.exec(line)?.[1]
      const input = /^\( new input: (.*) \)$/.exec(line)?.[1]
      if (/^\d+$/.test(line)) numbers.push(Number(line))
      if (input !== undefined) url = input
      if (state !== undefined) {
        reports.push({ state, url, length: numbers[0] ?? 0, elapsed: numbers[1] ?? 0 })
        numbers = []
        url = null
      }
    }

    return reports
  }
}
