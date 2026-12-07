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

Run this **as your normal user** (not with `sudo` in front, and not as root). It fills in your username
and where Node is installed, then installs the service:

```bash
cd /opt/company-darts/stats
NODE=$(which node); echo "user: $(whoami)  node: $NODE"
sed -e "s#__USER__#$(whoami)#" -e "s#__NODE_DIR__#$(dirname "$NODE")#" -e "s#__NODE__#$NODE#" \
  deploy/teal-darts-collector.service | sudo tee /etc/systemd/system/teal-darts-collector.service
sudo systemctl daemon-reload
sudo systemctl enable --now teal-darts-collector
journalctl -u teal-darts-collector -f        # watch it
```

Check the printed line: `user:` must be the laptop's login user (the one that owns `/opt/company-darts`),
and `node:` must not be empty. If it is empty, Node isn't installed for this user; go back to step 1.

You should see `subscribed to board …`. After a game you should see
`stored match …` and then `Published.`. The service starts automatically after a reboot.

## Updating the code later

```bash
cd /opt/company-darts && git pull && cd stats && npm install && sudo systemctl restart teal-darts-collector
```

---

**Step 5 can block everything else:** if the login doesn't work, nothing else will.
Do it first.
