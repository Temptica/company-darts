// Minimal client for the (unofficial) Autodarts cloud API.
// Login and websocket follow what the Autodarts web app (play.autodarts.com) does:
//   POST {authUrl}/login {username, password, client_id} -> access/refresh token
//   POST {wsUrl}/tickets (Bearer) -> { code }, then connect wss://…/subscribe?code=…
// Run `npm run probe` on the real board first to confirm everything (README, "Step 1").
import WebSocket from 'ws';
import { config } from './config.js';

export class AutodartsClient {
  constructor(cfg = config) {
    this.cfg = cfg;
    this.token = null;
    this.refreshToken = null;
    this.expiresAt = 0;
  }

  async #tokenRequest(pathname, body) {
    const url = this.cfg.authUrl + pathname;
    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...body, client_id: this.cfg.clientId }),
      });
    } catch (e) {
      throw new Error(`Could not reach ${url}: ${e.cause?.code ?? e.message}`);
    }
    if (!res.ok) {
      const text = await res.text();
      let reason = text.slice(0, 300);
      try {
        const j = JSON.parse(text);
        reason = j.error?.message ?? j.error_description ?? j.message ?? (typeof j.error === 'string' ? j.error : reason);
      } catch { /* not JSON, e.g. a Cloudflare error page */ }
      throw new Error(`Login failed at ${url} (HTTP ${res.status}): ${reason}`);
    }
    const j = await res.json();
    this.token = j.access_token ?? j.accessToken;
    this.refreshToken = j.refresh_token ?? j.refreshToken ?? this.refreshToken;
    this.expiresAt = Date.now() + (Number(j.expires_in ?? j.expiresIn ?? 300) - 30) * 1000;
    if (!this.token) throw new Error(`Login at ${url} returned no access token (fields: ${Object.keys(j).join(', ')})`);
  }

  async login() {
    await this.#tokenRequest('/login', { username: this.cfg.username, password: this.cfg.password });
  }

  async accessToken() {
    if (!this.token) await this.login();
    else if (Date.now() > this.expiresAt) {
      try {
        await this.#tokenRequest('/refresh', { refresh_token: this.refreshToken });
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

  async post(pathname, body) {
    const res = await fetch(this.cfg.apiUrl + pathname, {
      method: 'POST',
      headers: { authorization: `Bearer ${await this.accessToken()}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    if (!res.ok) {
      const err = new Error(`POST ${pathname} -> ${res.status}: ${text.slice(0, 200)}`);
      err.status = res.status;
      throw err;
    }
    try { return JSON.parse(text); } catch { return null; }
  }

  /** Board details (board service); used to find the lobby that's open on the board. */
  getBoard(boardId) {
    return this.get(`/bs/v0/boards/${boardId}`);
  }

  /** Lobby details incl. its players (game service). */
  getLobby(id) {
    return this.get(`/gs/v0/lobbies/${id}`);
  }

  /** Adds a player by name to a lobby, playing on the given board (what the lobby's "add player" field does). */
  addLobbyPlayer(lobbyId, name, boardId) {
    return this.post(`/gs/v0/lobbies/${lobbyId}/players`, { name, boardId });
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
    const token = await this.accessToken();
    // Like the web app: get a one-time ticket code, then open the socket with it.
    let url = this.cfg.wsUrl.replace(/^http/, 'ws') + '/subscribe';
    const res = await fetch(this.cfg.wsUrl + '/tickets', { method: 'POST', headers: { authorization: `Bearer ${token}` } });
    if (res.ok) {
      const { code } = await res.json();
      if (code) url += `?code=${encodeURIComponent(code)}`;
    } else {
      console.error(`[ws] ticket request failed (HTTP ${res.status}), trying with the token header only`);
    }
    const ws = new WebSocket(url, { headers: { authorization: `Bearer ${token}` } });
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
