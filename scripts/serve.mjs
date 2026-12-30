#!/usr/bin/env node
/**
 * Lokální server pro aplikaci Faktury.
 *
 * Slouží pouze statické soubory ze složky dist/ na adrese 127.0.0.1:47821.
 * Data faktur jsou uložená v prohlížeči (IndexedDB) – server nic neukládá.
 *
 * Použití:
 *   node scripts/serve.mjs                 spustí server a otevře prohlížeč
 *   node scripts/serve.mjs --no-open       spustí server bez otevírání prohlížeče
 *   node scripts/serve.mjs --port 47822    jiný port (používá se v testech)
 *   node scripts/serve.mjs --ensure-build  před spuštěním ověří / sestaví dist/
 */
import { createServer } from 'node:http';
import { createReadStream, existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SCRIPT_DIR, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const ASSETS_DIR = path.join(DIST_DIR, 'assets');
const INDEX_PATH = path.join(DIST_DIR, 'index.html');

const HOST = '127.0.0.1';
const DEFAULT_PORT = 47821;
const APP_ID = 'adeli-faktury';
const HEALTH_PATH = '/__adeli/health';

function readAppVersion() {
  try {
    const pkg = JSON.parse(readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));
    return typeof pkg.version === 'string' ? pkg.version : '0.0.0';
  } catch {
    return '0.0.0';
  }
}

const APP_VERSION = readAppVersion();

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.pdf': 'application/pdf',
  '.wasm': 'application/wasm',
  '.map': 'application/json; charset=utf-8',
};

/* ------------------------------------------------------------------ */
/* CLI                                                                 */
/* ------------------------------------------------------------------ */

function fail(message) {
  console.error(`Chyba: ${message}`);
  process.exit(1);
}

function parsePort(raw) {
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > 65535) {
    fail(`Neplatné číslo portu: ${raw ?? '(prázdné)'}. Zadejte celé číslo od 1 do 65535.`);
  }
  return value;
}

function parseArgs(argv) {
  const options = { port: DEFAULT_PORT, noOpen: false, ensureBuild: false, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--no-open') options.noOpen = true;
    else if (arg === '--ensure-build') options.ensureBuild = true;
    else if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--port' || arg === '-p') options.port = parsePort(argv[++i]);
    else if (arg.startsWith('--port=')) options.port = parsePort(arg.slice('--port='.length));
    else fail(`Neznámý parametr: ${arg}. Použijte --help pro nápovědu.`);
  }
  return options;
}

function printHelp() {
  console.log(
    [
      'Faktury – lokální server aplikace',
      '',
      'Použití: node scripts/serve.mjs [volby]',
      '',
      '  --port <číslo>     port serveru (výchozí 47821)',
      '  --no-open          neotevírat po spuštění prohlížeč',
      '  --ensure-build     před spuštěním ověřit a případně sestavit dist/',
      '  --help             zobrazit tuto nápovědu',
    ].join('\n'),
  );
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function baseUrl(port) {
  return `http://${HOST}:${port}`;
}

/** True when another instance of this app answers on the given port. */
async function probeApp(port) {
  try {
    const response = await fetch(`${baseUrl(port)}${HEALTH_PATH}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(1500),
    });
    if (!response.ok) return false;
    const data = await response.json();
    return Boolean(data && data.app === APP_ID);
  } catch {
    return false;
  }
}

function openBrowser(url) {
  let command;
  let args;
  if (process.platform === 'win32') {
    command = process.env.ComSpec || 'cmd.exe';
    args = ['/c', 'start', '', url];
  } else if (process.platform === 'darwin') {
    command = 'open';
    args = [url];
  } else {
    command = 'xdg-open';
    args = [url];
  }
  try {
    const child = spawn(command, args, {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.on('error', () => {
      console.error(`Prohlížeč se nepodařilo otevřít automaticky. Otevřete adresu ${url} ručně.`);
    });
    child.unref();
  } catch {
    console.error(`Prohlížeč se nepodařilo otevřít automaticky. Otevřete adresu ${url} ručně.`);
  }
}

function announceAlreadyRunning(port) {
  const url = baseUrl(port);
  console.log(`Aplikace Faktury už běží na adrese ${url}.`);
  console.log('Otevírám ji v prohlížeči – tuto aplikaci není potřeba spouštět dvakrát.');
  return url;
}

/* ------------------------------------------------------------------ */
/* Optional fresh build (--ensure-build)                               */
/* ------------------------------------------------------------------ */

function newestMtimeMs(target) {
  let stats;
  try {
    stats = statSync(target);
  } catch {
    return 0;
  }
  if (stats.isFile()) return stats.mtimeMs;
  if (!stats.isDirectory()) return 0;
  let newest = 0;
  for (const entry of readdirSync(target)) {
    const candidate = newestMtimeMs(path.join(target, entry));
    if (candidate > newest) newest = candidate;
  }
  return newest;
}

function ensureFreshBuild() {
  let indexMtime;
  try {
    indexMtime = statSync(INDEX_PATH).mtimeMs;
  } catch {
    indexMtime = 0;
  }

  const watched = ['src', 'public', 'index.html', 'package.json', 'package-lock.json', 'vite.config.ts', 'tsconfig.json']
    .map((entry) => path.join(ROOT_DIR, entry))
    .filter((entry) => existsSync(entry));
  const newestSource = watched.reduce((newest, entry) => Math.max(newest, newestMtimeMs(entry)), 0);

  if (indexMtime > 0 && newestSource <= indexMtime) return;

  console.log(
    indexMtime > 0
      ? 'Zdrojové soubory se změnily – sestavuji aplikaci…'
      : 'Sestavuji aplikaci… První spuštění může trvat několik desítek sekund.',
  );
  const result =
    process.platform === 'win32'
      ? spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', 'npm run build'], {
          cwd: ROOT_DIR,
          stdio: 'inherit',
        })
      : spawnSync('npm', ['run', 'build'], { cwd: ROOT_DIR, stdio: 'inherit' });

  if (result.error || result.status !== 0) {
    console.error('');
    console.error('Aplikaci se nepodařilo sestavit. Zkontrolujte výstup výše a spusťte start.cmd znovu.');
    console.error('Pokud problém trvá, můžete zkusit příkaz "npm install" a potom "npm run build".');
    process.exit(1);
  }
  console.log('Aplikace je sestavená.');
}

/* ------------------------------------------------------------------ */
/* Static file serving                                                 */
/* ------------------------------------------------------------------ */

function sendText(res, status, text, extraHeaders = {}) {
  const body = Buffer.from(text, 'utf8');
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  });
  res.end(body);
}

async function serveFile(req, res, filePath, fileStat) {
  const ext = path.extname(filePath).toLowerCase();
  const isIndex = filePath === INDEX_PATH;
  const isHashedAsset = filePath.startsWith(ASSETS_DIR + path.sep);
  const headers = {
    'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream',
    'Content-Length': fileStat.size,
    'Cache-Control': isIndex ? 'no-cache' : isHashedAsset ? 'public, max-age=31536000, immutable' : 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  };

  if (req.method === 'HEAD') {
    res.writeHead(200, headers);
    res.end();
    return;
  }

  res.writeHead(200, headers);
  await new Promise((resolve) => {
    const stream = createReadStream(filePath);
    stream.on('error', () => {
      res.destroy();
      resolve();
    });
    stream.on('end', resolve);
    res.on('close', () => {
      stream.destroy();
      resolve();
    });
    stream.pipe(res);
  });
}

async function handleRequest(req, res) {
  let requestUrl;
  try {
    requestUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
  } catch {
    sendText(res, 400, 'Neplatný požadavek.');
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendText(res, 405, 'Metoda není povolena.', { Allow: 'GET, HEAD' });
    return;
  }

  if (requestUrl.pathname === HEALTH_PATH) {
    const body = Buffer.from(
      JSON.stringify({ app: APP_ID, version: APP_VERSION, pid: process.pid, port: activePort }),
      'utf8',
    );
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': body.length,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(req.method === 'HEAD' ? undefined : body);
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(requestUrl.pathname);
  } catch {
    sendText(res, 400, 'Neplatný požadavek.');
    return;
  }
  if (pathname.includes('\0') || pathname.includes('\\')) {
    sendText(res, 400, 'Neplatný požadavek.');
    return;
  }

  const relative = pathname.replace(/^\/+/, '') || 'index.html';
  const resolved = path.resolve(DIST_DIR, relative);
  if (resolved !== DIST_DIR && !resolved.startsWith(DIST_DIR + path.sep)) {
    sendText(res, 403, 'Přístup zamítnut.');
    return;
  }

  let fileStat;
  try {
    fileStat = await stat(resolved);
  } catch {
    fileStat = null;
  }

  if (fileStat && fileStat.isFile()) {
    await serveFile(req, res, resolved, fileStat);
    return;
  }

  // SPA fallback: paths without a file extension are handled by the client router.
  if (path.extname(pathname) === '') {
    try {
      const indexStat = await stat(INDEX_PATH);
      await serveFile(req, res, INDEX_PATH, indexStat);
      return;
    } catch {
      sendText(res, 500, 'Chybí soubor dist/index.html. Spusťte start.cmd nebo příkaz npm run build.');
      return;
    }
  }

  sendText(res, 404, 'Soubor nebyl nalezen.');
}

/* ------------------------------------------------------------------ */
/* Main                                                                */
/* ------------------------------------------------------------------ */

const options = parseArgs(process.argv.slice(2));
if (options.help) {
  printHelp();
  process.exit(0);
}

const port = options.port;
const url = baseUrl(port);
let activePort = port;

if (options.ensureBuild) {
  if (await probeApp(port)) {
    announceAlreadyRunning(port);
    if (!options.noOpen) openBrowser(url);
    process.exit(0);
  }
  ensureFreshBuild();
}

if (!existsSync(INDEX_PATH)) {
  fail(
    'Aplikace ještě není sestavená (chybí dist/index.html). Spusťte start.cmd, nebo příkaz "npm run build".',
  );
}

const server = createServer((req, res) => {
  handleRequest(req, res).catch((error) => {
    console.error('Chyba při obsluze požadavku:', error);
    if (!res.headersSent) sendText(res, 500, 'Interní chyba serveru.');
    else res.destroy();
  });
});

server.once('error', async (error) => {
  if (error && error.code === 'EADDRINUSE') {
    if (await probeApp(port)) {
      announceAlreadyRunning(port);
      if (!options.noOpen) openBrowser(url);
      process.exit(0);
    }
    console.error(`Chyba: Port ${port} už používá jiný program, ne aplikace Faktury.`);
    console.error('Aplikaci nelze spustit, dokud bude port obsazený.');
    console.error('Zavřete prosím program, který port používá (například jiný webový server), a spusťte start.cmd znovu.');
    console.error('Data faktur uložená v prohlížeči tím nebudou dotčena.');
    process.exit(1);
  }
  if (error && error.code === 'EACCES') {
    console.error(`Chyba: K portu ${port} se nepodařilo připojit (přístup odepřen).`);
    console.error('Zkuste počítač restartovat, případně spusťte start.cmd znovu jako správce.');
    process.exit(1);
  }
  console.error(`Chyba: Server se nepodařilo spustit: ${error?.message ?? 'neznámá chyba'}`);
  process.exit(1);
});

server.listen(port, HOST, () => {
  activePort = port;
  console.log('');
  console.log('  Faktury – lokální aplikace je spuštěná');
  console.log(`  Adresa: ${url}`);
  console.log('');
  console.log('  Data jsou uložená jen ve vašem prohlížeči (IndexedDB).');
  console.log('  Toto okno nechte otevřené. Aplikaci ukončíte klávesami Ctrl+C');
  console.log('  nebo zavřením tohoto okna. Při dalším spuštění start.cmd');
  console.log('  najdete všechny faktury, studenty i odběratele na stejném místě.');
  console.log('');
  if (!options.noOpen) {
    openBrowser(url);
    console.log('  Otevírám aplikaci v prohlížeči…');
    console.log('');
  }
});

let shuttingDown = false;
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log('\nAplikace Faktury byla ukončena. Data zůstávají uložená v prohlížeči.');
  server.close(() => process.exit(0));
  if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
  setTimeout(() => process.exit(0), 1000).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
