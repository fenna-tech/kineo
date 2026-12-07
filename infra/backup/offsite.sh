#!/usr/bin/env bash
# Copies Kineō's encrypted backups to Oracle Cloud Object Storage in Canada.
# backup.sh runs it after every nightly backup when BACKUP_OFFSITE_BUCKET is set.
# By hand:
#   infra/backup/offsite.sh                     upload any backups not there yet, then prune
#   infra/backup/offsite.sh list                list the backups in the bucket
#   infra/backup/offsite.sh fetch <name> <dir>  download one backup, e.g. for restore.sh
#
# The files are already age-encrypted by backup.sh, so the bucket only ever holds
# ciphertext; the private key never goes near it. Uploads use the bucket's
# S3-compatible API with a Customer Secret Key, through rclone (sudo apt install rclone).
# The remote is set up from kineo.env through environment variables, so there's
# no rclone.conf and the secret never appears on a command line.
#
# Only Canadian regions are accepted, because the privacy policy promises backups
# stay in Canada. The newest BACKUP_KEEP backups are kept in the bucket, the same
# as on disk. Backups are only ever added or pruned by age, never mirrored from the
# local folder, so an empty or replaced backup drive can't wipe the offsite copies.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ENV_FILE="${KINEO_ENV_FILE:-$ROOT/infra/kineo.env}"

fail() {
  printf 'Offsite backup failed: %s\n' "$*" >&2
  exit 1
}
setting() { grep -m1 "^$1=" "$ENV_FILE" | cut -d= -f2- || true; }

[[ -f "$ENV_FILE" ]] || fail "$ENV_FILE doesn't exist."
command -v rclone >/dev/null 2>&1 || fail "rclone isn't installed (sudo apt install rclone)."

bucket="$(setting BACKUP_OFFSITE_BUCKET)"
namespace="$(setting BACKUP_OFFSITE_NAMESPACE)"
region="$(setting BACKUP_OFFSITE_REGION)"
region="${region:-ca-toronto-1}"
access_key="$(setting BACKUP_OFFSITE_ACCESS_KEY)"
secret_key="$(setting BACKUP_OFFSITE_SECRET_KEY)"
backup_dir="$(setting BACKUP_DIR)"
keep="$(setting BACKUP_KEEP)"
keep="${keep:-14}"

[[ -n "$bucket" ]] || fail "Set BACKUP_OFFSITE_BUCKET in kineo.env."
[[ "$bucket" =~ ^[A-Za-z0-9._-]+$ ]] || fail "BACKUP_OFFSITE_BUCKET can only have letters, digits, '.', '_' and '-'."
[[ "$namespace" =~ ^[a-z0-9]+$ ]] ||
  fail "Set BACKUP_OFFSITE_NAMESPACE in kineo.env (Oracle Cloud → Tenancy details → Object storage namespace)."
case "$region" in
  ca-toronto-1 | ca-montreal-1) ;;
  *) fail "BACKUP_OFFSITE_REGION is $region. Backups must stay in Canada: use ca-toronto-1 or ca-montreal-1." ;;
esac
[[ -n "$access_key" && -n "$secret_key" ]] ||
  fail "Set BACKUP_OFFSITE_ACCESS_KEY and BACKUP_OFFSITE_SECRET_KEY (a Customer Secret Key) in kineo.env."
[[ "$keep" =~ ^[1-9][0-9]*$ ]] || fail "BACKUP_KEEP must be a whole number of at least 1."

# The rclone remote "offsite", built from the settings above.
export RCLONE_CONFIG_OFFSITE_TYPE=s3
export RCLONE_CONFIG_OFFSITE_PROVIDER=Other
export RCLONE_CONFIG_OFFSITE_ENDPOINT="https://$namespace.compat.objectstorage.$region.oraclecloud.com"
export RCLONE_CONFIG_OFFSITE_REGION="$region"
export RCLONE_CONFIG_OFFSITE_ACCESS_KEY_ID="$access_key"
export RCLONE_CONFIG_OFFSITE_SECRET_ACCESS_KEY="$secret_key"
export RCLONE_CONFIG_OFFSITE_FORCE_PATH_STYLE=true
# The key may only write objects, not create buckets, so don't try to.
export RCLONE_CONFIG_OFFSITE_NO_CHECK_BUCKET=true
remote="offsite:$bucket"

# Names of the backups in the bucket, oldest first.
remote_backups() {
  rclone lsf --dirs-only "$remote" | sed 's|/$||' | grep -E '^kineo-[0-9]{8}T[0-9]{6}Z$' | sort || true
}

case "${1:-upload}" in
  list)
    [[ $# -eq 1 ]] || fail "Usage: $0 list"
    remote_backups
    exit 0
    ;;
  fetch)
    [[ $# -eq 3 ]] || fail "Usage: $0 fetch <backup name, e.g. kineo-20261207T031500Z> <folder to download into>"
    name="${2%/}"
    [[ "$name" =~ ^kineo-[0-9]{8}T[0-9]{6}Z$ ]] || fail "$name isn't a backup name (kineo-<UTC time>). See: $0 list"
    remote_backups | grep -qxF "$name" || fail "There's no $name in the bucket. See: $0 list"
    dest="${3%/}/$name"
    [[ ! -e "$dest" || -z "$(ls -A "$dest")" ]] || fail "$dest already exists and isn't empty."
    umask 077
    mkdir -p "$dest"
    rclone copy "$remote/$name" "$dest"
    rclone check --one-way "$remote/$name" "$dest" || fail "The download of $name doesn't match the bucket."
    echo "Downloaded: $dest"
    echo "Restore it with: sudo infra/backup/restore.sh $dest <age private key file>"
    exit 0
    ;;
  upload)
    [[ $# -le 1 ]] || fail "Usage: $0 [list | fetch <name> <folder>]"
    ;;
  *) fail "Usage: $0 [list | fetch <name> <folder>]" ;;
esac

[[ -n "$backup_dir" ]] || fail "Set BACKUP_DIR in kineo.env."
[[ -d "$backup_dir" ]] || fail "$backup_dir doesn't exist."

# Backups in the bucket that have all three parts. One that was cut off halfway
# is missing a part, so it's uploaded again (rclone skips the parts already there).
complete_remote() {
  rclone lsf --recursive --files-only "$remote" |
    grep -E '^kineo-[0-9]{8}T[0-9]{6}Z/(database\.dump|storage\.dump|files\.tar)\.age$' |
    cut -d/ -f1 | sort | uniq -c | awk '$1 == 3 { print $2 }' || true
}

# Upload every finished local backup the bucket doesn't fully have yet (newest
# BACKUP_KEEP only, so nothing that pruning would delete straight away). Unfinished
# .kineo-*.partial folders don't match the name pattern and are never sent.
mapfile -t have < <(complete_remote)
mapfile -t local_backups < <(find "$backup_dir" -mindepth 1 -maxdepth 1 -type d -name 'kineo-*' -printf '%f\n' |
  grep -E '^kineo-[0-9]{8}T[0-9]{6}Z$' | sort -r | head -n "$keep" | sort || true)
uploaded=0
for name in "${local_backups[@]}"; do
  if [[ ${#have[@]} -gt 0 ]] && printf '%s\n' "${have[@]}" | grep -qxF "$name"; then
    continue
  fi
  rclone copy "$backup_dir/$name" "$remote/$name"
  rclone check --one-way "$backup_dir/$name" "$remote/$name" ||
    fail "The upload of $name doesn't match the local copy."
  echo "Uploaded offsite: $name"
  uploaded=$((uploaded + 1))
done
[[ $uploaded -gt 0 ]] || echo "Offsite copy is up to date."

# Keep the newest $keep backups in the bucket.
mapfile -t old < <(remote_backups | sort -r | tail -n +"$((keep + 1))")
for name in "${old[@]}"; do
  rclone purge "$remote/$name"
  echo "Removed old offsite backup: $name"
done
