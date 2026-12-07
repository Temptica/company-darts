#!/usr/bin/env bash
# Updates the code on the darts laptop and restarts the collector.
#
#   bash deploy/update.sh
#
# Pulls the latest code, installs dependencies and re-runs install-service.sh, which refreshes the
# service file (new Node path, template changes) and restarts the collector.
# Run as your normal login user (NOT with sudo).
#
# Everything is inside main() so bash reads the whole script before running it: git pull may
# replace this very file while it runs.
set -euo pipefail

main() {
  local app_dir repo_dir branch before after
  app_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
  repo_dir="$(git -C "$app_dir" rev-parse --show-toplevel)"

  fail() { echo "ERROR: $*" >&2; exit 1; }
  [ "$(id -un)" != "root" ] || fail "run this as your normal user, not as root or with sudo."

  branch="$(git -C "$repo_dir" symbolic-ref --short -q HEAD || true)"
  [ -n "$branch" ] || fail "the repo is not on a branch (detached HEAD). Fix with:
  cd $repo_dir && git fetch && git checkout -B main origin/main"

  # Files that get changed on the laptop without anyone meaning to (npm rewrites the lock file, the
  # service template used to be edited by hand). Their local changes are never needed: the real
  # service file lives in /etc/systemd/system. Drop them so they don't block the pull.
  git -C "$app_dir" checkout -- package-lock.json deploy/teal-darts-collector.service 2>/dev/null || true

  echo "Pulling latest code ($branch)..."
  before="$(git -C "$repo_dir" rev-parse HEAD)"
  # --autostash keeps local edits (e.g. players.json) and puts them back after the pull;
  # --rebase keeps local commits that weren't pushed yet on top of the new code.
  git -C "$repo_dir" pull --rebase --autostash || fail "git pull failed. See what's going on with:
  git -C $repo_dir status"
  after="$(git -C "$repo_dir" rev-parse HEAD)"

  if [ "$before" = "$after" ]; then
    echo "Already up to date."
  else
    echo "Changes:"
    git -C "$repo_dir" log --oneline "$before..$after"
  fi

  echo "Installing dependencies..."
  (cd "$app_dir" && npm install --no-audit --no-fund)

  # Start the freshly pulled installer; it updates the service file and restarts the collector.
  bash "$app_dir/deploy/install-service.sh"
}

main "$@"
exit
