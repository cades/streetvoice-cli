import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import { createApp, FIRST_SCREEN } from '../core/app.ts'
import type { App } from '../core/app.ts'
import { heartText, isLikedSong, REPEAT_LABEL, SIGNING_IN_TEXT, TABS } from '../core/labels.ts'
import { currentSong, IDLE } from '../core/player.ts'
import { CHART_STYLES } from '../core/streetvoice.ts'
import type { Heart, Repeat, ThemeId } from '../core/types.ts'
import { createHost } from './host.ts'
import { SPECTRUM_SIZE, SUNSET_SIZE, VINYL_SIZE } from './art/frames.ts'
import { KEYWORD_KEY, listKeysOf, playlistKey, shortcutFor, songKey } from './shortcuts.ts'
import { DEFAULT_THEME, nextTheme, THEME_NAME, THEME_STORE_KEY, themeOf } from './themes/choice.ts'
import type { Frame } from './themes/contract.ts'
import { THEMES } from './themes/index.ts'

const PANE = 'streetvoice'
const SCROLLBAR_COLUMNS = 3
const CARD_BAR_COLUMNS = 1
const MIN_LIST_ROWS = 5
const HELP = '←→ 快轉  / 搜尋  Tab 曲風  q 關閉'
const THEME_SYNC_MS = 2000

// The engine follows an atom only within the file that makes it, so host.ts makes these as well.
const screen = atom({ plugin: 'streetvoice', key: 'screen' } as const, FIRST_SCREEN, { shape: 'screen-1' })
const player = atom({ plugin: 'streetvoice', key: 'player' } as const, IDLE, { shape: 'player-1' })
const repeat = atom({ plugin: 'streetvoice', key: 'repeat' } as const, 'off' as Repeat, { shape: 'repeat-1' })
const heart = atom({ plugin: 'streetvoice', key: 'heart' } as const, null as Heart | null, { shape: 'heart-1' })
const theme = atom({ plugin: 'streetvoice', key: 'theme' } as const, DEFAULT_THEME as ThemeId, { shape: 'theme-1' })

// The engine reports only the moves the person makes, so focusOn notes the rest.
let focused: string | null = null

async function focusOn($: EngineInterface, key: string) {
  const { deny } = await $.ui.focus({ requestId: PANE, key })
  if (deny === undefined) {
    focused = key
    $.ui.invalidate('ui.render')
  }
}

// The store goes first, so a sync that reads it in between never finds the old theme there.
async function changeTheme($: EngineInterface): Promise<ThemeId> {
  const next = nextTheme(await read($, theme))
  await $.store.set(THEME_STORE_KEY, next)
  await update($, theme, () => next)
  return next
}

async function syncTheme($: EngineInterface) {
  const before = await read($, theme)
  const stored = themeOf(await $.store.get(THEME_STORE_KEY))
  if (stored !== before) await update($, theme, current => (current === before ? stored : current))
}

// Every session polls the store, so a theme chosen in one window reaches the others.
let isFollowingTheme = false

async function followTheme($: EngineInterface) {
  if (isFollowingTheme) return
  isFollowingTheme = true
  await syncTheme($)
  $.clock.every(THEME_SYNC_MS, () => void syncTheme($))
}

async function openPane($: EngineInterface) {
  const { isPlaced } = await $.ui.open({ id: PANE, title: 'StreetVoice', focus: true, columns: 56, rows: 24 })
  return isPlaced
}

export const register: Register = on => {
  let app: App | null = null

  on('session.start', async ($, e, next) => {
    if (app === null) {
      app = createApp(
        createHost($, async loaded => {
          const [first] = listKeysOf(loaded)
          if (first !== undefined) await focusOn($, first)
        }),
      )
      const isReloaded = (await read($, screen)).page.kind !== 'loading' || (await read($, player)).status !== 'idle'
      if (isReloaded) {
        await app.join()
        await followTheme($)
      }
      await $.command.register({
        name: 'streetvoice',
        aliases: ['sv'],
        description: '打開街聲播放器',
        argumentHint: '[pause | next | prev | like | repeat | theme | logout | 想搜尋的歌]',
        immediate: true,
      })
    }

    return next(e)
  })

  on('session.end', async ($, e, next) => {
    const isProcessGoingOn = e.reason === 'clear' || e.reason === 'resume'
    if (!isProcessGoingOn) await app?.leave()
    return next(e)
  })

  on('command.run', { command: 'streetvoice' }, async ($, e) => {
    if (app === null) return { text: '街聲還沒準備好，等一下再試。', isTextDisplayOnly: true }
    const wanted = e.args.trim()
    await app.join()
    await followTheme($)

    if (wanted === 'pause') await app.music.togglePause()
    else if (wanted === 'next') await app.music.skip(1)
    else if (wanted === 'prev') await app.music.skip(-1)
    else if (wanted === 'like') await app.toggleLike()
    else if (wanted === 'repeat') {
      await app.changeRepeat()
      return { text: `循環：${REPEAT_LABEL[await read($, repeat)]}`, isTextDisplayOnly: true }
    } else if (wanted === 'theme') {
      return { text: `主題：${THEME_NAME[await changeTheme($)]}`, isTextDisplayOnly: true }
    } else if (wanted === 'logout') await app.signOut()
    else {
      const isPlaced = await openPane($)
      void (wanted === '' ? app.openTab('mine') : app.search(wanted))
      if (!isPlaced) return { text: '視窗太窄，面板放不下。拉寬一點再試。', isTextDisplayOnly: true }
    }

    return {}
  })

  on('ui.focus', { component: 'Pane', requestId: PANE }, async ($, e, next) => {
    const result = await next(e)
    if (result.deny === undefined) {
      focused = e.element ?? null
      $.ui.invalidate('ui.render')
    }
    return result
  })

  on('ui.key', { component: 'Pane', requestId: PANE }, async ($, e, next) => {
    const now = await read($, screen)
    const pane = {
      focus: (key: string) => focusOn($, key),
      close: () => $.ui.close({ id: PANE }),
    }
    const shortcut =
      app === null ? null : shortcutFor(e, { app, screen: now, focused, pane, changeTheme: () => changeTheme($) })
    if (shortcut !== null) {
      void shortcut()
      return {}
    }
    if (now.tab === 'lyrics') return next(e)
    if (e.key === 'down') return next({ ...e, action: 'abovePrompt:next' })
    if (e.key === 'up') return next({ ...e, action: 'abovePrompt:previous' })
    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e, next) => {
    if (app === null) return next(e)
    const { music, changeRepeat, openChart, openLikes, openPlaylist, openTab, search, signIn, toggleLike } = app
    const elements = $.ui.resolve(e)
    const { Box, Button, Input, Text } = elements
    const { tab, style, keyword, page } = await read($, screen)
    const now = await read($, player)
    const song = currentSong(now)
    const repeating = await read($, repeat)
    const isLiked = isLikedSong(await read($, heart), song)
    const themeId = await read($, theme)
    const look = THEMES[themeId]
    const { palette } = look
    const isBusy = now.status === 'playing' || now.status === 'loading'

    // VS Code and the phone have no Client, and a short pane keeps its rows for the list.
    const Client = 'Client' in elements ? elements.Client : null
    const showsArt =
      Client !== null &&
      e.props.bodyColumns >= look.columnsWithArt &&
      e.props.scroll.bodyRows - look.rowsWithArt >= MIN_LIST_ROWS
    const artProps = { isPlaying: now.status === 'playing', seed: song?.id ?? 0 }
    const art =
      showsArt && Client !== null
        ? {
            sunset: (
              <Client
                key="sunset"
                module="./art/sunset.tsx"
                props={artProps}
                width={SUNSET_SIZE.columns}
                height={SUNSET_SIZE.rows}
              />
            ),
            spectrum: (
              <Client
                key="spectrum"
                module="./art/spectrum.tsx"
                props={artProps}
                width={SPECTRUM_SIZE.columns}
                height={SPECTRUM_SIZE.rows}
              />
            ),
            vinyl: (
              <Client
                key="vinyl"
                module="./art/vinyl.tsx"
                props={artProps}
                width={VINYL_SIZE.columns}
                height={VINYL_SIZE.rows}
              />
            ),
          }
        : { sunset: null, spectrum: null, vinyl: null }

    const frame: Frame = {
      ui: { Box, Button, Text },
      columns: e.props.bodyColumns,
      listColumns: e.props.bodyColumns - SCROLLBAR_COLUMNS - CARD_BAR_COLUMNS,
      art,
      nowPlaying: { song, isLiked, status: now.status, reason: now.reason, elapsed: now.elapsed, length: now.length },
      controls: [
        { key: 'previous', hotkey: 'j', label: '上一首', isMain: false, isDim: false, onPress: () => void music.skip(-1) },
        {
          key: 'toggle',
          hotkey: 'k',
          label: isBusy ? '暫停' : '播放',
          isMain: true,
          isDim: false,
          onPress: () => void music.togglePause(),
        },
        { key: 'next', hotkey: 'l', label: '下一首', isMain: false, isDim: false, onPress: () => void music.skip(1) },
        ...(song === undefined
          ? []
          : [
              {
                key: 'heart',
                hotkey: 'h',
                label: heartText(isLiked),
                isMain: false,
                isDim: false,
                onPress: () => void toggleLike(),
              } as const,
            ]),
        {
          key: 'repeat',
          hotkey: 'r',
          label: REPEAT_LABEL[repeating],
          isMain: false,
          isDim: repeating === 'off',
          onPress: () => void changeRepeat(),
        },
      ],
      tabs: TABS.map(({ id, label }, index) => ({
        id,
        label,
        hotkey: String(index + 1),
        isCurrent: id === tab,
        onPress: () => void openTab(id),
      })),
      help: `${HELP}  t 主題：${THEME_NAME[themeId]}`,
    }

    const body = () => {
      switch (page.kind) {
        case 'loading':
          return <Text color={palette.dim}>載入中…</Text>
        case 'message':
          return <Text color={palette.dim}>{page.text}</Text>
        case 'signing-in':
          return <Text color={palette.text}>{SIGNING_IN_TEXT}</Text>
        case 'signed-out':
          return (
            <Box flexDirection="column" gap="sm">
              <Text color={palette.text}>{page.text}</Text>
              <Button key="sign-in" label="登入街聲" variant="primary" onPress={() => void signIn()} />
            </Box>
          )
        case 'playlists':
          return (
            <Box flexDirection="column">
              {page.hasLikes &&
                look.entry(frame, {
                  key: 'likes',
                  title: '喜歡的歌',
                  detail: '你按過喜歡的歌都在這裡',
                  cover: 'likes',
                  isFocused: focused === 'likes',
                  onPress: () => void openLikes(),
                })}
              {page.groups.map((group, groupIndex) => (
                <Box flexDirection="column" marginTop={groupIndex > 0 || page.hasLikes ? 1 : 0}>
                  {look.heading(frame, group.title)}
                  {group.playlists.length === 0 && <Text color={palette.dim}>還沒有歌單</Text>}
                  {group.playlists.map(playlist => {
                    const key = playlistKey(groupIndex, playlist)
                    return look.entry(frame, {
                      key,
                      title: playlist.title,
                      detail: `${playlist.songCount} 首・${playlist.owner}`,
                      cover: playlist.id,
                      isFocused: focused === key,
                      onPress: () => void openPlaylist(playlist, tab),
                    })
                  })}
                </Box>
              ))}
            </Box>
          )
        case 'songs':
          return (
            <Box flexDirection="column">
              {page.songs.length === 0 && <Text color={palette.dim}>沒有歌</Text>}
              {page.songs.map((item, index) =>
                look.song(frame, {
                  key: songKey(index),
                  number: index + 1,
                  title: item.title,
                  artist: item.artist,
                  isCurrent: item.id === song?.id,
                  isFocused: focused === songKey(index),
                  onPress: () => void music.playFrom(page.songs, index),
                }),
              )}
            </Box>
          )
        case 'lyrics':
          return <Text color={palette.text}>{page.text}</Text>
      }
    }

    const heading = page.kind === 'songs' || page.kind === 'lyrics' ? page.title : null
    const parent = page.kind === 'songs' ? page.parent : null

    return (
      <Box flexDirection="column" backgroundColor={palette.background}>
        {look.top(frame)}
        {look.tabs(frame)}
        {tab === 'chart' && (
          <Box gap={1} flexWrap="wrap">
            {CHART_STYLES.map(({ id, label }) => (
              <Button key={`style-${id}`} plain label={label} onPress={() => void openChart(id)}>
                <Text color={id === style ? palette.accent : palette.dim} bold={id === style}>
                  {label}
                </Text>
              </Button>
            ))}
          </Box>
        )}
        {tab === 'search' && (
          <Input
            key={KEYWORD_KEY}
            label="找歌"
            value={keyword}
            submitLabel="搜尋"
            autoFocus
            onSubmit={value => void search(value.trim())}
          />
        )}
        {heading !== null && (
          <Box gap={1} marginTop={1}>
            {parent !== null && (
              <Button key="back" plain hotkey="b" label="返回" onPress={() => void openTab(parent)} />
            )}
            <Text bold color={palette.accent} wrap="truncate-end">
              {heading}
            </Text>
          </Box>
        )}
        <Box
          flexDirection="column"
          overflowY="scroll"
          marginTop={heading === null ? 1 : 0}
          paddingRight={SCROLLBAR_COLUMNS}
        >
          {body()}
        </Box>
        {look.bottom(frame)}
      </Box>
    )
  })
}
