import blessed from 'blessed'

import { createApp } from '../core/app.ts'
import { widthOf } from '../core/fit.ts'
import { TABS } from '../core/labels.ts'
import { currentSong, messageOf } from '../core/player.ts'
import { CHART_STYLES } from '../core/streetvoice.ts'
import { countEmojiAsTwoColumns } from './blessed-emoji.ts'
import type { Abilities } from './node-host.ts'
import { firstCursor, moveCursor, rowsOf } from './rows.ts'
import { createState } from './state.ts'
import { bodyHeight, draw, SEARCH_LABEL, SEARCH_LINE } from './view.ts'

const SEEK_SECONDS = 15
const SEEK_SETTLE_MS = 300
const NOTICE_MS = 4000

export const startUi = (abilities: Abilities, keyword: string) => {
  countEmojiAsTwoColumns()
  const terminal = blessed.screen({ smartCSR: true, fullUnicode: true, ignoreLocked: ['C-c'] })
  const canvas = blessed.box({ parent: terminal, top: 0, left: 0, width: '100%', height: '100%', tags: true, wrap: false })
  const searchBox = blessed.textbox({
    parent: terminal,
    top: SEARCH_LINE,
    left: widthOf(SEARCH_LABEL),
    right: 0,
    height: 1,
    hidden: true,
  })

  let isTyping = false
  let notice = ''
  let noticeTimer: NodeJS.Timeout | undefined
  let cursor = { selected: 0, top: 0 }

  const state = createState(() => onStateChange())
  let shownPage = state.screen.now().page

  const size = () => ({ columns: Number(terminal.width), rows: Number(terminal.height) })

  const rows = () => {
    const { page, tab } = state.screen.now()
    return rowsOf(page, tab, currentSong(state.player.now()), app, size().columns)
  }

  const redraw = () => {
    canvas.setContent(
      draw({
        screen: state.screen.now(),
        player: state.player.now(),
        repeat: state.repeat.now(),
        heart: state.heart.now(),
        rows: rows(),
        cursor,
        notice,
        size: size(),
      }),
    )
    terminal.render()
  }

  const onStateChange = () => {
    const { page, tab } = state.screen.now()
    if (page !== shownPage) {
      shownPage = page
      cursor = firstCursor(rows())
      terminal.realloc()
    }
    if (isTyping && tab !== 'search') searchBox.cancel()
    redraw()
  }

  const toast = (text: string) => {
    clearTimeout(noticeTimer)
    notice = text
    noticeTimer = setTimeout(() => {
      notice = ''
      redraw()
    }, NOTICE_MS)
    redraw()
  }

  const attempt = (task: () => Promise<unknown>) => void task().catch(error => toast(messageOf(error)))

  const typeKeyword = () => {
    if (isTyping) return
    isTyping = true
    searchBox.clearValue()
    searchBox.show()
    searchBox.readInput((_error, typed) => {
      isTyping = false
      searchBox.hide()
      if (typeof typed === 'string') attempt(() => app.search(typed.trim()))
      else redraw()
    })
    redraw()
  }

  const app = createApp({
    ...abilities,
    state,
    toast,
    log: () => {},
    showNowPlaying: () => {},
    onPageLoaded: ({ tab, page }) => {
      if (tab === 'search' && page.kind === 'message') typeKeyword()
    },
  })

  const move = (step: number) => {
    cursor = moveCursor(rows(), cursor, step, bodyHeight(size()))
    redraw()
  }

  const goBack = () => {
    const { page } = state.screen.now()
    const parent = page.kind === 'songs' ? page.parent : null
    if (parent !== null) attempt(() => app.openTab(parent))
  }

  let pendingSeek = 0
  let seekTimer: NodeJS.Timeout | undefined

  // VLC lands in the wrong place when seeks arrive in quick succession, so key presses add up to one.
  const seek = (seconds: number) => {
    pendingSeek += seconds
    clearTimeout(seekTimer)
    seekTimer = setTimeout(() => {
      const total = pendingSeek
      pendingSeek = 0
      attempt(() => app.music.seekBy(total))
    }, SEEK_SETTLE_MS)
  }

  const changeStyle = (step: number) => {
    const { tab, style } = state.screen.now()
    if (tab !== 'chart') return
    const index = CHART_STYLES.findIndex(({ id }) => id === style)
    const next = CHART_STYLES.at((index + step) % CHART_STYLES.length)
    if (next !== undefined) attempt(() => app.openChart(next.id))
  }

  const quit = () => {
    terminal.destroy()
    process.exit(0)
  }

  TABS.forEach(({ id }, index) => terminal.key(String(index + 1), () => attempt(() => app.openTab(id))))
  terminal.key('up', () => move(-1))
  terminal.key('down', () => move(1))
  terminal.key('pageup', () => move(-bodyHeight(size())))
  terminal.key('pagedown', () => move(bodyHeight(size())))
  terminal.key('home', () => move(-Infinity))
  terminal.key('end', () => move(Infinity))
  terminal.key('enter', () => attempt(async () => rows()[cursor.selected]?.open?.()))
  terminal.key('j', () => attempt(() => app.music.skip(-1)))
  terminal.key(['k', 'space'], () => attempt(() => app.music.togglePause()))
  terminal.key('l', () => attempt(() => app.music.skip(1)))
  terminal.key('left', () => seek(-SEEK_SECONDS))
  terminal.key('right', () => seek(SEEK_SECONDS))
  terminal.key('h', () => attempt(app.toggleLike))
  terminal.key('r', () => attempt(app.changeRepeat))
  terminal.key('tab', () => changeStyle(1))
  terminal.key('S-tab', () => changeStyle(-1))
  terminal.key('/', () => attempt(() => app.search('')))
  terminal.key(['b', 'backspace', 'escape'], goBack)
  terminal.key(['q', 'C-c'], quit)
  terminal.on('resize', () => move(0))
  process.once('SIGHUP', quit)

  attempt(() => (keyword === '' ? app.openTab('mine') : app.search(keyword)))
}
