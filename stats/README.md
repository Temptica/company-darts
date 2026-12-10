# Teal Darts Stats 🎯

Leaderboard and player stats for the office Autodarts board, published to GitHub Pages.

```
Autodarts cloud ──websocket──> collector (darts laptop, systemd)
                                  │ when a match ends: fetch the full match
                                  ▼
                           data/matches/*.json   (stays on the laptop)
                                  │ right after each new match, the collector runs publish.sh:
                                  ▼
                           site/stats.json ──> gh-pages branch ──> GitHub Pages
```

The site updates **after every finished match**. Nothing runs on a timer. If a publish fails
(for example, no network), the collector retries every 5 minutes until it succeeds.

Each game type has its own leaderboard, Elo rating, records, head-to-head and player stats.
The site opens on **Home**: the latest 3 achievements, recent matches, the top 5 X01 averages and the last 7 days
(matches, legs, players and a pie chart of legs per game type). The **X01**, **Cricket**, **Bermuda** and **Fun**
tabs have the full leaderboards. "All time" / "Last 30 days" switches the period.

Use **Find a player…** in the header to open anyone's page. The **Progression** chart there shows a stat over time
(X01: 3-dart average, first 9, checkout %, rating; Cricket: MPR, triples per round, rating; Bermuda: score, hit %, rating):
a dot per match, a line with the average of the last 10 matches (weighted by darts, so it's a real average),
and a dashed straight trend line with how much it went up or down.

**More on a player's page:** current and longest win streak, unlucky losses (lost with the higher average), collected
achievement badges, and for X01: a **dartboard heatmap** (smooth green → dark red density of every dart's position when Autodarts sends x/y, with a switch to plain dots; otherwise coloured per bed),
**favourite and nemesis double** with hit % per double, **scoring bands** (60+/100+/140+ this month vs. last month),
**checkout % per score left** (2–170) and a **personal bests** timeline. **Compare** (`#/compare`) puts two players side by side, with both dartboards under one Heatmap/Dots switch.

**Home** starts with **This week** (player of the week = biggest X01 rating gain, best average, highest checkout, …).
The **Office** tab has this month's table, **monthly champions** (best X01 average, from 5 matches), **most improved**
(X01 average, last 30 days vs. before), biggest rating gain, **rivalries** (1-on-1 pairs from 3 games), unluckiest
players and **when do we play** (matches per weekday and hour, time zone from `timeZone` in players.json, default Europe/Brussels).

**Match pages**: click any match (recent matches, a player's results, achievements, records, tournament fixtures)
for its stats side by side, rating change, highlights, a throw-by-throw scoresheet per leg and a **View on Autodarts** link to the match on play.autodarts.com. Each match is a small
`matches/<id>.json` built next to `stats.json`, loaded only when the page opens.

**Live scores**: a scoreboard on Home while a match is being played, through a free Firebase database. Setup: [LIVE.md](LIVE.md).

**Join a game**: while a game is waiting on the board, anyone can add their name to it from the site (Home or `#/join`);
the laptop puts it in the lobby on the board. Same Firebase setup, see [LIVE.md](LIVE.md#join-a-game-from-the-site).

**Tournaments** (groups, then knockout) are set up with one JSON file in `tournaments/`; see [tournaments/README.md](tournaments/README.md).

Dart positions: Autodarts' units and orientation aren't documented, so `src/extras.js` calibrates them from the data
(scale from where doubles land, rotation from where 20s land, mirror check with 6).

| Game | Stats |
|---|---|
| **X01** | win %, 3-dart average, first-9 average, checkout % (checkouts ÷ darts thrown with a double finish on), highest checkout, best 501 leg, 180s/140+/100+ |
| **Cricket** | win %, leg %, marks per round (MPR), 5+/7+/9-mark rounds, triples, bull marks, best match MPR |
| **Bermuda** | win %, average and best final score, hit % (darts on the round's target), halvings per game, best round |
| **Cricket, cut-throat** | extra table on the Cricket tab: highest score (most points taken in one leg), average score, points dealt to others |
| **Fun** (all game types) | misses (incl. bounce-outs), miss %, bounce-outs, T1s, classics, double/triple classics, Shanghais, 180s, 100+ checkouts, bull finishes, plus an **achievements feed** |

Other game types (Shanghai, ATC, …) are stored and appear in a player's total match count and the Fun stats, but don't get their own tab.

**Fun definitions**
- **Classic:** S20, S1 and S5 in one turn, in any order. **Double classic:** D20 D1 D5. **Triple classic:** T20 T1 T5.
- **Shanghai:** single, double and treble of the same number in one turn.
- **Miss:** any dart Autodarts records as a miss, including bounce-outs.
- **Achievements:** 180 · 100+ checkout · 170 "Big Fish" · Shanghai checkout · bull finish · Madhouse (D1 finish)
  · nine-darter · Shanghai · double/triple classic · hat trick (3 bulls) · 9-mark cricket round · Bermuda without halving.
  The Fun tab shows the latest 5, with "show more" for up to 100.
- **Cut-throat:** a Cricket game counts as cut-throat when its settings or name contain "cut throat".
  Points are replayed from the darts: extra marks go to every opponent who still has that number open.

All of these are defined in `src/stats.js` (`classicLevel`, `shanghaiNumber`, `matchAchievements`, `cricketPoints`).

**Bermuda rules used:** 12, 13, 14, any double, 15, 16, 17, any triple, 18, 19, 20, 25 (any bull),
bullseye. Hits add their value, and a round without a hit halves the score. If Autodarts includes its
own final scores in the match data, those are used for the score instead. If your Bermuda
setup uses different rounds, change `BERMUDA_TARGETS` in `src/stats.js`.

The pipeline needs Node ≥ 20 and has a single dependency (`ws`).

## Try it locally (no board needed)

```bash
cd stats
npm install
npm run sample            # 200 fake X01/Cricket/Bermuda matches into data-sample/
npm run build -- data-sample
npm run serve             # http://localhost:8080
npm test
```

## Set up on the darts laptop

> **Step-by-step guide with every command, including the GitHub deploy key: [SETUP.md](SETUP.md).**

1. **Install Node 20+.** Ubuntu's own package is often too old, so use NodeSource or `nvm`:
   ```bash
   curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs
   ```
2. **Get the code:** `sudo git clone https://github.com/Temptica/company-darts.git /opt/company-darts && sudo chown -R darts /opt/company-darts` (use the same user as `User=` in the service file). This app is in `/opt/company-darts/stats`. Run `cd /opt/company-darts/stats && npm install`. If you clone somewhere else, adjust `WorkingDirectory` in `deploy/`. All commands below run from the `stats/` folder.
3. **Configure:** `cp .env.example .env` and fill in the office Autodarts login, the board ID and `PAGES_REPO`.
4. **Step 1, check the API first.** The Autodarts API is not officially documented, so check it:
   ```bash
   npm run probe
   ```
   This logs in, saves your match history and one full match to `data/probe/`, and then
   logs every live board event. **Play a short game while it runs**, then press Ctrl+C.
   Check that:
   - `data/probe/match.json` has players, legs/games, turns and throws. `src/normalize.js` reads these.
     If the field names differ, only that file needs changes.
   - `data/probe/ws-log.jsonl` shows a board event when the match starts and finishes. `src/collector.js` reacts to `event: "start" | "finish"`.
   - Also run the probe during a **Cricket** game (including a cut-throat one) and a **Bermuda** game.
     Throw a bounce-out if you can and check how it appears in `match.json`. The code counts any dart
     that mentions "bounce".
   - Check the `variant` name and settings of each game type. Also check whether the
     match has final `scores`.
5. **Import history:** `npm run backfill`
6. **GitHub Pages**
   - Create a repo; this code can live on `main`. Add a **deploy key with write access**
     (Settings → Deploy keys) whose private key is on the laptop (`~/.ssh/`).
   - Run `bash publish.sh` once. That creates the `gh-pages` branch.
   - Repo Settings → Pages → Source: *Deploy from branch* → `gh-pages` / root.
7. **Run it permanently:** `bash deploy/install-service.sh` (as your normal user). It fills in your
   username, this folder and the full path to `node` in the service template (systemd doesn't see nvm
   or your shell's `PATH`), installs and starts it. Then watch it with
   `journalctl -u teal-darts-collector -f`.
   The collector also publishes once at startup, so matches stored while it was down are not missed.
   `bash publish.sh` still works for a manual update, for example after you edit `players.json`.
8. **Updates are automatic:** every 10 minutes (`AUTO_UPDATE_MINUTES`) the collector checks GitHub; if `stats/` changed
   it pulls, runs the tests and restarts on the new code. Failing tests = it stays on the old version.
   By hand: `bash deploy/update.sh` (git pull, `npm install`, refresh the service, restart).

## Players and privacy (`players.json`)

The site is **public**. Agree with the team on what gets shown.

```jsonc
// (comments only for explanation here; the real file is plain JSON)
{
  "minMatchesForRanking": 3,          // fewer matches = shown as "not ranked yet"
  "minMatchesForRating": 20,          // fewer matches of a game = Elo shown greyed out as provisional
  "guestMinMatches": 3,               // account-less names below this count are shown as "Visitor"
  "publishUnconfiguredAccounts": true,// false = only players listed below are shown by name
  "players": [
    { "id": "nicolas", "name": "Nicolas", "userIds": ["<autodarts user id>"],
      "aliases": ["Nico", "NV"], "hidden": false }
  ]
}
```

- `userIds` + `aliases` merge one person's account and their fixed-name games into one player.
- `hidden: true` keeps a person out of the leaderboard and shows them as "Anonymous" everywhere.
- One-off visitors never show by name.
- Raw match data never leaves the laptop. Only the computed `stats.json` and `matches/*.json` (per-match stats and
  throws, same names as the rest of the site; no user IDs) are published.

User IDs are in `data/matches/*.json` (`players[].userId`).

## Login problems

The collector logs in the same way as the Autodarts web app (`play.autodarts.com`):
`POST https://api.autodarts.com/auth/v1/login` with the account's e-mail/username and password.
For the websocket it gets a one-time ticket (`POST https://play.ws.autodarts.com/ms/v0/tickets`)
and connects to `wss://play.ws.autodarts.com/ms/v0/subscribe?code=…`.

- **HTTP 522 / "Could not reach …"**: Autodarts moved from `*.autodarts.io` to `*.autodarts.com`,
  and the old login server (`login.autodarts.io`) no longer answers. Make sure you run the latest
  code and that `.env` has no old `AUTODARTS_AUTH_URL` / `AUTODARTS_API_URL` / `AUTODARTS_WS_URL` lines.
- **HTTP 401 / invalid credentials**: check the e-mail and password by logging in at play.autodarts.com.
- **The office account was created with "Continue with Google/Apple"**: it has no password yet. Set
  one with "Forgot password" on the login page, then use that password in `.env`.
- If Autodarts changes these addresses again, they can be overridden in `.env`
  (`AUTODARTS_AUTH_URL`, `AUTODARTS_API_URL`, `AUTODARTS_WS_URL`); see `src/config.js` for the defaults.

## Layout

| Path | What |
|---|---|
| `src/autodarts.js` | Login, REST and websocket client |
| `src/collector.js` | Long-running service: board events + history poll every 15 minutes; stores each finished match and runs `publish.sh` |
| `src/selfupdate.js` | Auto-update: checks GitHub for new commits, pulls, tests, restarts |
| `src/normalize.js` | Autodarts JSON → internal format (the only file tied to Autodarts field names) |
| `src/stats.js` | All stats calculations per game type (X01, Cricket, Bermuda); pure and unit-tested |
| `src/build.js` | Writes `site/stats.json` and `site/matches/<id>.json` |
| `src/matchdetail.js` | Per-match detail for the match page |
| `src/live.js`, `src/join.js`, `src/firebase.js` | Live scores and "join a game" through Firebase |
| `site/` | Static website (plain HTML/JS/CSS) |
| `publish.sh` | Build + force-push `site/` to `gh-pages` if anything changed |
| `deploy/` | systemd unit template, `install-service.sh` (install once), `update.sh` (pull + restart) |
