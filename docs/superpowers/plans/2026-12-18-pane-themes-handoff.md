# 交接：/sv 面板主題

開 PR 前刪掉這個檔案。

## 狀態（2026-12-18）

- 設計已經跟使用者確認：`docs/superpowers/specs/2026-12-18-pane-themes-design.md`，樣式圖在同一個資料夾。
- 實作計畫寫好了：`docs/superpowers/plans/2026-12-18-pane-themes.md`，共 6 個 task，還沒開始做。
- 分支是 `worktree-pane-themes`，worktree 在 `.claude/worktrees/pane-themes`，已經推到 origin。

## 接手時要知道的

- 這個 worktree 的 `node_modules` 是一個 symlink，指向主 checkout 的 `node_modules`（`ln -s ../../../node_modules node_modules`），沒有進版控。換新的 worktree 要再建一次。
- 起點三個驗證都過：`npm run test:mod`（18 個）、`npm test`（37 個，會連街聲網站）、`npm run typecheck`。
- Claude Code mod 的型別檔（`.claude-plugin/types/claude-code/index.d.ts`）這個 worktree 還沒產生。要查 API，可以看 `.claude/worktrees/mod-shortcuts/.claude-plugin/types/claude-code/index.d.ts`。那份大約 26,000 行，用 grep 查，不要整份讀。
- 還沒驗證、計畫裡排了驗證步驟的事：
  - `Client` surface module 能不能 import 別的檔案（Task 4 Step 1）。
  - `mock.store` 改了值之後，同一個測試裡讀不讀得到（Task 1 跨視窗同步的測試）。
- 使用者全域規則：commit message、PR 描述不要用 A、B、C 這種選項代號，要寫主題名稱；做完要跑 code review（最多兩輪）再開 PR；完成時用 terminal-notifier 和 pushover 通知。

## 下一步

照計畫的 Task 1 開始做。執行方式等使用者選：subagent 每個 task 都有獨立的人 review，或在同一個 session 自己做完、最後再 review 一次。
