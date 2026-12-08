#!/usr/bin/env bash
# Rebuilds stats.json and pushes site/ to the gh-pages branch of PAGES_REPO,
# only when something actually changed. Run from cron/systemd timer.
set -euo pipefail
cd "$(dirname "$0")"

# shellcheck disable=SC1091
[ -f .env ] && set -a && . ./.env && set +a
: "${PAGES_REPO:?Set PAGES_REPO in .env, e.g. git@github.com:your-org/teal-darts.git}"
BRANCH="${PAGES_BRANCH:-gh-pages}"
STATE_DIR="${DATA_DIR:-data}"
mkdir -p "$STATE_DIR"   # first run may happen before any match is stored

node src/build.js

# Fingerprint of what would be published (ignore the generatedAt timestamp).
FP=$( { node -e 'const s=require("./site/stats.json");delete s.generatedAt;process.stdout.write(JSON.stringify(s))'; cat site/*.html site/*.js site/*.css; find site/matches -name '*.json' -print0 2>/dev/null | sort -z | xargs -0 -r cat; } | sha256sum | cut -d' ' -f1)
if [ -f "$STATE_DIR/.last-publish" ] && [ "$(cat "$STATE_DIR/.last-publish")" = "$FP" ]; then
  echo "No changes, nothing to publish."
  exit 0
fi

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
cp -r site/. "$TMP/"
touch "$TMP/.nojekyll"
cd "$TMP"
git init -q -b "$BRANCH"
git add -A
git -c user.name="Teal Darts bot" -c user.email="darts-bot@users.noreply.github.com" commit -q -m "Update stats $(date -u +%Y-%m-%dT%H:%MZ)"
# Single-commit branch, force-pushed: keeps the repo small however often we publish.
git push -q -f "$PAGES_REPO" "$BRANCH:$BRANCH"
cd - >/dev/null
echo "$FP" > "$STATE_DIR/.last-publish"
echo "Published."
