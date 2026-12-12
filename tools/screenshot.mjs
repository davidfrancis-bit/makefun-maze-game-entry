// Capture the entry screenshots with headless Chrome and compress to JPEG.
// Usage: node tools/screenshot.mjs   (CHROME_BIN overrides the browser path)
import { createServer } from 'node:http';
import { readFileSync, existsSync, readdirSync, statSync, rmSync } from 'node:fs';
import { execFileSync, spawn } from 'node:child_process';

// Async spawn: the static server lives in this process, so a blocking
// exec would starve it and the page would never load.
function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(cmd + ' exited ' + code + '\n' + err.slice(-800)))));
  });
}
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const shots = JSON.parse(readFileSync(join(root, 'shots.json'), 'utf8'));

function findChrome() {
  if (process.env.CHROME_BIN) return process.env.CHROME_BIN;
  const cache = join(homedir(), '.cache', 'ms-playwright');
  if (existsSync(cache)) {
    for (const dir of readdirSync(cache).sort().reverse()) {
      const shell = join(cache, dir, 'chrome-headless-shell-linux64', 'chrome-headless-shell');
      if (existsSync(shell)) return shell;
      const full = join(cache, dir, 'chrome-linux64', 'chrome');
      if (existsSync(full)) return full;
    }
  }
  return 'chromium';
}

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = createServer((req, res) => {
  const path = join(root, 'game', req.url.split('?')[0] === '/' ? 'index.html' : req.url.split('?')[0]);
  try {
    res.writeHead(200, { 'content-type': MIME[extname(path)] || 'application/octet-stream' });
    res.end(readFileSync(path));
  } catch {
    res.writeHead(404);
    res.end('not found');
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const chrome = findChrome();
console.log('browser:', chrome, 'port:', port);

for (const shot of shots) {
  const png = join(root, 'screenshots', shot.name.replace(/\.jpg$/, '.png'));
  const jpg = join(root, 'screenshots', shot.name);
  await run(chrome, [
    '--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
    '--user-data-dir=/tmp/descent-chrome-profile',
    '--window-size=1280,800', '--virtual-time-budget=4000', '--timeout=20000',
    '--screenshot=' + png,
    'http://127.0.0.1:' + port + '/index.html' + shot.query,
  ]);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', png, '-q:v', '5', jpg]);
  rmSync(png);
  console.log(shot.name, statSync(jpg).size, 'bytes');
}
server.close();
