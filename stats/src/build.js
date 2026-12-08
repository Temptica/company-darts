// Builds site/stats.json from data/matches/*.json and players.json.
// Usage: npm run build [-- dataDir]
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { loadAllMatches } from './store.js';
import { normalizeMatch } from './normalize.js';
import { computeStats } from './stats.js';

const dataDir = process.argv[2] ? path.resolve(process.argv[2]) : config.dataDir;
const players = fs.existsSync(config.playersFile) ? JSON.parse(fs.readFileSync(config.playersFile, 'utf8')) : {};

// Tournaments: one JSON file each in tournaments/ (files starting with _ are examples and are skipped).
const tDir = path.join(path.dirname(config.playersFile), 'tournaments');
const tournamentList = fs.existsSync(tDir) ? fs.readdirSync(tDir).filter((f) => f.endsWith('.json') && !f.startsWith('_')).map((f) => {
  try {
    return { id: path.basename(f, '.json'), ...JSON.parse(fs.readFileSync(path.join(tDir, f), 'utf8')) };
  } catch (e) {
    console.warn(`Skipping tournaments/${f}: ${e.message}`);
    return null;
  }
}).filter(Boolean) : [];

const normalized = [];
for (const raw of loadAllMatches(dataDir)) {
  try {
    normalized.push(normalizeMatch(raw));
  } catch (e) {
    console.warn(`Could not normalize match ${raw?.match?.id ?? raw?.id}: ${e.message}`);
  }
}

const stats = computeStats(normalized, { ...players, tournaments: tournamentList });
// The site listens to this database for live scores (see LIVE.md). Public: it's in every visitor's browser anyway.
if (process.env.FIREBASE_DB_URL) stats.live = { url: process.env.FIREBASE_DB_URL.replace(/\/$/, '') };
fs.mkdirSync(config.siteDir, { recursive: true });
fs.writeFileSync(path.join(config.siteDir, 'stats.json'), JSON.stringify(stats));
console.log(`stats.json: ${stats.totals.matches} matches, ${stats.totals.players} players (from ${dataDir})`);
