// Live scores: the collector turns each Autodarts match-state message into a small "live" object and writes it
// to a Firebase Realtime Database. The site (static, on GitHub Pages) listens to that database directly.
// Off unless FIREBASE_* is set in .env. See LIVE.md for the Firebase setup.
//
// Only the laptop can write: it signs in as one Firebase user (email/password) and the database rules
// allow writes from that user's UID only. Anyone can read /live (it's the same data the public site shows).
import fs from 'node:fs';
import path from 'node:path';
import { pick, dartFromRaw, gameType } from './normalize.js';
import { segName, makeResolver } from './stats.js';
import { FirebaseDb } from './firebase.js';

/** Autodarts match state → what the site shows. Names go through the same privacy rules as the stats. */
export function liveFromState(state, resolveName) {
  const players = (state.players ?? []).map((p, i) => ({
    name: resolveName({ name: String(pick(p, 'name', 'user.name', 'displayName') ?? `Player ${i + 1}`).trim(), userId: pick(p, 'userId', 'user.id') ?? null }),
  }));
  const variant = String(pick(state, 'variant', 'settings.variant', 'gameMode') ?? 'X01');
  const type = gameType(variant);
  const scoreArr = pick(state, 'gameScores') ?? [];
  const legsArr = (pick(state, 'scores') ?? []).map((s) => (typeof s === 'object' ? s : { legs: s }));
  players.forEach((p, i) => {
    p.score = Array.isArray(scoreArr) && scoreArr[i] != null ? Number(scoreArr[i]) : null;
    p.legs = legsArr[i]?.legs ?? null;
    p.sets = legsArr[i]?.sets ?? null;
    const avg = pick(state, `stats.${i}.legStats.average`, `stats.${i}.matchStats.average`);
    p.avg = avg != null && Number.isFinite(Number(avg)) ? Math.round(Number(avg) * 100) / 100 : null;
  });
  const turns = pick(state, 'turns') ?? [];
  const last = Array.isArray(turns) && turns.length ? turns[turns.length - 1] : null;
  const current = Number(pick(state, 'player') ?? -1);
  const winner = Number(pick(state, 'winner') ?? -1);
  const finished = state.finished === true || winner >= 0;
  return {
    id: state.id ?? null,
    variant: type === 'x01' ? String(pick(state, 'settings.baseScore') ?? variant) : variant,
    type,
    round: pick(state, 'round') ?? null,
    leg: pick(state, 'leg') ?? null,
    current: finished ? -1 : current,
    winner: finished ? winner : -1,
    status: finished ? 'finished' : 'playing',
    players,
    lastTurn: last ? {
      player: (() => { const p = pick(last, 'playerId', 'player', 'playerIndex'); const idx = (state.players ?? []).findIndex((x) => x.id === p); return idx >= 0 ? idx : Number.isInteger(p) ? p : null; })(),
      darts: (last.throws ?? last.darts ?? []).map(dartFromRaw).map(segName),
      points: pick(last, 'points') ?? null,
    } : null,
    updatedAt: new Date().toISOString(),
  };
}

export class LivePublisher {
  constructor({ db, playersFile, dataDir, log }) {
    Object.assign(this, { db, log });
    this.pending = null;
    this.timer = null;
    this.lastId = null;
    const cfg = fs.existsSync(playersFile) ? JSON.parse(fs.readFileSync(playersFile, 'utf8')) : {};
    // No match history here: unknown names without an account are shown as "Visitor", like one-off guests.
    const resolve = makeResolver([], cfg);
    this.resolveName = (p) => resolve(p).name;
    this.sampleFile = path.join(dataDir, 'probe', 'live-state.json');
  }

  static fromEnv(env, extra) {
    const db = FirebaseDb.fromEnv(env);
    return db ? new LivePublisher({ db, ...extra }) : null;
  }

  write(value) {
    return this.db.put('live', value);
  }

  /** Called for every match-state message; writes at most every 300 ms (the latest state wins). */
  update(state) {
    if (!state?.players) return;
    if (state.id && state.id !== this.lastId) {
      this.lastId = state.id;
      // Keep one raw state per match so the live view can be checked against real data (stays on the laptop).
      try { fs.mkdirSync(path.dirname(this.sampleFile), { recursive: true }); fs.writeFileSync(this.sampleFile, JSON.stringify(state, null, 1)); } catch { /* not important */ }
    }
    this.pending = liveFromState(state, this.resolveName);
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      const v = this.pending;
      this.pending = null;
      this.write(v).catch((e) => this.log(`live: ${e.message}`));
    }, 300);
  }

  /** On startup: clear whatever was left from before a restart. */
  clear() {
    return this.write(null).then(() => this.log('live: connected to Firebase')).catch((e) => this.log(`live: ${e.message}`));
  }
}
