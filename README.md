<h1 align="center">
  <img src="https://raw.githubusercontent.com/cades/streetvoice-player/master/docs/hero.svg" alt="StreetVoice Player" width="100%">
</h1>

<p align="center">
  <b>在終端機或 Claude Code 裡聽 <a href="https://streetvoice.com">StreetVoice 街聲</a></b><br>
  非官方的播放器
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/streetvoice-cli"><img src="https://img.shields.io/npm/v/streetvoice-cli?style=for-the-badge&color=c2386b&labelColor=12142b" alt="npm 版本"></a>
  <img src="https://img.shields.io/badge/Node.js-18%2B-2ec4b6?style=for-the-badge&labelColor=12142b" alt="Node.js 18 以上">
  <img src="https://img.shields.io/badge/Claude%20Code-mod-ff7a45?style=for-the-badge&labelColor=12142b" alt="Claude Code mod">
  <img src="https://img.shields.io/npm/l/streetvoice-cli?style=for-the-badge&color=7a2e7e&labelColor=12142b" alt="授權">
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/cades/streetvoice-player/master/docs/demo.svg" alt="示範：選榜單、播放、換曲風、搜尋茄子蛋、打開官方歌單" width="774">
</p>

## 可以做什麼

| 分頁 | 內容 |
| --- | --- |
| **我的** | 收藏的歌單、自己建立的歌單、喜歡的歌 |
| **榜單** | 即時排行，可以選搖滾、民謠、嘻哈、都會、電子、探索 |
| **搜尋** | 找歌名或歌手 |
| **歌單** | 街聲精選的歌單 |
| **歌詞** | 換歌時跟著換 |

播完自動接下一首，播不了的歌會跳過。按 `h` 就能喜歡正在播的歌。

不登入也能聽，只有「我的」和喜歡需要登入。

## 安裝

兩種都要先裝 [VLC](https://www.videolan.org/)，macOS 可以用 `brew install --cask vlc`。

### 終端機

需要 Node.js 18 以上。

```sh
npm install -g streetvoice-cli
streetvoice-cli
```

### Claude Code

在 Claude Code 裡輸入：

```
/plugin install streetvoice --marketplace cades/streetvoice-player
```

裝好後輸入 `/sv`，播放器會開在側邊面板。

更新到最新版，在終端機執行：

```sh
claude plugin marketplace update streetvoice-player
claude plugin update streetvoice@streetvoice-player
```

同時開好幾個 Claude Code，用的是同一個播放器：在哪個視窗按都一樣，關掉正在放歌的視窗，另一個開過 `/sv` 的視窗會接著放。全部關掉再開，會停在上次聽到的地方。

## 登入

在「我的」選「登入街聲」，會跳出一個全新的 Chrome 視窗，照平常的方式登入，登入好它會自己關掉。

密碼不會經過這個程式。只有街聲的登入憑證會存進 macOS 鑰匙圈（項目名稱 `streetvoice-mod`），終端機和 Claude Code 共用，登入一次就好。

登入目前只支援 macOS，需要 Google Chrome。在 Claude Code 登入還需要 Node.js 18 以上。

## 按鍵

| 按鍵 | 終端機 | Claude Code 面板 |
| --- | --- | --- |
| `1` 到 `5` | 我的、榜單、搜尋、歌單、歌詞 | 一樣 |
| 上下鍵、Enter | 選歌、播放 | 一樣 |
| `j` `k` `l` | 上一首、暫停或繼續、下一首 | 一樣 |
| `h` | 喜歡或取消喜歡 | 一樣 |
| `r` | 循環：關、全部、單首 | 一樣 |
| `b`、Backspace | 從歌單返回 | 一樣 |
| Esc | 從歌單返回，或取消搜尋 | 回到輸入框 |
| 空白鍵 | 暫停或繼續 | 一樣 |
| 左右鍵 | 倒退、快轉 15 秒 | 一樣 |
| `/` | 搜尋 | 一樣 |
| Tab、Shift+Tab | 在榜單換曲風 | 一樣，其他頁是換按鈕 |
| PageUp、PageDown、Home、End | 快速捲動 | 一樣 |
| `q` | 離開（Ctrl+C 也可以） | 關掉面板，音樂照放 |
| `t` | | 換主題：合成器浪潮、黑膠唱片行 |

## 指令

| 終端機 | Claude Code | 做什麼 |
| --- | --- | --- |
| `streetvoice-cli` | `/sv` | 打開播放器 |
| `streetvoice-cli 茄子蛋` | `/sv 茄子蛋` | 直接搜尋 |
| `streetvoice-cli logout` | `/sv logout` | 登出，刪掉鑰匙圈裡的登入憑證 |
| | `/sv pause`、`/sv next`、`/sv prev` | 暫停或繼續、下一首、上一首 |
| | `/sv like`、`/sv repeat` | 喜歡或取消喜歡、切換循環 |
| | `/sv theme` | 換到下一個主題 |

## 限制

- 用的是街聲網站自己的接口，不是公開 API，街聲改版就可能失效。
- 關掉終端機，或關掉所有開過 `/sv` 的 Claude Code，音樂就停。
- 終端機和 Claude Code 的播放器不會同步，同時放會兩首一起響。
- 一個清單最多列 500 首。
- 只能聽，不能下載。

## 開發

需要 Node.js 22.18 以上。

```sh
npm install
npm start              # 執行終端機播放器
npm test               # 會連街聲的網站
npm run test:mod       # 測試 Claude Code 面板，需要裝 Claude Code
npm run typecheck
```

| 資料夾 | 內容 |
| --- | --- |
| `core/` | 共用的部分：街聲接口、VLC、播放佇列、帳號 |
| `cli/` | 終端機畫面 |
| `hooks/`、`types/`、`.claude-plugin/` | Claude Code 面板 |
| `login/` | 登入視窗 |

`core/` 不直接用 Claude Code 或 Node.js 的功能，需要的能力由 `core/host.ts` 的 `Host` 傳入。

`claude plugin test` 會執行所有 `*.test.ts`，所以終端機這邊的測試要取名 `*.test.js`。

## 授權

MIT
