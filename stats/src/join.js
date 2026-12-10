// "Join the game" from the site: while a lobby is open on the office board, the laptop publishes it to Firebase
// (/lobby). Anyone on the site can ask to be added by name (/join/<key>); the laptop adds that name to the lobby,
// playing on the office board, through the office account, and answers in /joinResult/<key>.
//
// Autodarts' lobby API isn't documented. The calls follow what community tools use:
//   GET  /bs/v0/boards/<board>            -> somewhere in it: the open lobby's id
//   GET  /gs/v0/lobbies/<id>              -> players, state
//   POST /gs/v0/lobbies/<id>/players      { name, boardId }
// The first responses are saved to data/probe/ (board.json, lobby.json) so field names can be checked on real data.
import fs from 'node:fs';
import path from 'node:path';
import { pick } from './normalize.js';
import { makeResolver } from './stats.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_NAME = 24;
const LOBBY_URL = (id) => `https://play.autodarts.com/lobby/${id}`;

/** Finds an open lobby's id in a board response or websocket message, whatever it's called. */
export function findLobbyId(obj, depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 4) return null;
  for (const k of ['lobbyId', 'lobby_id', 'currentLobbyId', 'activeLobbyId']) {
    if (typeof obj[k] === 'string' && UUID.test(obj[k])) return obj[k];
  }
  if (obj.lobby && typeof obj.lobby === 'object' && typeof obj.lobby.id === 'string' && UUID.test(obj.lobby.id)) return obj.lobby.id;
  if (/lobby/i.test(String(obj.event ?? obj.type ?? '')) && typeof obj.id === 'string' && UUID.test(obj.id)) return obj.id;
  for (const v of Object.values(obj)) {
    if (v && typeof v === 'object') {
      const id = findLobbyId(v, depth + 1);
      if (id) return id;
    }
  }
  return null;
}

/** Is the lobby still waiting for players (not started, finished or closed)? */
export function lobbyOpen(lobby) {
  if (!lobby || typeof lobby !== 'object') return false;
  if (pick(lobby, 'matchId', 'match.id')) return false;
  if (lobby.finished === true || lobby.isActive === false || lobby.active === false) return false;
  const state = String(pick(lobby, 'state', 'status') ?? '').toLowerCase();
  return !['started', 'running', 'playing', 'finished', 'closed', 'cancelled', 'canceled', 'deleted'].includes(state);
}

export const lobbyPlayers = (lobby) => (Array.isArray(lobby?.players) ? lobby.players : [])
  .map((p) => ({ name: String(pick(p, 'name', 'user.name', 'displayName') ?? '').trim(), userId: pick(p, 'userId', 'user.id') ?? null }))
  .filter((p) => p.name);

export const lobbyMax = (lobby) => Number(pick(lobby, 'maxPlayers', 'settings.maxPlayers') ?? 8) || 8;

/** Name as typed on the site → name for the board, or null when it isn't usable. */
export function cleanName(name) {
  const s = String(name ?? '').normalize('NFC').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim();
  return s && s.length <= MAX_NAME ? s : null;
}

/** What to do with one join request: { add: name } or { ok|error: message }. */
export function decideJoin(req, lobbyId, lobby) {
  const name = cleanName(req?.name);
  if (!name) return { error: `Use a name of 1–${MAX_NAME} characters.` };
  if (!lobbyId || req.lobbyId !== lobbyId || !lobbyOpen(lobby)) return { error: 'That game has already started or closed.' };
  const players = lobbyPlayers(lobby);
  if (players.some((p) => p.name.toLowerCase() === name.toLowerCase())) return { ok: `${name} is already in the game.` };
  if (players.length >= lobbyMax(lobby)) return { error: 'The game is full.' };
  return { add: name };
}

export class JoinService {
  constructor({ client, db, boardId, playersFile, dataDir, log, boardSeconds = 10, lobbySeconds = 4, queueSeconds = 2 }) {
    Object.assign(this, { client, db, boardId, log, boardSeconds, lobbySeconds, queueSeconds });
    const cfg = fs.existsSync(playersFile) ? JSON.parse(fs.readFileSync(playersFile, 'utf8')) : {};
    const resolve = makeResolver([], cfg);
    this.resolveName = (p) => resolve(p).name; // same privacy rules as the live scoreboard
    this.probeDir = path.join(dataDir, 'probe');
    this.saved = new Set();
    this.lobbyId = null;
    this.lobby = null;
    this.published = null;
    this.publishedAt = 0;
    this.handled = 0;
    this.busy = false;
    this.timers = [];
  }

  stop() {
    this.timers.forEach(clearInterval);
    this.timers = [];
  }

  #save(name, data) {
    if (this.saved.has(name)) return;
    this.saved.add(name);
    try { fs.mkdirSync(this.probeDir, { recursive: true }); fs.writeFileSync(path.join(this.probeDir, name), JSON.stringify(data, null, 1)); } catch { /* not important */ }
  }

  start() {
    this.db.remove('join').catch(() => {});
    this.db.remove('joinResult').catch(() => {});
    this.#publish(null);
    const every = (s, fn) => this.timers.push(setInterval(() => fn().catch((e) => this.log(`join: ${e.message}`)), s * 1000));
    every(this.boardSeconds, () => this.#pollBoard());
    every(this.lobbySeconds, () => this.#pollLobby());
    every(this.queueSeconds, () => this.#pollQueue());
    this.#pollBoard().catch((e) => this.log(`join: ${e.message}`));
  }

  /** Board websocket messages may mention the lobby too (call from the collector's message handler). */
  seen(msg) {
    const id = findLobbyId(msg);
    if (id && id !== this.lobbyId) this.#setLobby(id);
  }

  #setLobby(id) {
    if (id === this.lobbyId) return;
    this.lobbyId = id;
    this.lobby = null;
    this.handled = 0;
    if (id) {
      this.log(`join: lobby ${id} is open on the board`);
      this.#pollLobby().catch((e) => this.log(`join: ${e.message}`));
    } else {
      this.#publish(null);
      this.db.remove('joinResult').catch(() => {});
    }
  }

  async #pollBoard() {
    const board = await this.client.getBoard(this.boardId);
    this.#save('board.json', board);
    const id = findLobbyId(board);
    if (id) this.#setLobby(id);
    else if (this.lobbyId && this.lobby && !lobbyOpen(this.lobby)) this.#setLobby(null);
  }

  async #pollLobby() {
    if (!this.lobbyId) return;
    let lobby;
    try {
      lobby = await this.client.getLobby(this.lobbyId);
    } catch (e) {
      if (e.status === 404 || e.status === 410) { this.#setLobby(null); return; }
      throw e;
    }
    this.#save('lobby.json', lobby);
    this.lobby = lobby;
    if (!lobbyOpen(lobby)) { this.#setLobby(null); return; }
    this.#publish({
      id: this.lobbyId,
      url: LOBBY_URL(this.lobbyId),
      variant: pick(lobby, 'variant', 'settings.variant') ?? null,
      max: lobbyMax(lobby),
      players: lobbyPlayers(lobby).map((p) => this.resolveName(p)),
    });
  }

  /** Writes /lobby when it changed, and at least every minute so the site can tell a stale one. */
  #publish(value) {
    const key = JSON.stringify(value);
    if (key === this.published && (value === null || Date.now() - this.publishedAt < 60_000)) return;
    this.published = key;
    this.publishedAt = Date.now();
    this.db.put('lobby', value && { ...value, updatedAt: { '.sv': 'timestamp' } }).catch((e) => this.log(`join: ${e.message}`));
  }

  async #pollQueue() {
    if (this.busy) return;
    this.busy = true;
    try {
      const queue = await this.db.get('join');
      for (const [key, req] of Object.entries(queue ?? {})) {
        // One at a time, and a cap per lobby so a prank can't flood the board.
        const d = this.handled >= 20 ? { error: 'Too many join requests for this game.' } : decideJoin(req, this.lobbyId, this.lobby);
        let result;
        if (d.add) {
          this.handled++;
          try {
            await this.client.addLobbyPlayer(this.lobbyId, d.add, this.boardId);
            this.log(`join: added "${d.add}" to lobby ${this.lobbyId}`);
            result = { ok: true, message: `${d.add} is in! Look at the board.` };
            await this.#pollLobby().catch(() => {});
          } catch (e) {
            this.log(`join: could not add "${d.add}": ${e.message}`);
            result = { ok: false, message: 'Autodarts refused it. Add the name on the board instead.' };
          }
        } else {
          result = { ok: !!d.ok, message: d.ok ?? d.error };
        }
        await this.db.put(`joinResult/${key}`, { ...result, at: { '.sv': 'timestamp' } });
        await this.db.remove(`join/${key}`);
      }
    } finally {
      this.busy = false;
    }
  }

}
