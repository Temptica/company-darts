// Step 1: check the API with the real office account before trusting the collector.
// - logs in
// - saves the latest match history page + one full match to data/probe/
// - logs every websocket message to data/probe/ws-log.jsonl until you press Ctrl+C
//   (play a short game meanwhile)
import fs from 'node:fs';
import path from 'node:path';
import { config, requireCredentials } from './config.js';
import { AutodartsClient, extractMatchList } from './autodarts.js';

requireCredentials();
const out = path.join(config.dataDir, 'probe');
fs.mkdirSync(out, { recursive: true });
const save = (name, obj) => {
  fs.writeFileSync(path.join(out, name), JSON.stringify(obj, null, 2));
  console.log(`  saved data/probe/${name}`);
};

const client = new AutodartsClient();

console.log('1. Login...');
await client.login();
console.log('  OK, got a token');

console.log('2. Match history...');
try {
  const list = await client.listMatches(0, 10);
  save('history.json', list);
  const first = extractMatchList(list)[0];
  if (first?.id) {
    console.log(`3. Full match ${first.id}...`);
    save('match.json', await client.getMatch(first.id));
    try { save('match-stats.json', await client.getMatchStats(first.id)); } catch (e) { console.log(`  stats: ${e.message}`); }
  } else {
    console.log('  no matches in history (yet)');
  }
} catch (e) {
  console.log(`  history failed: ${e.message}`);
}

console.log(`4. Listening on board ${config.boardId}. Play a short game now; Ctrl+C to stop.`);
const logFile = path.join(out, 'ws-log.jsonl');
await client.subscribe(config.boardId, (msg) => {
  fs.appendFileSync(logFile, JSON.stringify({ at: new Date().toISOString(), msg }) + '\n');
  console.log(`  [${msg.channel}] ${msg.topic ?? ''} ${msg.data?.event ?? ''}`);
}, (code) => {
  console.log(`  websocket closed (${code})`);
  process.exit(0);
});
