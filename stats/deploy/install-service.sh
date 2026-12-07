#!/usr/bin/env bash
# Installs (or updates) the collector as a systemd service that starts on boot.
#
#   bash deploy/install-service.sh            # install and start
#   bash deploy/install-service.sh --dry-run  # only show the service file it would install
#
# Run as your normal login user (NOT with sudo): the service runs as you, because your user
# owns this folder and has the GitHub SSH key. The script asks for your sudo password itself.
set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
TEMPLATE="$APP_DIR/deploy/teal-darts-collector.service"
TARGET=/etc/systemd/system/teal-darts-collector.service
DRY_RUN=0
[ "${1:-}" = "--dry-run" ] && DRY_RUN=1

fail() { echo "ERROR: $*" >&2; exit 1; }

USER_NAME="$(id -un)"
[ "$USER_NAME" != "root" ] || fail "run this as your normal user, not as root or with sudo."

NODE="$(command -v node || true)"
[ -n "$NODE" ] || fail "node not found for user $USER_NAME. Install Node 20+ first (SETUP.md step 1)."
NODE="$(readlink -f "$NODE" 2>/dev/null || echo "$NODE")"
NODE_MAJOR="$("$NODE" -p 'process.versions.node.split(".")[0]')"
[ "$NODE_MAJOR" -ge 20 ] || fail "node $("$NODE" --version) is too old, need 20 or newer (SETUP.md step 1)."

[ -f "$APP_DIR/.env" ] || echo "WARNING: $APP_DIR/.env is missing; the collector will not start without it (SETUP.md step 4)."
[ -d "$APP_DIR/node_modules" ] || echo "WARNING: node_modules is missing; run 'npm install' in $APP_DIR first."
[ -w "$APP_DIR" ] || fail "$USER_NAME cannot write to $APP_DIR. Fix with: sudo chown -R $USER_NAME $(dirname "$APP_DIR")"

! grep -qE '^(<<<<<<<|=======|>>>>>>>)' "$TEMPLATE" || fail "$TEMPLATE contains git conflict markers (<<<<<<< / >>>>>>>).
Restore it with:  git checkout origin/main -- deploy/teal-darts-collector.service"

UNIT="$(sed \
  -e '/^# /d' \
  -e "s#__USER__#$USER_NAME#" \
  -e "s#__WORKDIR__#$APP_DIR#" \
  -e "s#__NODE_DIR__#$(dirname "$NODE")#" \
  -e "s#__NODE__#$NODE#" \
  "$TEMPLATE")"

echo "user:   $USER_NAME"
echo "folder: $APP_DIR"
echo "node:   $NODE ($("$NODE" --version))"

if [ "$DRY_RUN" = 1 ]; then
  echo "--- would install $TARGET:"
  echo "$UNIT"
  exit 0
fi

echo "Installing $TARGET (asks for your sudo password)..."
echo "$UNIT" | sudo tee "$TARGET" >/dev/null
sudo systemctl daemon-reload
sudo systemctl enable teal-darts-collector >/dev/null
sudo systemctl restart teal-darts-collector
sleep 2
if systemctl is-active --quiet teal-darts-collector; then
  echo "Running. Watch it with:  journalctl -u teal-darts-collector -f"
else
  echo "The service did not stay up. Last log lines:"
  sudo journalctl -u teal-darts-collector -n 20 --no-pager
  exit 1
fi
