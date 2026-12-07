// Raw match storage: data/matches/<id>.json (one file per match, idempotent).
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';

const dir = () => path.join(config.dataDir, 'matches');

export function hasMatch(id) {
  return fs.existsSync(path.join(dir(), `${id}.json`));
}

export function saveMatch(id, raw) {
  fs.mkdirSync(dir(), { recursive: true });
  const file = path.join(dir(), `${id}.json`);
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(raw, null, 1));
  fs.renameSync(tmp, file);
  return file;
}

export function loadAllMatches(dataDir = config.dataDir) {
  const d = path.join(dataDir, 'matches');
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d)
    .filter((f) => f.endsWith('.json'))
    .map((f) => {
      try {
        return JSON.parse(fs.readFileSync(path.join(d, f), 'utf8'));
      } catch (e) {
        console.warn(`Skipping unreadable ${f}: ${e.message}`);
        return null;
      }
    })
    .filter(Boolean);
}

/** Fetches a finished match (+ Autodarts' own stats) and stores it. Retries while analytics catches up. */
export async function fetchAndStore(client, id, { retries = 5, delayMs = 20000 } = {}) {
  if (hasMatch(id)) return false;
  for (let attempt = 1; ; attempt++) {
    try {
      const match = await client.getMatch(id);
      let stats = null;
      try { stats = await client.getMatchStats(id); } catch { /* optional */ }
      saveMatch(id, { fetchedAt: new Date().toISOString(), match, stats });
      return true;
    } catch (e) {
      if (attempt >= retries) throw e;
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}
