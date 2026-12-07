// Imports past matches still visible in the office account's history.
// Usage: npm run backfill [-- maxPages]
import { config, requireCredentials } from './config.js';
import { AutodartsClient, extractMatchList } from './autodarts.js';
import { fetchAndStore } from './store.js';

requireCredentials();
const client = new AutodartsClient();
const maxPages = Number(process.argv[2] ?? 20);
let stored = 0;

for (let page = 0; page < maxPages; page++) {
  const list = extractMatchList(await client.listMatches(page, 25));
  if (!list.length) break;
  for (const m of list) {
    if (!m.id) continue;
    try {
      if (await fetchAndStore(client, m.id, { retries: 2, delayMs: 2000 })) {
        stored++;
        console.log(`stored ${m.id}`);
      }
    } catch (e) {
      console.log(`skip ${m.id}: ${e.message}`);
    }
  }
}
console.log(`Done, ${stored} new matches in ${config.dataDir}`);
