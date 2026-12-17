# StreetVoice CLI player

在終端機或 Claude Code 裡聽 [StreetVoice 街聲](https://streetvoice.com)：你收藏的歌單、喜歡的歌、即時榜單、搜尋、官方歌單和歌詞。一首播完自動接下一首，播不了就跳過。

這個 repo 有兩個播放器，共用 `core/` 的程式：

- **CLI**：在終端機執行 `streetvoice-cli`。
- **Claude Code mod**：在 Claude Code 裡打 `/sv`，開在側邊面板。

## 需要先裝

- [VLC](https://www.videolan.org/)：macOS 可用 `brew install --cask vlc`
- Node.js 18 以上
- 登入才需要：macOS 和 Google Chrome

## CLI

```sh
npm install -g streetvoice-cli
streetvoice-cli
```

| 輸入 | 做什麼 |
| --- | --- |
| `streetvoice-cli` | 打開播放器 |
| `streetvoice-cli 茄子蛋` | 打開播放器，直接搜尋 |
| `streetvoice-cli logout` | 登出，刪掉鑰匙圈裡的登入憑證 |

| 按鍵 | 做什麼 |
| --- | --- |
| `1`–`5` | 我的、榜單、搜尋、歌單、歌詞 |
| 上下鍵、PageUp／PageDown、Home／End | 選歌，或捲動歌詞 |
| Enter | 播放，或打開歌單 |
| `b`、Backspace、Esc | 從歌單返回 |
| `j`、`k`（或空白鍵）、`l` | 上一首、暫停或繼續、下一首 |
| 左右鍵 | 倒退、快轉 15 秒 |
| `h` | 喜歡或取消喜歡正在播的歌 |
| `r` | 切換循環：關、全部、單首 |
| Tab、Shift+Tab | 在榜單換曲風 |
| `/` | 搜尋；Esc 取消 |
| `q`、Ctrl+C | 離開 |

## Claude Code mod

```sh
git clone https://github.com/cades/streetvoice-cli.git
ln -s "$PWD/streetvoice-cli" ~/.claude/skills/streetvoice
```

開一個新對話就能用：

| 輸入 | 做什麼 |
| --- | --- |
| `/sv` | 打開面板 |
| `/sv 茄子蛋` | 搜尋 |
| `/sv pause`、`/sv next`、`/sv prev` | 暫停或繼續、下一首、上一首 |
| `/sv like` | 喜歡或取消喜歡正在播的歌 |
| `/sv repeat` | 切換循環：關、全部、單首 |
| `/sv logout` | 登出，刪掉鑰匙圈裡的登入憑證 |

面板裡：`1`–`5` 換頁，上下鍵選，Enter 播放，`j` `k` `l` 是上一首、暫停、下一首，`h` 是喜歡，`r` 切換循環，Esc 回到輸入框。

## 登入

選「登入街聲」會開一個全新的 Chrome 視窗，在裡面照平常的方式登入。登入後視窗自動關掉，只有街聲的登入憑證會存進 macOS 鑰匙圈（項目名稱 `streetvoice-mod`），密碼不會經過這個程式。CLI 和 mod 用同一筆，登入一次就好。

不登入也能聽榜單、搜尋、官方歌單和看歌詞。

## 限制

- 用的是街聲網站自己的接口，不是公開 API，街聲改版就可能失效。
- 關掉播放器（或 Claude Code），音樂就停。
- 一個清單最多列 500 首。

## 開發

需要 Node.js 22.18 以上，可以直接執行 TypeScript。

```sh
npm install
npm start              # 執行 CLI
npm test               # CLI 和共用程式的測試，會連街聲的網站
npm run test:mod       # mod 的測試，需要 Claude Code
npm run typecheck
npm run build          # 編成 dist/，發佈到 npm 的是這個
```

| 資料夾 | 內容 |
| --- | --- |
| `core/` | 共用：街聲接口、VLC、播放佇列、帳號。不直接用 Claude Code 或 Node.js 的功能，由 `core/host.ts` 的 `Host` 傳入 |
| `cli/` | 終端機畫面 |
| `hooks/`、`types/`、`.claude-plugin/` | Claude Code 的側邊面板 |
| `login/` | 登入視窗 |

`claude plugin test` 會執行所有 `*.test.ts`，所以 CLI 的測試取名 `*.test.js`。
