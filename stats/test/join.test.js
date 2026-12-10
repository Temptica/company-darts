import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findLobbyId, lobbyOpen, cleanName, decideJoin, JoinService } from '../src/join.js';

const LOBBY = '0190a1bf-cc07-7ba0-965c-c4b68bfd13f9';
const BOARD = '3ef8d26a-5855-4726-8cec-e5782310ca8e';

test('finds the lobby id under the usual names', () => {
  assert.equal(findLobbyId({ id: BOARD, lobbyId: LOBBY }), LOBBY);
  assert.equal(findLobbyId({ state: { lobby: { id: LOBBY } } }), LOBBY);
  assert.equal(findLobbyId({ event: 'lobby-created', id: LOBBY }), LOBBY);
  assert.equal(findLobbyId({ event: 'start', id: LOBBY }), null); // a match id, not a lobby
  assert.equal(findLobbyId({ lobbyId: 'not-a-uuid' }), null);
  assert.equal(findLobbyId(null), null);
});

test('lobby is open until a match starts or it closes', () => {
  assert.equal(lobbyOpen({ id: LOBBY, players: [] }), true);
  assert.equal(lobbyOpen({ id: LOBBY, matchId: 'x' }), false);
  assert.equal(lobbyOpen({ id: LOBBY, state: 'started' }), false);
  assert.equal(lobbyOpen({ id: LOBBY, isActive: false }), false);
  assert.equal(lobbyOpen(null), false);
});

test('names are cleaned and limited', () => {
  assert.equal(cleanName('  Jan   VH '), 'Jan VH');
  assert.equal(cleanName('<b>x</b>'), 'bx/b');
  assert.equal(cleanName(''), null);
  assert.equal(cleanName('x'.repeat(25)), null);
});

test('join decisions', () => {
  const lobby = { players: [{ name: 'Kenneth' }, { name: 'Ann' }] };
  assert.deepEqual(decideJoin({ name: 'Bob', lobbyId: LOBBY }, LOBBY, lobby), { add: 'Bob' });
  assert.ok(decideJoin({ name: 'ann', lobbyId: LOBBY }, LOBBY, lobby).ok);
  assert.ok(decideJoin({ name: 'Bob', lobbyId: 'old' }, LOBBY, lobby).error);
  assert.ok(decideJoin({ name: 'Bob', lobbyId: LOBBY }, LOBBY, { ...lobby, matchId: 'm' }).error);
  assert.ok(decideJoin({ name: 'Bob', lobbyId: LOBBY }, LOBBY, { players: lobby.players, maxPlayers: 2 }).error);
  assert.ok(decideJoin({ name: ' ', lobbyId: LOBBY }, LOBBY, lobby).error);
});

test('service: finds the lobby, publishes it, adds a requested name, answers', async () => {
  const lobby = { id: LOBBY, players: [{ name: 'Teal' }] };
  const added = [];
  const client = {
    getBoard: async () => ({ id: BOARD, lobbyId: LOBBY }),
    getLobby: async () => structuredClone(lobby),
    addLobbyPlayer: async (id, name, board) => { added.push([id, name, board]); lobby.players.push({ name }); },
  };
  const tree = { join: { k1: { name: 'Bob', lobbyId: LOBBY, at: 1 } } };
  const db = {
    get: async (p) => structuredClone(p.split('/').reduce((o, k) => o?.[k], tree) ?? null),
    put: async (p, v) => { const ks = p.split('/'); const last = ks.pop(); let o = tree; for (const k of ks) o = o[k] ??= {}; o[last] = v; },
    remove: async (p) => { const ks = p.split('/'); const last = ks.pop(); const o = ks.reduce((x, k) => x?.[k], tree); if (o) delete o[last]; },
  };
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'join-'));
  const svc = new JoinService({ client, db, boardId: BOARD, playersFile: path.join(dataDir, 'none.json'), dataDir, log: () => {}, boardSeconds: 3600, lobbySeconds: 3600, queueSeconds: 0.05 });
  svc.start();
  delete tree.join; // start() clears old requests; put one back as a visitor would
  tree.join = { k1: { name: 'Bob', lobbyId: LOBBY, at: 1 } };
  for (let i = 0; i < 40 && !tree.joinResult?.k1; i++) await new Promise((r) => setTimeout(r, 25));
  assert.deepEqual(added, [[LOBBY, 'Bob', BOARD]]);
  assert.equal(tree.joinResult.k1.ok, true);
  assert.equal(tree.join.k1, undefined);
  assert.equal(tree.lobby.id, LOBBY);
  assert.deepEqual(tree.lobby.players, ['Visitor', 'Visitor']); // names without a players.json entry stay anonymous
  assert.ok(fs.existsSync(path.join(dataDir, 'probe', 'board.json')));
  svc.stop();
});
