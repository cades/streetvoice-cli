# /sv 面板主題 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 讓 `/sv` 面板有「合成器浪潮」和「黑膠唱片行」兩個可切換的主題，附帶動畫，而且能點的入口一眼看得出能點。

**Architecture:** `hooks/register.tsx` 的 `ui.render` 變成骨架：讀狀態、準備入口和按鈕、排版；外觀交給 `hooks/themes/` 底下的主題物件。動畫是 `hooks/art/` 底下的 `Client` surface module，用半格方塊字 `▀` 畫像素；像素怎麼算寫成純函式，放在 `hooks/art/frames.ts`。主題選擇存在 `$.store` 的 `theme-1`，每個 session 定時讀它，讓所有視窗一起換。

**Tech Stack:** TypeScript、Claude Code mod API（`claude-code`、`claude-code/testing`）、Node.js 22.18 以上（開發用）。

**Spec:** `docs/superpowers/specs/2026-12-18-pane-themes-design.md`。樣式圖在同一個資料夾的 `2026-12-18-pane-themes-mockup.html`，用瀏覽器打開，畫面會動。

## Global Constraints

- 面板寬 56 欄（`$.ui.open` 的 `columns: 56`）。每一列都要用 `core/fit.ts` 的 `fit`／`fitPair` 照 `e.props.bodyColumns` 截斷，中文字佔兩欄。
- 現有元件的 `key` 不改：`likes`、`playlist-<組>-<id>`、`song-<n>`、`sign-in`、`keyword`、`back`、`tab-<id>`、`style-<id>`、`previous`、`toggle`、`next`、`heart`、`repeat`。
- 現有按鍵和 `/sv` 子指令的行為不改。新增的只有 `t` 和 `/sv theme`。
- 主題 id 是 `synthwave`、`record-shop`；畫面上的名稱是「合成器浪潮」「黑膠唱片行」；預設是 `synthwave`。
- 存主題用的 `$.store` key 是 `theme-1`。
- 配色照 spec「合成器浪潮」「黑膠唱片行」兩節列出的色碼。
- 動畫只在「正在播放 且 `surface.isWindowFocused` 且 不是 `surface.isMotionReduced`」時動，大約 15 fps（66 ms 一格）。其他時候畫靜止畫面，不呼叫 `setState`。
- `<Client module="...">` 只能寫在 `hooks/register.tsx`：引擎是從 hooks 模組的原始碼讀出 `module` 字串，寫在別的檔案可能讀不到。主題拿到的是已經做好的元素。
- 不動 `cli/`（終端機版）。
- 驗證指令：`npm run test:mod`（面板）、`npm test`（終端機版，會連街聲網站）、`npm run typecheck`。開始前三個都會過：面板 18 個測試、終端機版 37 個測試。
- `claude plugin test` 會執行所有 `*.test.ts(x)`，Claude Code mod 的型別檔第一次跑時會產生在 `.claude-plugin/types/`。
- commit message、註解、README 不用 A、B、C 這種代號，寫主題名稱。

## Review Focus

1. 歌單名稱或歌名很長（例如 60 個中文字）：每一列都要截斷成一列，右邊的 `›` 不能被擠掉。測試在 Task 3、Task 5。
2. 面板比 56 欄窄（`bodyColumns: 40`）：列要照實際欄數截斷，不能折行。測試在 Task 3。
3. 清單有 500 首歌：只有被選到的那一列畫漸層，畫面不能超過引擎的節點上限（20,000）。測試在 Task 3。
4. 面板開著的時候，別的視窗換了主題：兩秒內跟著換。測試在 Task 1。
5. 還沒放過歌、播放失敗：兩個主題都要顯示「還沒放歌」和失敗原因。測試在 Task 3、Task 5。

---

### Task 1: 選主題、記住主題、`t` 鍵和 `/sv theme`

**Files:**
- Create: `hooks/themes/choice.ts`
- Modify: `types/index.d.ts`（加 `ThemeId` 和 `PluginState.streetvoice.theme`）
- Modify: `hooks/register.tsx`（theme atom、讀寫 `$.store`、定時同步、`/sv theme`、說明列）
- Modify: `hooks/shortcuts.ts`（`t`）
- Modify: `README.md`（按鍵表加 `t`，指令表加 `/sv theme`）
- Test: `hooks/shortcuts.test.ts`、`hooks/register.test.tsx`

**Interfaces:**
- Produces:
  - `types/index.d.ts`：`export type ThemeId = 'synthwave' | 'record-shop'`；`PluginState.streetvoice` 加 `theme: Shaped<ThemeId>`。
  - `hooks/themes/choice.ts`：
    - `THEME_IDS: readonly ThemeId[]`，值是 `['synthwave', 'record-shop']`
    - `DEFAULT_THEME: ThemeId`，值是 `'synthwave'`
    - `THEME_STORE_KEY`，值是 `'theme-1'`
    - `THEME_NAME: Record<ThemeId, string>`，值是 `{ synthwave: '合成器浪潮', 'record-shop': '黑膠唱片行' }`
    - `nextTheme(id: ThemeId): ThemeId`
    - `themeOf(stored: unknown): ThemeId`：不認得的值回傳 `DEFAULT_THEME`
  - `hooks/register.tsx`：`const theme = atom({ plugin: 'streetvoice', key: 'theme' } as const, DEFAULT_THEME as ThemeId, { shape: 'theme-1' })`，以及模組內的 `changeTheme($): Promise<ThemeId>`。
  - `hooks/shortcuts.ts`：`Context` 多一個 `changeTheme: () => unknown`。

- [ ] **Step 1: 寫會失敗的測試**

`hooks/shortcuts.test.ts`：`press` helper 的 context 加上 `changeTheme: note('theme')`。

```ts
test('t changes the theme, except while typing a search', () => {
  expect(press('t', songsOn('chart'))).toBe('theme')
  expect(press('t', songsOn('search'), 'keyword')).toBe(null)
})
```

`hooks/register.test.tsx`：

```ts
test('the pane starts in synthwave and says so', ...)
// 沒存過主題，打開面板後：
//   expect(await ui.find({ type: 'Text', text: /t 主題：合成器浪潮/ })).toBeDefined()

test('a theme saved earlier is used', ...)
// simulate(on, { stored: { 'theme-1': 'record-shop' } })
//   expect(await ui.find({ type: 'Text', text: /主題：黑膠唱片行/ })).toBeDefined()

test('/sv theme switches to the next theme and names it', ...)
// const result = await $.command.run({ command: 'streetvoice', args: 'theme' } as never)
//   expect(result).toMatchObject({ text: '主題：黑膠唱片行' })
//   再跑一次，結果是 '主題：合成器浪潮'

test('switching themes leaves the music and the page alone', ...)
// 登入、playFirstSong、vlcSays(report(1, 5))，記下 toVlc.length
// await $.command.run({ command: 'streetvoice', args: 'theme' } as never)
//   expect(toVlc).toHaveLength(記下的長度)
//   expect(await ui.find({ key: 'song-0' })).toBeDefined()       // 還在同一個歌單
//   expect(await ui.find({ type: 'Text', text: /0:05/ })).toBeDefined()

test('a theme chosen in another window shows here within two seconds', ...)
// 面板開著時，讓 store 的 'theme-1' 變成 'record-shop'：
//   如果 mock.store 讀的是傳進去的那個物件，就直接改它；
//   不是的話，在 mock.store 之後再註冊一個 store.get hook 回新值。
// await clock.advance(2100)
//   expect(await ui.find({ type: 'Text', text: /主題：黑膠唱片行/ })).toBeDefined()
```

- [ ] **Step 2: 跑測試，確認失敗**

Run: `npm run test:mod`
Expected: 新的 6 個測試 FAIL，原本的 18 個 PASS。

- [ ] **Step 3: 實作**

- `hooks/themes/choice.ts`：照上面的 Interfaces 寫。
- `shortcuts.ts`：`case 't': return () => changeTheme()`。它在 `isTyping` 判斷之後，所以打字時不會觸發。
- `register.tsx`：
  - `changeTheme` 依序做三件事：算出下一個主題、`update($, theme, ...)`、`$.store.set(THEME_STORE_KEY, next)`。
  - 第一次 `/sv` 打開面板時，從 `$.store` 讀主題，並開一個 `$.clock.every(2000, sync)`：讀 `THEME_STORE_KEY`，跟 atom 不一樣就更新。只開一次。
  - `command.run` 加上 `wanted === 'theme'` 的分支，回傳 `{ text: \`主題：${THEME_NAME[next]}\`, isTextDisplayOnly: true }`，寫法照 `repeat` 那個分支。
  - `HELP` 後面接 `  t 主題：${THEME_NAME[目前主題]}`。
  - `ui.key` 傳給 `shortcutFor` 的 context 加上 `changeTheme`。
- `README.md`：
  - 「按鍵」表加一列：`t`｜（終端機那欄空白）｜換主題：合成器浪潮、黑膠唱片行。
  - 「指令」表加一列：`/sv theme`｜換到下一個主題。

- [ ] **Step 4: 跑測試，確認通過**

Run: `npm run test:mod`
Expected: 全部 PASS（24 個）。

- [ ] **Step 5: Commit**

```bash
git add hooks/themes/choice.ts types/index.d.ts hooks/register.tsx hooks/shortcuts.ts hooks/shortcuts.test.ts hooks/register.test.tsx README.md
git commit -m "Let the /sv pane switch between synthwave and record-shop themes"
```

---

### Task 2: 像素和配色的純函式

**Files:**
- Create: `hooks/art/color.ts`
- Create: `hooks/art/frames.ts`
- Test: `hooks/art/frames.test.ts`

**Interfaces:**
- Produces:
  - `hooks/art/color.ts`：
    - `mix(from: string, to: string, at: number): string`：兩個 `#rrggbb` 依比例混色，回傳 `#rrggbb`
    - `ramp(stops: readonly string[], at: number): string`：`at` 落在 0 到 1 之間，超出就夾住
  - `hooks/art/frames.ts`：
    - `type Pixels = readonly (readonly string[])[]`：一列一列的 `#rrggbb`，列數一定是偶數
    - `type Run = { text: string; color: string; backgroundColor: string }`
    - `cellsOf(pixels: Pixels): Run[][]`：第 r 列格子用 `pixels[2r]` 當前景、`pixels[2r+1]` 當背景，字是 `▀`；相鄰同色的格子合成一個 Run
    - `SUNSET_SIZE = { columns: 56, rows: 7 }`、`SPECTRUM_SIZE = { columns: 56, rows: 3 }`、`VINYL_SIZE = { columns: 18, rows: 9 }`、`COVER_SIZE = { columns: 5, rows: 2 }`
    - `sunsetFrame(travel: number): Pixels`：56 × 14 像素
    - `spectrumFrame(phase: number, isPlaying: boolean, peaks: readonly number[]): { pixels: Pixels; peaks: number[] }`：56 × 6 像素，28 根柱子放在偶數欄
    - `vinylFrame(spin: number, isPlaying: boolean): Pixels`：18 × 18 像素
    - `ARM_COLOR`，值是 `'#c9c2b5'`
    - `coverPattern(cover: 'likes' | number): Pixels`：5 × 4 像素
- 圖案和動態照 spec，細節以樣式圖的 `<script>` 為參考：`sceneB` 的唱片和唱臂、`sceneC` 的夕陽、網格、頻譜、`eq()` 節奏函式。

- [ ] **Step 1: 寫會失敗的測試**

```ts
import { expect, test } from 'claude-code/testing'

test('two pixel rows become one row of half blocks, same colours merged', () => {
  const pixels = [['#111111', '#111111', '#222222'], ['#333333', '#333333', '#444444']]
  expect(cellsOf(pixels)).toEqual([[
    { text: '▀▀', color: '#111111', backgroundColor: '#333333' },
    { text: '▀', color: '#222222', backgroundColor: '#444444' },
  ]])
})

test('mix and ramp blend colours and clamp the ends', () => {
  expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080')
  expect(ramp(['#000000', '#ffffff'], 2)).toBe('#ffffff')
})

test('a playlist always gets the same cover, and liked songs get the heart', () => {
  expect(coverPattern(7)).toEqual(coverPattern(7))
  expect(coverPattern(7)).toHaveLength(4)
  expect(coverPattern(7).every(row => row.length === 5)).toBe(true)
  expect(new Set(coverPattern('likes').flat())).toEqual(new Set(['#c2386b', '#f3e9d2']))
})

test('the arm rests on a playing record and lifts off a stopped one', () => {
  const onDisc = (pixels: Pixels) => pixels.slice(4).flatMap(row => row.slice(0, 14)).filter(c => c === ARM_COLOR).length
  expect(onDisc(vinylFrame(0, true))).toBeGreaterThan(0)
  expect(onDisc(vinylFrame(0, false))).toBe(0)
})

test('a stopped spectrum is flat and its peaks fall to the floor', () => {
  const { pixels, peaks } = spectrumFrame(1.3, false, Array(28).fill(0))
  expect(new Set(pixels.flat())).toEqual(new Set(['#13072a']))
  expect(peaks.every(p => p === 0)).toBe(true)
})

test('the sunset grid moves as it travels', () => {
  expect(sunsetFrame(0)).toHaveLength(14)
  expect(sunsetFrame(0)[0]).toHaveLength(56)
  expect(sunsetFrame(0)).not.toEqual(sunsetFrame(0.5))
})
```

「唱臂在唱片上」的區域（第 4 列以下、第 0 到 13 欄）是照樣式圖的唱臂位置抓的。如果實作的唱臂位置不同，調整這個區域，但要維持「播放時有、停止時沒有」的意思。

- [ ] **Step 2: 跑測試，確認失敗**

Run: `npm run test:mod`
Expected: `hooks/art/frames.test.ts` 6 個 FAIL（模組不存在）。

- [ ] **Step 3: 實作 `color.ts` 和 `frames.ts`**

`spectrumFrame` 停止時：柱子高度是 0，峰值直接歸零。播放時：峰值每一格往下掉，但不會低於柱子高度。

- [ ] **Step 4: 跑測試，確認通過**

Run: `npm run test:mod`
Expected: 全部 PASS。

- [ ] **Step 5: Commit**

```bash
git add hooks/art/
git commit -m "Draw the pane's pixel art as half-block cells"
```

---

### Task 3: 骨架和合成器浪潮主題（先不含動畫）

**Files:**
- Create: `hooks/themes/contract.ts`
- Create: `hooks/themes/synthwave.tsx`
- Create: `hooks/themes/index.ts`（`THEMES: Record<ThemeId, Theme>`；這個 task 先讓 `record-shop` 也指向 synthwave，Task 5 再換掉）
- Modify: `hooks/register.tsx`（`ui.render` 變成骨架；`ui.focus` hook 裡呼叫 `$.ui.invalidate('ui.render')`）
- Test: `hooks/register.test.tsx`

**Interfaces:**
- Consumes: Task 1 的 `ThemeId`、`THEME_NAME`、theme atom；Task 2 的 `ramp`。
- Produces: `hooks/themes/contract.ts`：

```ts
import type { Elements, RenderElement } from 'claude-code'
import type { Player, Song, Tab, ThemeId } from '../../core/types.ts'

export type Ui = Pick<Elements['terminal'], 'Box' | 'Text' | 'Button'>

export type Palette = {
  background: string; text: string; dim: string; accent: string
  rule: string; error: string
  focus: readonly string[]   // 被選到那一列的漸層；空陣列代表不畫漸層
}

export type Control = {
  key: 'previous' | 'toggle' | 'next' | 'heart' | 'repeat'
  hotkey: 'j' | 'k' | 'l' | 'h' | 'r'
  label: string; isMain: boolean; isDim: boolean; onPress: () => void
}

export type NowPlaying = {
  song: Song | undefined; status: Player['status']; reason: string
  elapsed: number; length: number
}

export type TabChoice = { id: Tab; label: string; hotkey: string; isCurrent: boolean; onPress: () => void }

export type EntryRow = {
  key: string; title: string; detail: string
  cover: 'likes' | number          // 喜歡的歌，或歌單 id
  isFocused: boolean; onPress: () => void
}

export type SongRow = {
  key: string; number: number; title: string; artist: string
  isCurrent: boolean; isFocused: boolean; onPress: () => void
}

export type Art = { sunset: RenderElement | null; spectrum: RenderElement | null; vinyl: RenderElement | null }

export type Frame = {
  ui: Ui; columns: number; art: Art
  nowPlaying: NowPlaying; controls: Control[]; tabs: TabChoice[]
  help: string                     // 已經包含 `t 主題：<名稱>`
}

export type Theme = {
  id: ThemeId
  palette: Palette
  rowsWithArt: number              // 主題自己的區塊在有動畫時佔幾列
  top: (frame: Frame) => RenderElement | null
  tabs: (frame: Frame) => RenderElement
  heading: (frame: Frame, title: string) => RenderElement
  entry: (frame: Frame, row: EntryRow) => RenderElement  // key 為 row.key 的 Button，子元素有 Box（卡片）
  song: (frame: Frame, row: SongRow) => RenderElement    // 同上
  bottom: (frame: Frame) => RenderElement
}
```

- [ ] **Step 1: 寫會失敗的測試**

`simulate` 的 `World` 加上 `playlistName?: string`，預設是 `'睡前聽'`，`rawPlaylist` 改用它。`openPane` 加一個可選的 `props` 參數，用來覆蓋 `PANE.props`。

```ts
test('liked songs and every playlist look like something to open', ...)
// 登入，預設主題
//   const likes = await ui.find({ key: 'likes' })
//   expect(likes?.text).toContain('喜歡的歌')
//   expect(likes?.text).toContain('›')
//   expect(likes?.children).toContainEqual(expect.objectContaining({ type: 'Box' }))
//   expect((await ui.find({ key: 'playlist-0-7' }))?.text).toContain('›')

test('the focused row glows and the others do not', ...)
// 面板打開時游標在 likes
//   expect(JSON.stringify(await ui.find({ key: 'likes' }))).toContain('#ff2a6d')
//   expect(JSON.stringify(await ui.find({ key: 'playlist-0-7' }))).not.toContain('#ff2a6d')

test('a long playlist name is cut short and keeps its arrow', ...)
// playlistName: '很'.repeat(60)，再分別用 bodyColumns 56 和 40 各開一次
//   const row = await ui.find({ key: 'playlist-0-7' })
//   expect(row?.text).toContain('…')
//   expect(row?.text).toContain('›')

test('nothing played yet says so', ...)
//   expect(await ui.find({ type: 'Text', text: /還沒放歌/ })).toBeDefined()

test('five hundred songs still draw', ...)
// songIds: 1..500，按 playlist-0-7
//   expect(await ui.drawn()).toBeDefined()
//   expect(await ui.find({ key: 'song-499' })).toBeDefined()
```

原本的 `three unplayable songs in a row stop the player` 已經在檢查失敗原因（`/連續 3 首播不了/`），不用另外寫。

- [ ] **Step 2: 跑測試，確認失敗**

Run: `npm run test:mod`
Expected: 新的測試至少前兩個 FAIL（現在的 `likes` 沒有 `›`，也沒有卡片）。

- [ ] **Step 3: 寫 `contract.ts`、`synthwave.tsx`、`index.ts`**

`synthwave.tsx` 照 spec「合成器浪潮」那一節，但 `top` 先回傳 `frame.art.sunset`，`bottom` 裡的頻譜放 `frame.art.spectrum`。這個 task 兩者都是 `null`，Task 4 才會有東西。

- 入口列：`fitPair(title, detail, columns - 4)`，留空間給 ` ›`。
- 被選到時，整列每一格的 `backgroundColor` 用 `ramp(palette.focus, 第幾欄 / columns)`。可以整列逐字切成 `Text`，也可以分幾段；只畫在 `isFocused` 的那一列。
- 沒有歌時，正在播放那一列寫「還沒放歌」。`status === 'failed'` 時，`reason` 用 `palette.error` 畫在進度條的位置。

- [ ] **Step 4: 把 `register.tsx` 的 `ui.render` 改成骨架**

- 原本在 `ui.render` 裡準備資料的部分留下來，再組出 `Frame`、`EntryRow[]`、`SongRow[]`：
  - `isFocused` 用模組變數 `focused` 比對 `key`。
  - `controls` 的 `label`、`isMain`、`isDim` 照現在 `previous`、`toggle`、`next`、`heart`、`repeat` 五顆按鈕的規則。
- 排版順序：
  1. `theme.top(frame)`
  2. `theme.tabs(frame)`
  3. 曲風列、搜尋框、返回鍵和標題：沿用現在的寫法，顏色改用 `palette`
  4. 捲動區：分組標題用 `theme.heading`，入口用 `theme.entry`，歌用 `theme.song`；loading、message、signing-in、signed-out、lyrics 沿用現在的寫法，顏色改用 `palette`
  5. `theme.bottom(frame)`
- 最外層的 `Box` 設 `backgroundColor={palette.background}`。
- `ui.focus` hook：`focused` 更新後呼叫 `$.ui.invalidate('ui.render')`。
- `frame.art` 這個 task 先全部給 `null`。

- [ ] **Step 5: 跑測試，確認通過**

Run: `npm run test:mod`
Expected: 全部 PASS，包含原本的 18 個。

- [ ] **Step 6: Commit**

```bash
git add hooks/themes/ hooks/register.tsx hooks/register.test.tsx
git commit -m "Draw the /sv pane through a theme, starting with synthwave"
```

---

### Task 4: 動畫（夕陽、頻譜）和什麼時候顯示

**Files:**
- Create: `hooks/art/animate.tsx`
- Create: `hooks/art/sunset.tsx`
- Create: `hooks/art/spectrum.tsx`
- Modify: `hooks/register.tsx`（組 `frame.art`、判斷要不要顯示動畫）
- Test: `hooks/register.test.tsx`

**Interfaces:**
- Consumes: Task 2 的 `cellsOf`、`sunsetFrame`、`spectrumFrame`、各 `*_SIZE`；Task 3 的 `Frame.art`、`Theme.rowsWithArt`。
- Produces:
  - `type ArtProps = { isPlaying: boolean; seed: number }`（`seed` 是目前歌的 id，沒有歌時是 0）
  - `animate<S>(props: ArtProps, surface: ClientSurface<S & { t: number }>, draw: (state, isMoving: boolean) => { pixels: Pixels; next: S }): RenderElement`：第一次呼叫時（`surface.state === undefined`）開一個 `surface.every(66, tick)`；`tick` 只在 isMoving 時 `setState`。isMoving 的定義見 Global Constraints。畫法是「每一列一個外層 `Text`，裡面每個 `Run` 一個帶 `color`、`backgroundColor` 的 `Text`」。
  - `sunset.tsx`、`spectrum.tsx`：各自 default export 一個 `ClientModule<ArtProps>`。

- [ ] **Step 1: 先驗證 `Client` 模組能不能 import 別的檔案**

先寫 `sunset.tsx`，從 `./frames.ts`、`./animate.tsx` import。`register.tsx` 在 `frame.art.sunset` 放 `<Client key="sunset" module="./art/sunset.tsx" props={{ isPlaying, seed }} width={56} height={7} />`。然後寫下面 Step 2 的第一個測試並執行。

- 如果錯誤訊息說不能 import：把 `cellsOf`、`sunsetFrame` 等函式搬進 `sunset.tsx`、`spectrum.tsx`（`vinyl.tsx` 在 Task 5 也一樣），並從模組檔 export 給 `frames.test.ts` 測。在這個 task 的 commit message 寫明原因。

- [ ] **Step 2: 寫測試**

```ts
test('the art moves while a song plays', ...)
// 登入、playFirstSong、vlcSays(report(1, 5))
//   const before = JSON.stringify(await ui.drawn({ in: 'spectrum' }))
//   await ui.advance(500)
//   expect(JSON.stringify(await ui.drawn({ in: 'spectrum' }))).not.toBe(before)

test('the art holds still when motion is reduced or the window is elsewhere', ...)
// 播放中，分別試兩種情況：
//   await ui.setMotionReduced(true)
//   await ui.setWindowFocused(false)（setMotionReduced 改回 false）
// 每種情況都 advance(500)，前後的 drawn({ in: 'sunset' }) 相同

test('the art holds still when nothing plays', ...)
// 沒放歌：advance(500) 前後的 drawn({ in: 'spectrum' }) 相同

test('a short pane drops the art and keeps the list', ...)
// openPane 時 props.scroll.bodyRows = 18
//   expect(await ui.find({ key: 'sunset' })).toBeUndefined()
//   expect(await ui.find({ key: 'likes' })).toBeDefined()

test('VS Code gets the theme without the art', ...)
// $.ui.mount({ ...PANE, surface: 'vscode' })
//   expect(await ui.find({ key: 'sunset' })).toBeUndefined()
//   expect(await ui.find({ type: 'Text', text: /主題：合成器浪潮/ })).toBeDefined()
```

- [ ] **Step 3: 跑測試，確認失敗**

Run: `npm run test:mod`
Expected: 新的測試 FAIL。

- [ ] **Step 4: 實作**

- `spectrum.tsx` 的 state 要存 `peaks`。
- `register.tsx`：`showsArt = 'Client' in $.ui.resolve(e) && e.props.scroll.bodyRows - theme.rowsWithArt >= 5`。
  - `showsArt` 是 false 時，`frame.art` 全部是 `null`。
  - 是 true 時，三個欄位都組好：`vinyl` 是 `<Client key="vinyl" module="./art/vinyl.tsx" .../>`，大小用 `VINYL_SIZE`，模組 Task 5 才建；這個 task 先放 `null`，Task 5 再補。
- 合成器浪潮的 `rowsWithArt` 是 16。

- [ ] **Step 5: 跑測試，確認通過**

Run: `npm run test:mod`
Expected: 全部 PASS。

- [ ] **Step 6: Commit**

```bash
git add hooks/art/ hooks/register.tsx hooks/register.test.tsx
git commit -m "Animate the synthwave sunset and spectrum while a song plays"
```

---

### Task 5: 黑膠唱片行主題

**Files:**
- Create: `hooks/themes/record-shop.tsx`
- Create: `hooks/art/vinyl.tsx`
- Modify: `hooks/themes/index.ts`（`record-shop` 指向新主題）
- Modify: `hooks/register.tsx`（`frame.art.vinyl`）
- Test: `hooks/register.test.tsx`

**Interfaces:**
- Consumes: Task 2 的 `vinylFrame`、`coverPattern`、`cellsOf`、`VINYL_SIZE`、`COVER_SIZE`；Task 3 的 `Theme` 合約；Task 4 的 `animate`、`ArtProps`。
- Produces: `recordShop: Theme`，`rowsWithArt` 是 13。

- [ ] **Step 1: 寫會失敗的測試**

這些測試都用 `stored: { 'theme-1': 'record-shop' }`：

```ts
test('the record shop keeps every player key', ...)
//   for (const key of ['previous', 'toggle', 'next', 'repeat']) expect(await ui.find({ key })).toBeDefined()
//   playFirstSong 後 expect(await ui.find({ key: 'heart' })).toBeDefined()

test('record shop entries have a cover, a name and an arrow', ...)
//   const likes = await ui.find({ key: 'likes' })
//   expect(likes?.text).toContain('喜歡的歌')
//   expect(likes?.text).toContain('›')
//   expect(JSON.stringify(likes)).toContain('#c2386b')      // 愛心封面的紅底
//   playlistName 改成 '很'.repeat(60)：playlist-0-7 的 text 包含 '…' 和 '›'

test('the record spins only while a song plays', ...)
//   沒放歌：advance(500) 前後的 drawn({ in: 'vinyl' }) 相同
//   播放中：會不同

test('the record shop says when nothing plays and when playback fails', ...)
//   沒放歌：find Text /還沒放歌/
//   三首都播不了（照原本測試的 unplayable 設定）：find Text /連續 3 首播不了/

test('a short pane keeps the record shop player without the record', ...)
//   bodyRows 14：find({ key: 'vinyl' }) 是 undefined，find({ key: 'toggle' }) 有東西
```

- [ ] **Step 2: 跑測試，確認失敗**

Run: `npm run test:mod`
Expected: 新的測試 FAIL。

- [ ] **Step 3: 寫 `vinyl.tsx` 和 `record-shop.tsx`**

照 spec「黑膠唱片行」那一節。
- `top`：有 `frame.art.vinyl` 時，唱片和右邊的資訊並排（`Box` 的 `flexDirection="row"`，右邊寬度是 `columns - 19`）。沒有時，只畫資訊欄：歌名、進度、兩排按鈕。
- 入口列的封面：用 `cellsOf(coverPattern(row.cover))` 畫成 `Text`。卡片裡不能放 `Client`，所以不能用 `Client`。
- 歌曲列只有一列，不放封面。

- [ ] **Step 4: 在 `register.tsx` 補上 `frame.art.vinyl`**

`<Client key="vinyl" module="./art/vinyl.tsx" props={{ isPlaying, seed }} width={18} height={9} />`

- [ ] **Step 5: 跑全部驗證**

Run: `npm run test:mod && npm test && npm run typecheck`
Expected: 全部 PASS。

- [ ] **Step 6: Commit**

```bash
git add hooks/themes/ hooks/art/vinyl.tsx hooks/register.tsx hooks/register.test.tsx
git commit -m "Add the record-shop theme with a spinning record and sleeve covers"
```

---

### Task 6: 在真的 Claude Code 裡看一次

**Files:** 無（有問題才回頭改對應 task 的檔案）

- [ ] **Step 1: 裝本機版的 mod**

在這個 worktree 執行 `claude --plugin-dir .`（或專案慣用的本機安裝方式），輸入 `/sv`。

- [ ] **Step 2: 逐項看**

1. 打開時是合成器浪潮，夕陽在動，游標停在「喜歡的歌」，那一列有漸層。
2. 放一首歌，頻譜在跳；按空白鍵暫停，夕陽、網格、頻譜都停。
3. 按 `t` 換成黑膠唱片行：唱片在轉；暫停後唱臂抬起、唱片停下。
4. `j`、`k`、`l`、`h`、`r`、`/`、`Tab`、`b` 都跟以前一樣。
5. 再開一個 Claude Code 視窗執行 `/sv`，換主題，兩秒內另一個視窗也跟著換。

- [ ] **Step 3: 有問題就修，修完重跑 Task 5 Step 5 的驗證，再 commit**
