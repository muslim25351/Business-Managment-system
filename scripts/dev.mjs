/**
 * Starts the API (server/) and the web app (client/) in one terminal with
 * prefixed output. Ctrl+C stops both.
 *
 *   npm run dev
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const apps = [
  { name: 'api', dir: 'server', color: 36 },
  { name: 'web', dir: 'client', color: 35 },
];

for (const app of apps) {
  if (!existsSync(`${root}/${app.dir}/node_modules`)) {
    console.error(`${app.dir}/node_modules is missing. Run "npm run install:all" first.`);
    process.exit(1);
  }
}
if (!existsSync(`${root}/server/.env`)) {
  console.error('server/.env is missing. Copy server/.env.example to server/.env and fill it in.');
  process.exit(1);
}

let stopping = false;
const children = apps.map((app) => {
  const child = spawn('npm', ['run', 'dev'], {
    cwd: `${root}/${app.dir}`,
    shell: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    // Own process group on macOS/Linux so the whole tree can be stopped together
    detached: process.platform !== 'win32',
  });
  const tag = `\x1b[${app.color}m[${app.name}]\x1b[0m`;
  const relay = (chunk) => {
    for (const line of chunk.toString().split(/\r?\n/)) if (line.trim()) console.log(`${tag} ${line}`);
  };
  child.stdout.on('data', relay);
  child.stderr.on('data', relay);
  child.on('exit', (code) => {
    if (stopping) return;
    console.log(`${tag} exited with code ${code}; stopping the other process`);
    stop(code ?? 1);
  });
  return child;
});

function stop(code = 0) {
  stopping = true;
  for (const child of children) {
    if (child.exitCode !== null) continue;
    // On Windows the shell's children (tsx, vite) must be killed as a tree
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else {
      try {
        process.kill(-child.pid, 'SIGTERM');
      } catch {
        child.kill('SIGTERM');
      }
    }
  }
  process.exit(code);
}

process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
