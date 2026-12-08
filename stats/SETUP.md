# Setting up the darts laptop

Step-by-step setup for the Linux laptop that runs the Autodarts board.
Run everything as the user that normally logs into the laptop. The examples
below call it `darts`; replace it with the real username.

## 1. Install Node.js (20 or newer)

```bash
node --version   # if this prints v20 or higher, skip the next line
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs git
```

## 2. Get the code

```bash
sudo git clone https://github.com/Temptica/company-darts.git /opt/company-darts
sudo chown -R darts /opt/company-darts
cd /opt/company-darts/stats
npm install
```

## 3. Create an SSH key for pushing to GitHub

The laptop pushes the website to the `gh-pages` branch, so it needs write access
to the repo. A deploy key gives it access to this one repo only.

```bash
ssh-keygen -t ed25519 -f ~/.ssh/company-darts -N "" -C "darts-laptop"
cat ~/.ssh/company-darts.pub
```

- On GitHub, go to repo → **Settings → Deploy keys → Add deploy key**.
  Paste the key and **tick "Allow write access"**.
- Tell SSH to use this key for GitHub, and accept GitHub's host key once.
  Otherwise the automatic publish fails on a "trust this host?" prompt that nobody answers:

```bash
cat >> ~/.ssh/config <<'EOF'
Host github.com
  IdentityFile ~/.ssh/company-darts
  IdentitiesOnly yes
EOF
ssh -T git@github.com    # type "yes" once; it should say "successfully authenticated"
```

## 4. Configure

```bash
cp .env.example .env
nano .env
```

Fill in:

- `AUTODARTS_USERNAME` / `AUTODARTS_PASSWORD`: the office account the board is registered to.
- `AUTODARTS_BOARD_ID`: find it at play.autodarts.io → Boards, or in the
  Board Manager on the laptop (`http://localhost:3180`).
- `PAGES_REPO` is already set to `git@github.com:Temptica/company-darts.git`.

## 5. Check the API

```bash
npm run probe
```

- Step 1 must say **"OK, got a token"**.
  If it fails, the message says why (wrong password, account without password, server not
  reachable). See "Login problems" in [README.md](README.md), and stop here.
  Did you clone the repo before 7 December 2026? Run `git pull` first: Autodarts moved from
  `.io` to `.com`, and older code tries the old login server (that gives a 522 error).
- While it's listening, **play a short X01 game, then a Cricket game (also one in cut-throat mode) and a Bermuda game**. Throw a bounce-out if you can,
  and press Ctrl+C.
- Check the files in `data/probe/` (`match.json`, `ws-log.jsonl`). If the field names
  differ from what `src/normalize.js` expects, that's the only file to adjust.
  These files contain names and user IDs, so share them privately, not in the public repo.
  `data/` is already excluded from git.

## 6. Import past games and publish once

```bash
npm run backfill
bash publish.sh
```

Then check <https://temptica.github.io/company-darts/>. Real names should appear now.
If anyone shouldn't be shown, or plays under two names, edit `players.json`
(see [README.md](README.md)) and run `bash publish.sh` again.

## 7. Run it permanently

Run this **as your normal user** (not with `sudo` in front; the script asks for your password itself):

```bash
cd /opt/company-darts/stats
bash deploy/install-service.sh
```

The script fills in your username, this folder and where Node is installed, installs the service,
starts it and checks that it stays up. It stops with a clear message if something is missing
(Node, `.env`, `npm install`, folder permissions). Run it again any time; it updates the service.
To see what it would install without changing anything: `bash deploy/install-service.sh --dry-run`.

Watch it with:

```bash
journalctl -u teal-darts-collector -f
```

You should see `subscribed to board …`. After a game you should see
`stored match …` and then `Published.`. The service starts automatically after a reboot.

## 8. Optional: live scores on the site

See [LIVE.md](LIVE.md): a free Firebase database, about 10 minutes, then four lines in `.env`.

## Updating the code later

**This happens automatically.** Every 10 minutes the collector checks GitHub for new commits. If
`stats/` changed, it pulls, runs the tests and restarts itself on the new code (you'll see
`update: … restarting` in `journalctl -u teal-darts-collector`). If the tests fail on the new
code, it goes back to the previous version and keeps running. Local `players.json` edits are kept.
Set `AUTO_UPDATE_MINUTES=0` in `.env` to turn it off.

Two cases still need a manual run of `bash deploy/install-service.sh`: a change to the service
template (the log says so) or a Node upgrade. To update by hand right away:

```bash
cd /opt/company-darts/stats
bash deploy/update.sh
```

This pulls the latest code, runs `npm install`, updates the service and restarts the collector.
Run it as your normal user (no `sudo` in front). It shows what changed. Local edits to
`players.json` are kept.

To save `players.json` edits in the repo, commit and push them from the laptop (the deploy key
from step 3 has write access; the first time, switch the remote to SSH):

```bash
cd /opt/company-darts
git remote set-url origin git@github.com:Temptica/company-darts.git   # once
git add stats/players.json && git commit -m "Update players" && git pull --rebase && git push
```

The repo is public: everything in `players.json` (names, aliases, user IDs, who is hidden) can be
seen by anyone. Use first names or nicknames.

---

**Step 5 can block everything else:** if the login doesn't work, nothing else will.
Do it first.
