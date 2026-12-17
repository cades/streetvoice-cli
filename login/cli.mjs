import { login } from './login.mjs';

const stopping = new AbortController();
for (const name of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.once(name, () => stopping.abort());

try {
  await login({ origin: 'https://streetvoice.com', service: 'streetvoice-mod', signal: stopping.signal });
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
process.exit(0);
