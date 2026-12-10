# Live scores on the site (Firebase)

GitHub Pages can only serve files; it can't push updates to visitors. So the laptop writes each turn to a free
**Firebase Realtime Database**, and the site listens to it. Visitors then see a live scoreboard on Home within about a
second, and the "Watch live" button turns red ("LIVE now") while a match is on.

- Only the laptop can write (it signs in as one Firebase user); anyone can read `/live`, the same as the public site.
- The laptop only *sends* data; nothing on the laptop is reachable from the internet.
- Names follow the same rules as the stats: hidden players show as "Anonymous", people without an account as "Visitor".
- The free plan (Spark) is plenty for one board; there's nothing to pay and no card needed.

## One-time setup (about 10 minutes)

1. Go to <https://console.firebase.google.com> and sign in with a Google account (ideally a shared/office one).
   **Create a project**, e.g. `teal-darts-live`. Google Analytics isn't needed.
2. **Build → Realtime Database → Create database.** Location: *Belgium (europe-west1)*. Start in **locked mode**.
   Copy the database URL shown at the top of the *Data* tab, e.g.
   `https://teal-darts-live-default-rtdb.europe-west1.firebasedatabase.app`.
3. **Build → Authentication → Get started → Sign-in method → Email/Password → Enable** (only the first switch).
   Then **Users → Add user**: any e-mail-like name (it isn't used for mail, e.g. `laptop@teal-darts.invalid`) and a long
   password. Copy the **User UID** from the list.
4. **Realtime Database → Rules**, replace everything with this (put your UID in), and **Publish**:

   ```json
   {
     "rules": {
       ".read": false,
       ".write": false,
       "live": {
         ".read": true,
         ".write": "auth != null && auth.uid === 'PASTE-THE-UID-HERE'"
       },
       "lobby": {
         ".read": true,
         ".write": "auth != null && auth.uid === 'PASTE-THE-UID-HERE'"
       },
       "joinResult": {
         ".read": true,
         ".write": "auth != null && auth.uid === 'PASTE-THE-UID-HERE'"
       },
       "join": {
         ".read": "auth != null && auth.uid === 'PASTE-THE-UID-HERE'",
         ".write": "auth != null && auth.uid === 'PASTE-THE-UID-HERE'",
         "$req": {
           ".write": "!data.exists() && newData.exists() && root.child('lobby/id').exists()",
           ".validate": "newData.hasChildren(['name', 'lobbyId', 'at']) && newData.child('name').isString() && newData.child('name').val().length >= 1 && newData.child('name').val().length <= 24 && newData.child('lobbyId').val() === root.child('lobby/id').val() && newData.child('at').val() === now",
           "$other": { ".validate": "$other === 'name' || $other === 'lobbyId' || $other === 'at'" }
         }
       }
     }
   }
   ```

5. **Project settings** (gear icon) → **General** → copy the **Web API key**. If it's empty, click the `</>` icon
   under "Your apps" to add a web app (any name, no hosting), and the key appears.
6. On the laptop, add to `/opt/company-darts/stats/.env`:

   ```bash
   FIREBASE_DB_URL=https://teal-darts-live-default-rtdb.europe-west1.firebasedatabase.app
   FIREBASE_API_KEY=AIza...
   FIREBASE_EMAIL=laptop@teal-darts.invalid
   FIREBASE_PASSWORD=the-long-password
   ```

7. Restart the collector: `sudo systemctl restart teal-darts-collector`, and check the log:
   `journalctl -u teal-darts-collector -f` should say **`live: connected to Firebase`**.
   The collector republishes the site on startup, so the site now knows where to listen.

Start a game: the scoreboard should appear on the site's Home page.

## Join a game from the site

While a game is waiting on the board (a lobby is open), Home shows **"A game is waiting on the board"**, and
`#/join` (the **🎯 Join a game** button in the header) shows the same thing in big. Anyone types a name and taps **Join**;
the laptop adds that name to the lobby, playing on the office board, with the office account. People who want the
match on their own Autodarts account use the **Join with your account** link instead (Autodarts' own lobby page).

Tip: print a QR code of `https://<your-pages-site>/#/join` and stick it next to the board.

- It uses the same Firebase setup. Already set up live scores before this existed? Replace the rules with the
  ones in step 4 (they add `lobby`, `join` and `joinResult`; put your UID in all of them) and **Publish**.
- Anyone can *ask*, but only while a game is open, only for that game, with a name of 1–24 characters. The laptop
  adds at most 20 names per game and skips names already in it. A silly name can be removed on the board.
- Names follow the same rules as the stats: people not in `players.json` show as "Visitor" in the list on the site.
- To turn only this off: add `JOIN=off` to `.env` and restart the collector.

**Not tested against Autodarts yet.** Autodarts doesn't document lobbies. The laptop looks for the open lobby in
`GET /bs/v0/boards/<board>` (every 10 s) and in the board's websocket messages, reads it with `GET /gs/v0/lobbies/<id>`
and adds names with `POST /gs/v0/lobbies/<id>/players` (what community tools use). The first answers are saved to
`data/probe/board.json` and `data/probe/lobby.json`. If the join card never shows while a game is open, or joining
says "Autodarts refused it", check `journalctl -u teal-darts-collector` for `join:` lines and share those two files
privately so `src/join.js` can be adjusted.

## If something's off

- `live: Firebase sign-in failed … INVALID_LOGIN_CREDENTIALS`: e-mail/password in `.env` don't match the user from step 3.
- `live: Firebase write failed (HTTP 401) … Permission denied`: the UID in the rules (step 4) isn't the laptop user's UID.
- The scoreboard shows but scores or names look wrong: Autodarts' live messages aren't documented. The laptop keeps the
  last raw message in `data/probe/live-state.json`; share it privately and `src/live.js` (`liveFromState`) can be adjusted.
- To turn live scores off: remove the `FIREBASE_*` lines from `.env` and restart the collector.
