// Starts the API (http://localhost:8080) and the Expo app (web on http://localhost:8081;
// press "i"/"a" in its terminal or scan the QR code for a phone).
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';

// The app only sees EXPO_PUBLIC_* variables; pass the ones in the repo-root .env through
// (e.g. EXPO_PUBLIC_GOOGLE_CLIENT_ID), without overriding ones already set.
const env = { ...process.env };
try {
  for (const line of readFileSync(new URL('./.env', import.meta.url), 'utf8').split('\n')) {
    const m = /^\s*(EXPO_PUBLIC_[A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && m[2] && env[m[1]] === undefined) env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
} catch {}

const procs = [
  ['api', ['--filter', '@movee/api', 'run', 'dev']],
  ['mobile', ['--filter', '@movee/mobile', 'run', 'dev']],
].map(([name, args]) => {
  const p = spawn('pnpm', args, { stdio: 'inherit', env });
  p.on('exit', code => {
    console.log(`[${name}] exited with ${code}`);
    for (const q of procs) if (q !== p) q.kill();
    process.exit(code ?? 0);
  });
  return p;
});
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => procs.forEach(p => p.kill(sig)));
