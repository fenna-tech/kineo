#!/usr/bin/env bash
# Tells you when the nightly backup fails. kineo-backup.service runs this through
# kineo-backup-alert.service (OnFailure=) whenever a backup or offsite upload fails.
# kineo-account-deletion.service runs it the same way, with --account-deletion, when
# the nightly account deletion fails. By hand:
#   infra/backup/alert.sh --test    send a test message, to check the setup
#
# Sends a short message to BACKUP_ALERT_URL in kineo.env:
#   an ntfy topic URL (https://ntfy.sh/<topic>): a push notification on your phone
#   a Slack incoming webhook (https://hooks.slack.com/services/…): a Slack message
# The message says which server, when, and the reason the backup gave. It never
# includes patient data or settings. With BACKUP_ALERT_URL empty it does nothing.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ENV_FILE="${KINEO_ENV_FILE:-$ROOT/infra/kineo.env}"

fail() {
  printf 'Backup alert failed: %s\n' "$*" >&2
  exit 1
}
setting() { grep -m1 "^$1=" "$ENV_FILE" | cut -d= -f2- || true; }

[[ -f "$ENV_FILE" ]] || fail "$ENV_FILE doesn't exist."
url="$(setting BACKUP_ALERT_URL)"
if [[ -z "$url" ]]; then
  echo "BACKUP_ALERT_URL isn't set in kineo.env, so no alert was sent."
  [[ "${1:-}" == --test ]] && exit 1
  exit 0
fi
[[ "$url" == https://* ]] || fail "BACKUP_ALERT_URL must start with https://."
command -v curl >/dev/null 2>&1 || fail "curl isn't installed."

host="$(hostname)"
# What failed: the backup (the default) or the account deletion job.
unit=kineo-backup
what="backup"
if [[ "${1:-}" == --account-deletion ]]; then
  unit=kineo-account-deletion
  what="account deletion"
fi
when="$(date '+%Y-%m-%d %H:%M %Z')"
if [[ "${1:-}" == --test ]]; then
  title="Kineō backup alert test"
  body="Test from $host at $when. Backup failure alerts reach you here."
else
  # The failed run's own log lines when systemd says which run it was, else the
  # unit's latest lines. The reason is the last "failed:" line the scripts print.
  if [[ -n "${MONITOR_INVOCATION_ID:-}" ]]; then
    log="$(journalctl --no-pager -o cat _SYSTEMD_INVOCATION_ID="$MONITOR_INVOCATION_ID" 2>/dev/null || true)"
  else
    log="$(journalctl --no-pager -o cat -n 30 -u "$unit.service" 2>/dev/null || true)"
  fi
  reason="$(grep -i 'failed:' <<<"$log" | tail -n 1 || true)"
  [[ -n "$reason" ]] || reason="$(grep -v '^[[:space:]]*$' <<<"$log" | tail -n 1 || true)"
  reason="${reason:0:300}"
  title="Kineō $what failed"
  body="The nightly $what on $host failed at $when.
${reason:+Reason: $reason
}Details: sudo journalctl -u $unit -n 50"
fi

if [[ "$url" == https://hooks.slack.com/* ]]; then
  payload="$(python3 -c 'import json, sys; print(json.dumps({"text": "*" + sys.argv[1] + "*\n" + sys.argv[2]}))' "$title" "$body")"
  curl -fsS --max-time 20 -H 'Content-Type: application/json' --data-binary "$payload" "$url" >/dev/null ||
    fail "couldn't reach the Slack webhook."
else
  # ntfy: the body is the message; headers set the title and make it a high-priority
  # push. The title is RFC 2047 encoded, since headers can't carry the ō as is.
  curl -fsS --max-time 20 -H "Title: =?UTF-8?B?$(printf '%s' "$title" | base64 | tr -d '\n')?=" -H 'Priority: high' -H 'Tags: warning' \
    --data-binary "$body" "$url" >/dev/null ||
    fail "couldn't reach $url."
fi
echo "Alert sent: $title"
