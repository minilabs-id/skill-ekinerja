// Pembungkus agent-browser untuk eKinerja — tanpa dependensi npm.
// Env: EKINERJA_AB (path binary), EKINERJA_SESSION (default 'ekinerja'), EKINERJA_STATE (file state login).
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

// Cari binary agent-browser: env -> cache npx (Windows/Linux/macOS) -> PATH (where/which) -> nama saja.
function findBin() {
  const env = process.env.EKINERJA_AB;
  if (env && fs.existsSync(env)) return env;
  const win = process.platform === 'win32';
  const binName = win ? 'agent-browser.cmd' : 'agent-browser';
  // kandidat folder cache npx
  const caches = [];
  if (win) {
    const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    caches.push(path.join(local, 'npm-cache', '_npx'));
    if (process.env.APPDATA) caches.push(path.join(process.env.APPDATA, 'npm-cache', '_npx'));
    caches.push(path.join(os.homedir(), 'AppData', 'Local', 'npm-cache', '_npx'));
  } else {
    caches.push(path.join(os.homedir(), '.npm', '_npx'));
    if (process.env.XDG_CACHE_HOME) caches.push(path.join(process.env.XDG_CACHE_HOME, 'npm', '_npx'));
  }
  for (const cache of caches) {
    if (!fs.existsSync(cache)) continue;
    for (const d of fs.readdirSync(cache)) {
      const p = path.join(cache, d, 'node_modules', '.bin', binName);
      if (fs.existsSync(p)) return p;
    }
  }
  try {
    const w = execSync(`${win ? 'where' : 'which'} agent-browser`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
      .split(/\r?\n/).map(s => s.trim()).find(Boolean);
    if (w) return w;
  } catch { /* lanjut fallback */ }
  return 'agent-browser';
}

export const BIN = findBin();
export const SESSION = process.env.EKINERJA_SESSION || 'ekinerja';
export const STATE = process.env.EKINERJA_STATE || '';
export const BASE = (process.env.EKINERJA_BASE || 'https://kinerja.bkn.go.id').replace(/\/+$/, '');

export function ab(...args) {
  const base = [BIN, '--session', SESSION, '--content-boundaries', '--max-output', '40000'];
  if (STATE) base.push('--state', STATE);
  if (process.env.EKINERJA_HEADED === '1' && args[0] === 'open') base.push('--headed');
  const cmd = [...base, ...args].map(a => JSON.stringify(a)).join(' ');
  try {
    return execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 180000 });
  } catch (e) {
    return `ERR: ${e.message}\n${e.stdout || ''}\n${e.stderr || ''}`;
  }
}

export const ev = (js) => ab('eval', js);
export const sleep = (ms) => new Promise(r => setTimeout(r, ms));

export function parseContent(out) {
  const m = String(out || '').match(/--- AGENT_BROWSER_PAGE_CONTENT[^>]*---\n([\s\S]*?)\n--- END_AGENT_BROWSER_PAGE_CONTENT/);
  const s = m ? m[1].trim() : String(out || '').trim();
  if (s.startsWith('ERR:')) return { __err: s };
  try { return JSON.parse(s); } catch {
    try { return JSON.parse(JSON.parse(s)); } catch { return { __raw: s }; }
  }
}

export async function evj(js) { return parseContent(ev(js)); }

export async function waitFor(js, okFn, timeoutMs = 15000, step = 400) {
  const t0 = Date.now(); let last;
  while (Date.now() - t0 < timeoutMs) {
    last = await evj(js);
    if (okFn(last)) return last;
    await sleep(step);
  }
  return last;
}
