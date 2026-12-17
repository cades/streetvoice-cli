import { spawn, spawnSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

// --remote-debugging-pipe: requests go to fd 3, replies come from fd 4, each ended by a NUL.
function connect(chrome) {
  const waiting = new Map();
  let nextId = 1;
  let buffered = '';
  chrome.stdio[3].on('error', () => {});
  chrome.stdio[4].setEncoding('utf8').on('data', chunk => {
    const messages = (buffered + chunk).split('\0');
    buffered = messages.pop();
    for (const message of messages) {
      const { id, result } = JSON.parse(message);
      waiting.get(id)?.(result ?? {});
      waiting.delete(id);
    }
  });
  return (method, params = {}) => new Promise(resolve => {
    const id = nextId++;
    waiting.set(id, resolve);
    chrome.stdio[3].write(`${JSON.stringify({ id, method, params })}\0`);
  });
}

async function isSignedIn(origin, cookie) {
  const response = await fetch(`${origin}/api/v5/user/me/`, { headers: { Cookie: cookie } }).catch(() => null);
  return response?.ok ?? false;
}

async function findSessionCookie(origin, cookies) {
  const { hostname } = new URL(origin);
  const pairs = cookies
    .filter(({ domain }) => hostname === domain.replace(/^\./, ''))
    .map(({ name, value }) => `${name}=${value}`);
  if (pairs.length === 0 || !(await isSignedIn(origin, pairs.join('; ')))) return null;
  for (const pair of pairs) {
    if (await isSignedIn(origin, pair)) return pair;
  }
  return pairs.join('; ');
}

function saveToKeychain(service, cookie) {
  // `security -i` reads the command from stdin, which keeps the secret out of `ps`.
  const { status } = spawnSync('security', ['-i'], {
    input: `add-generic-password -U -s ${service} -a session -w "${encodeURIComponent(cookie)}"\n`
  });
  if (status !== 0) throw new Error('存不進鑰匙圈');
}

export async function login({ origin, service, signal, chromeFlags = [] }) {
  const profile = await mkdtemp(join(tmpdir(), 'streetvoice-login-'));
  const chrome = spawn(CHROME, [
    `--user-data-dir=${profile}`,
    '--remote-debugging-pipe',
    '--no-first-run',
    '--no-default-browser-check',
    ...chromeFlags,
    `${origin}/accounts/login/`
  ], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });

  signal?.addEventListener('abort', () => chrome.kill());

  let failure = null;
  const closed = new Promise(resolve => {
    chrome.once('exit', resolve);
    chrome.once('error', error => {
      failure = error.code === 'ENOENT' ? new Error('找不到 Google Chrome') : error;
      resolve();
    });
  });

  try {
    const send = connect(chrome);
    while (true) {
      const reply = await Promise.race([send('Storage.getCookies'), closed.then(() => null)]);
      if (reply === null) throw failure ?? new Error('視窗關掉了，還沒登入');
      const cookie = await findSessionCookie(origin, reply.cookies ?? []);
      if (cookie) {
        saveToKeychain(service, cookie);
        return;
      }
      await Promise.race([sleep(2000), closed]);
    }
  } finally {
    chrome.kill();
    await closed;
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}
