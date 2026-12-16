#!/usr/bin/env bash
# Installs kineo.service (start on boot), the nightly backup timer and the nightly
# account deletion timer. Run as root:
#   sudo infra/systemd/install.sh
# Safe to run again (e.g. after moving the repo).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

[[ $EUID -eq 0 ]] || {
  echo "Run as root: sudo $0" >&2
  exit 1
}
[[ -d /run/systemd/system ]] || {
  echo "This machine isn't running systemd." >&2
  exit 1
}
[[ -f "$ROOT/infra/kineo.env" ]] || {
  echo "Run infra/setup.sh first (infra/kineo.env doesn't exist yet)." >&2
  exit 1
}
[[ "$ROOT" != *"|"* ]] || {
  echo "The repo path can't contain '|'." >&2
  exit 1
}

DATA_DIR="$(grep -m1 '^KINEO_DATA_DIR=' "$ROOT/infra/kineo.env" | cut -d= -f2-)"
[[ "$DATA_DIR" == /* && "$DATA_DIR" != *"|"* ]] || {
  echo "Set KINEO_DATA_DIR in infra/kineo.env (run infra/setup.sh)." >&2
  exit 1
}

install_unit() {
  local name="$1" target="/etc/systemd/system/$1"
  sed -e "s|@KINEO_ROOT@|$ROOT|g" -e "s|@KINEO_DATA_DIR@|$DATA_DIR|g" "$ROOT/infra/systemd/$name" >"$target.tmp"
  chmod 644 "$target.tmp"
  mv "$target.tmp" "$target"
}

install_unit kineo.service
install_unit kineo-backup.service
install_unit kineo-backup-alert.service
install_unit kineo-backup.timer
install_unit kineo-account-deletion.service
install_unit kineo-account-deletion-alert.service
install_unit kineo-account-deletion.timer
systemctl daemon-reload
systemctl enable kineo.service
# The stack is normally already up from setup.sh; this marks the unit active.
systemctl start kineo.service
echo "kineo.service installed and enabled. Check it with: systemctl status kineo"

# Nightly backups, once there's a public key to encrypt them with.
if grep -q '^BACKUP_AGE_RECIPIENT=age1' "$ROOT/infra/kineo.env" && grep -q '^BACKUP_DIR=.' "$ROOT/infra/kineo.env"; then
  systemctl enable --now kineo-backup.timer
  echo "Nightly backups enabled. Next run: $(systemctl show kineo-backup.timer -p NextElapseUSecRealtime --value)"
else
  systemctl disable --now kineo-backup.timer >/dev/null 2>&1 || true
  echo "Nightly backups are off: set BACKUP_AGE_RECIPIENT and BACKUP_DIR in infra/kineo.env, then run this again."
fi

# Nightly account deletion (infra/account-deletion/delete-due.sh), once there's a Clerk
# secret key to remove sign-ins with.
if grep -q '^CLERK_SECRET_KEY=sk_' "$ROOT/infra/kineo.env"; then
  systemctl enable --now kineo-account-deletion.timer
  echo "Nightly account deletion enabled. Next run: $(systemctl show kineo-account-deletion.timer -p NextElapseUSecRealtime --value)"
else
  systemctl disable --now kineo-account-deletion.timer >/dev/null 2>&1 || true
  echo "Nightly account deletion is off: set CLERK_SECRET_KEY in infra/kineo.env, then run this again."
fi
