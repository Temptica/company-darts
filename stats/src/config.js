// Loads .env (no dependency) and exposes settings.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function loadDotEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
    if (!m || line.trim().startsWith('#')) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (!(m[1] in process.env)) process.env[m[1]] = v;
  }
}
loadDotEnv(path.join(ROOT, '.env'));

const env = (k, d) => process.env[k] ?? d;

export const config = {
  username: env('AUTODARTS_USERNAME'),
  password: env('AUTODARTS_PASSWORD'),
  boardId: env('AUTODARTS_BOARD_ID'),
  // Same endpoints and client the Autodarts web app (play.autodarts.com) uses since its move to .com.
  clientId: env('AUTODARTS_CLIENT_ID', 'autodarts-play'),
  authUrl: env('AUTODARTS_AUTH_URL', 'https://api.autodarts.com/auth/v1'), // + /login, /refresh
  apiUrl: env('AUTODARTS_API_URL', 'https://api.autodarts.com'),
  wsUrl: env('AUTODARTS_WS_URL', 'https://play.ws.autodarts.com/ms/v0'), // + /tickets, then wss …/subscribe?code=
  pollMinutes: Number(env('POLL_MINUTES', '15')),
  autoUpdateMinutes: Number(env('AUTO_UPDATE_MINUTES', '10')), // 0 = off; see src/selfupdate.js
  dataDir: path.resolve(ROOT, env('DATA_DIR', 'data')),
  siteDir: path.resolve(ROOT, env('SITE_DIR', 'site')),
  playersFile: path.resolve(ROOT, env('PLAYERS_FILE', 'players.json')),
};

export function requireCredentials() {
  const missing = ['username', 'password', 'boardId'].filter((k) => !config[k]);
  if (missing.length) {
    console.error(`Missing settings in .env: ${missing.map((k) => ({ username: 'AUTODARTS_USERNAME', password: 'AUTODARTS_PASSWORD', boardId: 'AUTODARTS_BOARD_ID' })[k]).join(', ')}`);
    process.exit(1);
  }
}
