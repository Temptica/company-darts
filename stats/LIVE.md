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

## If something's off

- `live: Firebase sign-in failed … INVALID_LOGIN_CREDENTIALS`: e-mail/password in `.env` don't match the user from step 3.
- `live: Firebase write failed (HTTP 401) … Permission denied`: the UID in the rules (step 4) isn't the laptop user's UID.
- The scoreboard shows but scores or names look wrong: Autodarts' live messages aren't documented. The laptop keeps the
  last raw message in `data/probe/live-state.json`; share it privately and `src/live.js` (`liveFromState`) can be adjusted.
- To turn live scores off: remove the `FIREBASE_*` lines from `.env` and restart the collector.
