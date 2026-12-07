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

const normalized = [];
for (const raw of loadAllMatches(dataDir)) {
  try {
    normalized.push(normalizeMatch(raw));
  } catch (e) {
    console.warn(`Could not normalize match ${raw?.match?.id ?? raw?.id}: ${e.message}`);
  }
}

const stats = computeStats(normalized, players);
fs.mkdirSync(config.siteDir, { recursive: true });
fs.writeFileSync(path.join(config.siteDir, 'stats.json'), JSON.stringify(stats));
console.log(`stats.json: ${stats.totals.matches} matches, ${stats.totals.players} players (from ${dataDir})`);
