#!/usr/bin/env bash
# Deletes the accounts whose 90 days are up. Run hourly by kineo-account-deletion.timer,
# or by hand:
#   infra/account-deletion/delete-due.sh            delete what's due
#   infra/account-deletion/delete-due.sh --dry-run  only list what's waiting and what's due
#
# A practitioner asks to delete their account in the apps (Settings), which records
# the request with a date 90 days later (supabase/migrations/…_account_deletion.sql).
# Once that date has passed, for each account this:
#   1. removes their Clerk user, so no device can sign in or get a new token, and
#      records when;
#   2. two hours later (a later run), when any token a device still held has expired:
#      removes their logos from Storage (through the Storage API, so files and records
#      go), then every row they own and the request itself (public.purge_account).
# Each step is safe to repeat: an account that fails part-way is finished on the next run.
# Prints Clerk user IDs (not secret) and counts, never patient data or keys.
# Needs CLERK_SECRET_KEY (sk_live_…) and SERVICE_ROLE_KEY in kineo.env.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
INFRA="$ROOT/infra"
ENV_FILE="${KINEO_ENV_FILE:-$INFRA/kineo.env}"
PROJECT="${KINEO_COMPOSE_PROJECT:-kineo}"
CLERK_API="${KINEO_CLERK_API:-https://api.clerk.com/v1}"
DRY_RUN=false
[[ "${1:-}" == --dry-run ]] && DRY_RUN=true

fail() {
  printf 'Account deletion failed: %s\n' "$*" >&2
  exit 1
}
setting() { grep -m1 "^$1=" "$ENV_FILE" | cut -d= -f2- || true; }
compose() { docker compose --env-file "$ENV_FILE" -f "$INFRA/docker-compose.yml" -p "$PROJECT" "$@"; }

[[ -f "$ENV_FILE" ]] || fail "$ENV_FILE doesn't exist."
command -v curl >/dev/null 2>&1 || fail "curl isn't installed."
command -v python3 >/dev/null 2>&1 || fail "python3 isn't installed."

db="${KINEO_DB_CONTAINER:-$(compose ps -q db)}"
[[ -n "$db" ]] || fail "The database container isn't running."
sql() { docker exec -i "$db" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -qtA "$@"; }

# Clerk user IDs look like user_ followed by letters and digits. Anything else in the
# table is refused before it reaches a URL or a query.
valid_owner() { [[ "$1" =~ ^user_[A-Za-z0-9]+$ ]]; }

waiting="$(sql -c "select count(*) from kineo_meta.account_deletions where signin_removed_at is null and delete_after > now()")"
mapfile -t due < <(sql -c "select owner_id from kineo_meta.account_deletions where signin_removed_at is null and delete_after <= now() order by delete_after")
mapfile -t ready < <(sql -c "select owner_id from kineo_meta.account_deletions where signin_removed_at <= now() - interval '2 hours' order by signin_removed_at")

if $DRY_RUN; then
  echo "Waiting (not due yet): $waiting"
  echo "Due now (sign-in to remove): ${#due[@]}"
  for owner in "${due[@]}"; do echo "  $owner"; done
  echo "Sign-in removed over two hours ago (practice to delete): ${#ready[@]}"
  for owner in "${ready[@]}"; do echo "  $owner"; done
  exit 0
fi

clerk_key="$(setting CLERK_SECRET_KEY)"
service_key="$(setting SERVICE_ROLE_KEY)"
storage_port="$(setting KINEO_STORAGE_PORT)"
storage="http://127.0.0.1:${storage_port:-55322}"
[[ "$clerk_key" == sk_* ]] || fail "Set CLERK_SECRET_KEY (sk_live_…) in kineo.env."
[[ -n "$service_key" ]] || fail "SERVICE_ROLE_KEY is missing from kineo.env."

# Keys go to curl through a config on stdin, so they never show in the process list.
curl_with() {
  local key="$1"
  shift
  printf 'header = "Authorization: Bearer %s"\nheader = "apikey: %s"\n' "$key" "$key" |
    curl -sS --max-time 30 -K - "$@"
}

# Removes every logo in the owner's folder. Lists and deletes in pages until none are left.
delete_logos() {
  local owner="$1" names body
  for _ in $(seq 1 50); do
    names="$(
      curl_with "$service_key" -f -X POST -H 'Content-Type: application/json' \
        --data "{\"prefix\":\"$owner\",\"limit\":100,\"offset\":0}" \
        "$storage/object/list/logos" |
        python3 -c 'import json, sys; owner = sys.argv[1]; print(json.dumps([owner + "/" + o["name"] for o in json.load(sys.stdin) if o.get("id")]))' "$owner"
    )" || return 1
    [[ "$names" == "[]" ]] && return 0
    body="{\"prefixes\":$names}"
    curl_with "$service_key" -f -X DELETE -H 'Content-Type: application/json' \
      --data "$body" "$storage/object/logos" >/dev/null || return 1
  done
  return 1
}

# 200: deleted. 404: already gone (deleted by hand, or on an earlier run).
delete_clerk_user() {
  local owner="$1" code
  code="$(curl_with "$clerk_key" -o /dev/null -w '%{http_code}' -X DELETE "$CLERK_API/users/$owner" || true)"
  [[ "$code" == 200 || "$code" == 404 ]]
}

problems=()

for owner in "${due[@]}"; do
  valid_owner "$owner" || {
    problems+=("$owner isn't a Clerk user ID")
    continue
  }
  if ! delete_clerk_user "$owner"; then
    problems+=("couldn't remove the Clerk user $owner")
    continue
  fi
  sql -v owner="$owner" <<<"update kineo_meta.account_deletions set signin_removed_at = now() where owner_id = :'owner' and signin_removed_at is null;" >/dev/null
  echo "Removed the sign-in of $owner. Their practice goes in two hours."
done

for owner in "${ready[@]}"; do
  valid_owner "$owner" || {
    problems+=("$owner isn't a Clerk user ID")
    continue
  }
  if ! delete_logos "$owner"; then
    problems+=("couldn't remove the logos of $owner")
    continue
  fi
  if ! rows="$(sql -v owner="$owner" <<<"select public.purge_account(:'owner');")"; then
    problems+=("couldn't remove the data of $owner")
    continue
  fi
  echo "Deleted the practice of $owner ($rows rows). Nothing of the account is left."
done

echo "Still waiting (not due yet): $waiting"
if ((${#problems[@]})); then
  for problem in "${problems[@]}"; do echo "  $problem" >&2; done
  fail "${#problems[@]} problem(s). Each is tried again on the next run: ${problems[0]}."
fi
