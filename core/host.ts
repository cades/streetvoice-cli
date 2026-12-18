import type { Shared } from './shared-player.ts'
import type { Heart, Player, Repeat, Screen, ThemeId } from './types.ts'

export type Cell<T> = {
  read: () => Promise<T>
  update: (change: (now: T) => T) => Promise<unknown>
}

/** A value that every session sees. `update` is one step for all of them, and resolves to the value it leaves. */
export type SharedCell<T> = {
  read: () => Promise<T>
  update: (change: (now: T) => T) => Promise<T>
}

export type HttpRequest = { method: string; headers: Record<string, string>; body?: string }
export type HttpResponse = { status: number; ok: boolean; text: string }

export type RunningProgram = {
  /** Ends when the program does, and fails when the session that started it is closing. */
  output: AsyncIterable<string>
  send: (text: string) => Promise<unknown>
}

/** What the shared code needs from whatever it runs in: a Claude Code mod or a Node.js process. */
export type Host = {
  state: {
    screen: Cell<Screen>
    player: Cell<Player>
    repeat: Cell<Repeat>
    heart: Cell<Heart | null>
    theme: Cell<ThemeId>
  }
  shared: SharedCell<Shared>
  /** Must not follow redirects. */
  fetch: (url: string, request: HttpRequest) => Promise<HttpResponse>
  run: (argv: string[]) => Promise<{ exitCode: number; stdout: string }>
  /** Rejects when the program cannot be started. */
  open: (argv: string[]) => Promise<RunningProgram>
  /** Runs login/cli.mjs, which stays open until the person has signed in. */
  openSignInWindow: () => Promise<{ exitCode: number | null; stderr: string }>
  every: (milliseconds: number, task: () => void) => { cancel: () => void }
  toast: (text: string) => void
  log: (text: string) => void
  showNowPlaying: (text: string | undefined) => void
  onPageLoaded: (screen: Screen) => void | Promise<unknown>
}
