// Long-running collector: listens to the office board for finished matches, stores them,
// and republishes the site right after each new match.
// Safety net: every POLL_MINUTES it also checks match history so nothing is missed
// (e.g. laptop offline, websocket dropped mid-match).
import { spawn } from 'node:child_process';
import { config, requireCredentials, ROOT } from './config.js';
import { AutodartsClient, subscribeMatch, extractMatchList } from './autodarts.js';
import { fetchAndStore, hasMatch } from './store.js';
import { startAutoUpdate } from './selfupdate.js';
import { LivePublisher } from './live.js';
import { JoinService } from './join.js';

requireCredentials();
const client = new AutodartsClient();
const log = (...a) => console.log(new Date().toISOString(), ...a);
// Live scores to Firebase, when FIREBASE_* is set in .env (see LIVE.md).
const live = LivePublisher.fromEnv(process.env, { playersFile: config.playersFile, dataDir: config.dataDir, log });
// "Join the game" from the site (needs Firebase too; JOIN=off turns it off). See LIVE.md.
const join = live && process.env.JOIN !== 'off'
  ? new JoinService({ client, db: live.db, boardId: config.boardId, playersFile: config.playersFile, dataDir: config.dataDir, log })
  : null;

// ---- publishing: one run at a time; matches stored during a run trigger one more run.
let publishing = false;
let publishAgain = false;
let retryTimer = null;

function publish() {
  if (!process.env.PAGES_REPO) {
    log('PAGES_REPO not set, skipping publish');
    return;
  }
  if (publishing) { publishAgain = true; return; }
  publishing = true;
  clearTimeout(retryTimer);
  const child = spawn('bash', ['publish.sh'], { cwd: ROOT, stdio: 'inherit' });
  child.on('exit', (code) => {
    publishing = false;
    if (code !== 0) {
      log(`publish failed (exit ${code}), retrying in 5 minutes`);
      retryTimer = setTimeout(publish, 5 * 60 * 1000);
    } else if (publishAgain) {
      publishAgain = false;
      publish();
    }
  });
}

async function store(id, reason) {
  if (!id || hasMatch(id)) return;
  try {
    if (await fetchAndStore(client, id)) {
      log(`stored match ${id} (${reason})`);
      publish();
    }
  } catch (e) {
    log(`could not fetch match ${id}: ${e.message}`);
  }
}

function handle(msg, ws) {
  const { channel, data } = msg ?? {};
  if (!data) return;
  if (channel === 'autodarts.boards') {
    join?.seen(data);
    // Board events: a match starts/finishes on this board.
    if (data.event === 'start' && data.id) {
      log(`match started ${data.id}`);
      subscribeMatch(ws, data.id);
    }
    if (data.event === 'finish' && data.id) store(data.id, 'board finish event');
  } else if (channel === 'autodarts.matches') {
    live?.update(data);
    // Match state: finished flag or a winner means the match is over.
    if (data.id && (data.finished === true || (data.winner ?? -1) >= 0)) store(data.id, 'match state');
  }
}

async function connect(attempt = 0) {
  try {
    await client.subscribe(config.boardId, handle, (code) => {
      log(`websocket closed (${code}), reconnecting`);
      setTimeout(() => connect(0), 5000);
    });
    log(`subscribed to board ${config.boardId}`);
  } catch (e) {
    const wait = Math.min(300, 5 * 2 ** attempt);
    log(`connect failed: ${e.message}; retry in ${wait}s`);
    setTimeout(() => connect(attempt + 1), wait * 1000);
  }
}

async function poll() {
  try {
    const list = extractMatchList(await client.listMatches(0, 25));
    for (const m of list) {
      const boardOk = !m.boardId && !m.board ? true
        : [m.boardId, m.board?.id, ...(m.players ?? []).map((p) => p.boardId)].includes(config.boardId);
      if (m.id && boardOk && (m.finishedAt || m.finished_at || m.finished)) await store(m.id, 'history poll');
    }
  } catch (e) {
    log(`history poll failed: ${e.message}`);
  }
}

live?.clear();
join?.start();
connect();
poll();
publish(); // catch up on anything stored while the service was down (no-op if unchanged)
setInterval(poll, config.pollMinutes * 60 * 1000);
startAutoUpdate({ minutes: config.autoUpdateMinutes, log, isBusy: () => publishing });
