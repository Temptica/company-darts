// Minimal client for the (unofficial) Autodarts cloud API.
// Endpoints and message shapes follow what community tools use; run `npm run probe`
// on the real board first to confirm them (see README, "Step 1").
import WebSocket from 'ws';
import { config } from './config.js';

export class AutodartsClient {
  constructor(cfg = config) {
    this.cfg = cfg;
    this.token = null;
    this.refreshToken = null;
    this.expiresAt = 0;
  }

  async #tokenRequest(params) {
    const body = new URLSearchParams({ client_id: this.cfg.clientId, ...params });
    if (this.cfg.clientSecret) body.set('client_secret', this.cfg.clientSecret);
    const res = await fetch(this.cfg.authUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body,
    });
    if (!res.ok) throw new Error(`Login failed (${res.status}): ${await res.text()}`);
    const j = await res.json();
    this.token = j.access_token;
    this.refreshToken = j.refresh_token;
    this.expiresAt = Date.now() + (j.expires_in - 30) * 1000;
  }

  async login() {
    await this.#tokenRequest({ grant_type: 'password', username: this.cfg.username, password: this.cfg.password, scope: 'openid' });
  }

  async accessToken() {
    if (!this.token) await this.login();
    else if (Date.now() > this.expiresAt) {
      try {
        await this.#tokenRequest({ grant_type: 'refresh_token', refresh_token: this.refreshToken });
      } catch {
        await this.login();
      }
    }
    return this.token;
  }

  async get(pathname) {
    const res = await fetch(this.cfg.apiUrl + pathname, {
      headers: { authorization: `Bearer ${await this.accessToken()}` },
    });
    if (!res.ok) {
      const err = new Error(`GET ${pathname} -> ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return res.json();
  }

  /** Full finished match incl. legs/turns/throws (analytics service). */
  getMatch(id) {
    return this.get(`/as/v0/matches/${id}`);
  }

  /** Autodarts' own stats for a match (stored alongside, useful for cross-checking). */
  getMatchStats(id) {
    return this.get(`/as/v0/matches/${id}/stats`);
  }

  /** Page of match history visible to the logged-in account, newest first. */
  listMatches(page = 0, size = 20) {
    return this.get(`/as/v0/matches/filter?size=${size}&page=${page}&sort=-finished_at`);
  }

  /**
   * Opens the event websocket and subscribes to the board.
   * onMessage(msg) gets every parsed message; returns the socket.
   */
  async subscribe(boardId, onMessage, onClose) {
    const ws = new WebSocket(this.cfg.wsUrl, {
      headers: { authorization: `Bearer ${await this.accessToken()}` },
    });
    ws.on('open', () => {
      ws.send(JSON.stringify({ channel: 'autodarts.boards', type: 'subscribe', topic: `${boardId}.matches` }));
    });
    ws.on('message', (buf) => {
      let msg;
      try { msg = JSON.parse(buf.toString()); } catch { return; }
      onMessage(msg, ws);
    });
    ws.on('close', (code) => onClose?.(code));
    ws.on('error', (e) => console.error('[ws] error:', e.message));
    return ws;
  }
}

export function subscribeMatch(ws, matchId) {
  ws.send(JSON.stringify({ channel: 'autodarts.matches', type: 'subscribe', topic: `${matchId}.state` }));
}

/** Pulls the list of matches out of a filter response, whatever its exact wrapper. */
export function extractMatchList(resp) {
  if (Array.isArray(resp)) return resp;
  return resp?.items ?? resp?.matches ?? resp?.data ?? resp?.content ?? [];
}
