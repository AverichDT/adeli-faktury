#!/usr/bin/env node
/**
 * Publishes the app to GitHub Pages.
 *
 * Builds with `VITE_BASE=/<repository>/`, adds the SPA fallback (`404.html`)
 * and pushes the result as an orphan commit to the `gh-pages` branch. GitHub
 * Pages is configured to "Deploy from a branch": gh-pages / (root).
 *
 * Usage: npm run deploy:pages
 * Requires push access to `origin` (e.g. `gh auth login` or a git credential helper).
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');

function git(args, { cwd = root, env = process.env } = {}) {
  return execFileSync('git', args, {
    cwd,
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  }).trim();
}

const remoteUrl = git(['remote', 'get-url', 'origin']);
const repository = remoteUrl.replace(/\.git$/, '').split(/[/:]/).pop();
if (!repository) throw new Error('Nepodařilo se zjistit název repozitáře z remote origin.');
const base = `/${repository}/`;

console.log(`Stavím aplikaci pro GitHub Pages (base ${base})…`);
const buildEnv = { ...process.env, VITE_BASE: base };
if (process.env.npm_execpath) {
  // Spawn npm through node (avoids cmd.exe quoting and .cmd spawn issues on Windows).
  execFileSync(process.execPath, [process.env.npm_execpath, 'run', 'build'], {
    cwd: root,
    stdio: 'inherit',
    env: buildEnv,
  });
} else {
  execFileSync('npm', ['run', 'build'], {
    cwd: root,
    stdio: 'inherit',
    env: buildEnv,
    shell: process.platform === 'win32',
  });
}

// GitHub Pages has no SPA fallback: serve index.html for unknown paths via 404.html.
copyFileSync(path.join(dist, 'index.html'), path.join(dist, '404.html'));
writeFileSync(path.join(dist, '.nojekyll'), '');

const tempDir = mkdtempSync(path.join(os.tmpdir(), 'adeli-faktury-pages-'));
const env = { ...process.env, GIT_INDEX_FILE: path.join(tempDir, 'index') };
try {
  git(['--work-tree=.', 'add', '-A', '-f', '.'], { cwd: dist, env });
  const tree = git(['write-tree'], { env });
  const commit = git(['commit-tree', tree, '-m', 'Deploy to GitHub Pages'], { env });
  git(['-c', 'http.postBuffer=524288000', 'push', 'origin', `${commit}:refs/heads/gh-pages`, '--force'], { env });
  console.log(`\nHotovo – větev gh-pages byla aktualizována (${commit.slice(0, 7)}).`);
  console.log('GitHub Pages obvykle nasadí novou verzi během chvíle.');
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}
