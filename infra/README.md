# Kineō server

Everything Kineō's apps talk to, running on one Ubuntu LTS server, an Oracle Cloud (OCI) VM. The ZimaBoard holds backups.

| Service   | Does                                                     | Listens on (local only) | Public through Caddy            |
| --------- | -------------------------------------------------------- | ----------------------- | ------------------------------- |
| Postgres  | The database (Supabase's image, with row-level security) | `127.0.0.1:55324`       | never                           |
| PostgREST | The REST API the apps read and write through             | `127.0.0.1:55321`       | `kineo.fenna.tech/rest/v1/*`    |
| Storage   | Logos and invoice PDFs                                   | `127.0.0.1:55322`       | `kineo.fenna.tech/storage/v1/*` |
| PowerSync | Offline sync to each practitioner's devices              | `127.0.0.1:55325`       | `sync.kineo.fenna.tech`         |
| Studio    | Admin dashboard (with postgres-meta)                     | `127.0.0.1:55323`       | never (SSH tunnel only)         |

Sign-in is Clerk: every request carries the user's Clerk token, and PostgREST, Storage and PowerSync each check it. Row-level security and PowerSync's sync streams both key on the Clerk user ID, so a practitioner only ever reaches their own data. Supabase Auth, its API gateway, Realtime and Edge Functions are not used.

It all runs as one Docker Compose project, `kineo`, so its containers, volumes and networks never mix with others on the machine.

## Files

| Path                             | What                                                                                         |
| -------------------------------- | -------------------------------------------------------------------------------------------- |
| `docker-compose.yml`             | The stack, with pinned versions                                                              |
| `kineo.env.example`              | Every setting, explained. `setup.sh` copies it to `kineo.env`                                |
| `kineo.env`                      | Your settings and secrets. Git-ignored, `chmod 600`. **Back it up.**                         |
| `db/init/`                       | Runs once when the database is first created (role passwords, `auth.jwt()`, PowerSync roles) |
| `powersync/`                     | PowerSync config and the sync streams                                                        |
| `caddy/kineo.caddy`              | Site blocks for the host Caddy (`sites.d` drop-in)                                           |
| `setup.sh`                       | First-time setup and re-apply; safe to run any time                                          |
| `update.sh`                      | Pull the latest code and apply it                                                            |
| `status.sh`                      | Health check                                                                                 |
| `systemd/`                       | `kineo.service` (start on boot), backup and account deletion timers, and their installer     |
| `backup/backup.sh`, `restore.sh` | Encrypted backups and restore                                                                |
| `backup/offsite.sh`              | Copies the encrypted backups to Oracle Cloud Object Storage in Canada                        |
| `backup/alert.sh`                | Sends you a message when a nightly backup, offsite upload or account deletion fails          |
| `account-deletion/delete-due.sh` | Deletes the accounts whose 90 days are up (hourly, see "Account deletion")                   |

Database changes live in `supabase/migrations/` at the repo root; `setup.sh` applies each one once. It starts the database and Storage first, because Storage creates its own tables (which the logo migration adds a bucket and access rules to), then applies migrations, then starts the rest.

## First-time setup

### 1. Before you start

- **Packages:** Docker with Compose v2 (already there), plus `sudo apt install age` for backups. `curl`, `openssl` and `python3` come with Ubuntu.
- **DNS:** `A` records (and `AAAA` if you use IPv6) for `kineo.fenna.tech` and `sync.kineo.fenna.tech` pointing at the server's public IP, and ports 80 and 443 reaching it. Direct, not through a tunnel.
- **Clerk** (dashboard):
  - Turn on the **Supabase integration** (Configure → Integrations → Supabase, or <https://clerk.com/setup/supabase>). It adds `role: "authenticated"` to session tokens, which PostgREST and Storage need. Note the **Frontend API domain** it shows (e.g. `clerk.getkineo.work` or `your-app.clerk.accounts.dev`).
  - Sign-in, sign-up and Google: the settings in "Clerk dashboard settings" in `docs/tech-stack.md`.
  - Create a **JWT template** for PowerSync (Configure → JWT templates): set `aud` to the value you'll use for `POWERSYNC_JWT_AUDIENCE` (suggested `getkineo-sync`) and the lifetime to 60 minutes or less. The apps request this template when they connect to PowerSync.
- **Backup key**, on **your own computer**, not the server:

  ```bash
  age-keygen -o kineo-backup.key
  ```

  Keep `kineo-backup.key` safe (password manager or an offline drive): it's the only thing that can read the backups. You'll paste its public key (`age1…`) into the settings.

### 2. Install

```bash
git clone <repo URL> ~/kineo
cd ~/kineo
sudo infra/setup.sh
```

`setup.sh` asks for the five things only you know (API URL, sync URL, Clerk domain, PowerSync audience, and the data folder, which defaults to `/mnt/nvme/kineo` on the SSD; the URLs and audience have defaults too), generates every secret into `infra/kineo.env`, starts the database, applies the migrations, starts the rest, and (run with `sudo`) installs `kineo.service` so the stack starts on boot. It never prints a secret.

Then set up backups in `infra/kineo.env`:

```bash
sudo nano infra/kineo.env
#   BACKUP_AGE_RECIPIENT=age1…   (the public key from step 1)
#   BACKUP_DIR=/mnt/backup/kineo  (a different drive from the data, e.g. the external drive)
#   BACKUP_KEEP=14
sudo infra/systemd/install.sh     # turns the nightly backup timer on
sudo systemctl start kineo-backup # make one now
ls -l /mnt/backup/kineo
```

**Copy `infra/kineo.env` somewhere safe too** (password manager). Without it the existing database can't be reached, and `setup.sh` will refuse to make a new password over an existing database.

### 3. Caddy

Link the drop-in into the folder your main Caddyfile imports, check, and reload:

```bash
sudo ln -sf ~/kineo/infra/caddy/kineo.caddy /etc/caddy/sites.d/kineo.caddy
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

**Authelia:** nothing to change. Neither block imports `authelia`, on purpose: there's no web UI on these hosts, only APIs the apps call with Clerk tokens (an interactive login would break them). Only these paths are served; everything else is a 404:

- `kineo.fenna.tech`: `/rest/v1/*`, `/storage/v1/*`
- `sync.kineo.fenna.tech`: `/sync/*`, `/write-checkpoint*`

### 4. Check

```bash
sudo infra/status.sh --public
```

Every line should say `ok`, ending with `All good.` (the public checks expect the API to refuse an anonymous request with 401, and unlisted paths to be 404).

### Demo data (optional)

To try the apps with made-up data, load it for your own Clerk user ID:

```bash
sudo SEED_OWNER_ID=user_xxxxxxxx infra/setup.sh --seed
```

## Day to day

From the repo folder (`cd ~/kineo`). `kineo.env` is readable by root only, hence `sudo`.

| To                     | Run                                                                                                             |
| ---------------------- | --------------------------------------------------------------------------------------------------------------- |
| Check health           | `sudo infra/status.sh` (add `--public` to check through Caddy)                                                  |
| See logs               | `sudo docker compose --env-file infra/kineo.env -f infra/docker-compose.yml -p kineo logs --tail 100 <service>` |
| Update                 | `sudo infra/update.sh` (pulls, applies migrations, restarts what changed, reports status)                       |
| Restart everything     | `sudo systemctl restart kineo`                                                                                  |
| Back up now            | `sudo systemctl start kineo-backup`                                                                             |
| Next scheduled backup  | `systemctl list-timers kineo-backup`                                                                            |
| Test backup alerts     | `sudo infra/backup/alert.sh --test`                                                                             |
| See account deletions  | `sudo infra/account-deletion/delete-due.sh --dry-run`                                                           |
| Open Studio            | From your computer: `ssh -L 55323:127.0.0.1:55323 <server>`, then <http://localhost:55323>                      |
| Clerk rotated its keys | `sudo infra/setup.sh` (rebuilds the key set; PostgREST and Storage restart briefly)                             |

Containers restart on their own if they crash; `kineo.service` brings the whole stack back after a reboot. Stopping it (`systemctl stop kineo`) never deletes data.

If `update.sh` says the Caddy snippet or a systemd unit changed, follow its instructions (reload Caddy, or rerun `sudo infra/systemd/install.sh`).

## Backups and restore

Each night `kineo-backup.timer` writes `BACKUP_DIR/kineo-<UTC time>/` with three files, each encrypted to your public key with `age`:

- `database.dump.age`: Kineō's tables, data, row-level security policies and grants
- `storage.dump.age`: Storage's bucket and file records
- `files.tar.age`: the uploaded files

Nothing unencrypted is written to disk, and the server can't read its own backups. The newest `BACKUP_KEEP` are kept. Create `BACKUP_DIR` once on the backup drive: the backup refuses to run if that folder is missing or sits on the system disk or the data drive (an unmounted drive), rather than writing backups to the wrong disk. On a one-disk server (data on the system disk, such as a cloud VM) the drive check is skipped and `BACKUP_DIR` can be any folder on that disk. Not included: PowerSync's working database (it rebuilds itself) and `kineo.env` (keep your own copy).

To restore, onto this server or a new one where `setup.sh` has already run:

```bash
# Copy the private key over just for the restore, then remove it.
sudo infra/backup/restore.sh /mnt/backup/kineo/kineo-20261112T031500Z ~/kineo-backup.key
shred -u ~/kineo-backup.key
sudo infra/status.sh
```

`restore.sh` first checks the key and reads every part all the way through; if anything is damaged it stops with nothing changed. The database is then restored in a single transaction (all or nothing), the files are replaced, and the API, Storage and PowerSync are restarted. On a new server, restore your saved `kineo.env` into `infra/` before running `setup.sh`, so the passwords match. Test a restore now and then (a spare machine works) so you know the key and backups are good.

### Offsite copy

`BACKUP_DIR` is on the same machine as the data, so one fire, theft or account problem could take both. When `BACKUP_OFFSITE_BUCKET` is set in `kineo.env`, `backup.sh` ends by running `backup/offsite.sh`, which copies each backup folder to an Oracle Cloud (OCI) Object Storage bucket in Toronto (`ca-toronto-1`):

- The files are already `age`-encrypted, so the bucket only holds ciphertext. The private key never goes near the server or Oracle.
- Only `ca-toronto-1` and `ca-montreal-1` are accepted, because the privacy policy promises backups stay in Canada.
- Each upload is checked against the local copy. A backup cut off halfway is uploaded again on the next run, and so is any night the upload failed.
- The newest `BACKUP_KEEP` backups are kept in the bucket, the same as on disk. The bucket is never mirrored from `BACKUP_DIR`, so an empty or replaced backup drive can't wipe it.
- If the upload fails, the local backup is still written, and `kineo-backup` shows as failed in `journalctl -u kineo-backup`.

Set it up once, in the OCI console, in the Canada Southeast (Toronto) region:

1. **Bucket.** Storage → Buckets → Create bucket: name `kineo-backups`, Standard tier, encryption with Oracle-managed keys. Leave it private and leave versioning **off** (old versions would outlive the 14 days the privacy policy promises).
2. **A backup-only user.** Identity & Security → Domains → Default domain: create a group `kineo-backup` and a user `kineo-backup` in it. Under the user's **Edit user capabilities**, leave only **Customer secret keys** on.
3. **Policy.** Identity & Security → Policies, in the bucket's compartment:

   ```text
   Allow group 'Default'/'kineo-backup' to read buckets in compartment <compartment> where target.bucket.name = 'kineo-backups'
   Allow group 'Default'/'kineo-backup' to manage objects in compartment <compartment> where target.bucket.name = 'kineo-backups'
   ```

   The key can then only reach that one bucket.

4. **Key.** On the `kineo-backup` user: Customer secret keys → Generate secret key. Copy the secret straight away (it's shown once) along with the access key.
5. **Namespace.** Profile menu → Tenancy → Object storage namespace.
6. **Server.**

   ```bash
   sudo apt install rclone
   sudo nano infra/kineo.env
   #   BACKUP_OFFSITE_BUCKET=kineo-backups
   #   BACKUP_OFFSITE_NAMESPACE=<namespace from step 5>
   #   BACKUP_OFFSITE_REGION=ca-toronto-1
   #   BACKUP_OFFSITE_ACCESS_KEY=<access key>
   #   BACKUP_OFFSITE_SECRET_KEY=<secret key>
   sudo infra/systemd/install.sh       # picks up the updated backup unit
   sudo infra/backup/offsite.sh        # uploads the backups already on disk
   sudo infra/backup/offsite.sh list
   ```

Afterwards, `sudo systemctl start kineo-backup` makes a backup and uploads it; `journalctl -u kineo-backup` should end with `Uploaded offsite: kineo-…`.

To restore from the offsite copy (for example on a new server after losing the old one), run `setup.sh` with your saved `kineo.env`, then:

```bash
sudo infra/backup/offsite.sh list
sudo infra/backup/offsite.sh fetch kineo-20261207T031500Z /root/restore
sudo infra/backup/restore.sh /root/restore/kineo-20261207T031500Z ~/kineo-backup.key
shred -u ~/kineo-backup.key
```

`fetch` checks the download against the bucket. Test this on a spare machine now and then, not the live server: `restore.sh` replaces all data where it runs.

### Failure alerts

When a nightly backup or its offsite upload fails, `kineo-backup.service` starts `kineo-backup-alert.service`, which runs `backup/alert.sh`. It sends one short message to `BACKUP_ALERT_URL`: which server, when, and the reason the backup gave (for example "Is the backup drive mounted?"). It never includes patient data or settings. `sudo infra/status.sh` also shows how old the newest backup is, and flags it after 36 hours, which catches a timer that stopped running altogether.

The simplest setup is a push notification through [ntfy](https://ntfy.sh), with no account:

1. Install the ntfy app on your phone and subscribe to a topic with a long random name, for example the output of `openssl rand -hex 16` prefixed with `kineo-`. Anyone who knows the topic name can read it, so don't use a guessable one.
2. On the server:

   ```bash
   sudo nano infra/kineo.env
   #   BACKUP_ALERT_URL=https://ntfy.sh/kineo-<random part>
   sudo infra/systemd/install.sh       # installs the alert unit
   sudo infra/backup/alert.sh --test   # your phone should get a test message
   ```

To post to Slack instead, create an incoming webhook for the channel (api.slack.com → Your apps → Incoming Webhooks) and use its `https://hooks.slack.com/services/…` URL as `BACKUP_ALERT_URL`.

To check the whole path, make a backup fail on purpose: set `BACKUP_DIR` to a folder that doesn't exist, run `sudo systemctl start kineo-backup`, wait for the alert, then put `BACKUP_DIR` back.

## Account deletion

People delete their account in the apps (Settings). That records a request with a date 90 days later, as the privacy policy promises, and signs them out. If they sign back in before then, the apps show the date and offer to keep the account.

Every hour, `kineo-account-deletion.timer` runs `account-deletion/delete-due.sh`. Once an account's date has passed, it first removes their Clerk user, so no device can sign in or get a new token. Two hours later, when any token a device still held has expired, it removes their logos from Storage, every row they own from the database (`public.purge_account`) and the request itself. PowerSync drops the data from its copy, and the backups that still hold it are replaced within `BACKUP_KEEP` days (14).

It needs Clerk's secret key. Until it's set, the timer stays off:

```bash
sudo nano infra/kineo.env
#   CLERK_SECRET_KEY=sk_live_…   (Clerk dashboard → Configure → API keys, production instance)
sudo infra/systemd/install.sh                        # turns the hourly timer on
sudo infra/account-deletion/delete-due.sh --dry-run  # what's waiting and what's due
```

If a run fails (Storage, the database or Clerk couldn't be reached), it sends an alert to `BACKUP_ALERT_URL` the same way a failed backup does, and the next run finishes the job. Each step is safe to repeat. To run it now: `sudo systemctl start kineo-account-deletion`.

## Where the data lives

Everything Kineō stores is in `KINEO_DATA_DIR` (on this server `/mnt/nvme/kineo`, on the SSD):

| Folder       | Holds                                                         |
| ------------ | ------------------------------------------------------------- |
| `db/`        | The Postgres database, including PowerSync's working database |
| `db-config/` | A small Postgres config folder                                |
| `storage/`   | Uploaded logos and invoice PDFs                               |

The folder is `drwx------` (root only). `setup.sh` refuses to create it on the system disk, which would mean the SSD isn't mounted (unless `KINEO_ALLOW_SYSTEM_DISK=1` is set in `kineo.env`, for a one-disk server), and `kineo.service` waits for the SSD to be mounted before starting. If the SSD is ever missing, the database refuses to start rather than starting empty on the wrong disk. Keep backups on a different drive (`BACKUP_DIR`), so they survive the SSD failing. Never copy the `db/` folder while the stack is running; use `backup.sh`.

## What's never exposed

- Postgres (`55324`) and Studio (`55323`) are bound to `127.0.0.1` and not in the Caddy snippet. Reach them over SSH or Tailscale only.
- PowerSync's health probes and admin API, and PostgREST's API description, return 404 publicly.
- `SERVICE_ROLE_KEY` bypasses row-level security. It stays in `kineo.env` on this server and is never put in an app; the apps only ever use the user's Clerk token.
- The Caddy access log (in Caddy's journal: `sudo journalctl -u caddy | grep getkineo.work`) never records `Authorization` headers, API keys or cookies.
- Postgres never logs the statement or the DETAIL, HINT and CONTEXT lines of an error (`log_min_error_statement=panic`, `log_error_verbosity=terse`), because a failed check can quote the whole row. The database and PostgREST container logs keep at most 3 × 10 MB each.

## Troubleshooting

| Symptom                                                | Likely cause and fix                                                                                                                                                                                                                                                                                                   |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `setup.sh`: port already used                          | Something else on the machine uses that port. Pick a free one for that `KINEO_*_PORT` in `kineo.env`, and match it in `caddy/kineo.caddy`.                                                                                                                                                                             |
| `setup.sh`: database exists but no `POSTGRES_PASSWORD` | `kineo.env` was lost or replaced. Restore your saved copy. (Only to wipe everything: `docker volume rm kineo_db-data`.)                                                                                                                                                                                                |
| `setup.sh`: data folder would be on the system disk    | The SSD isn't mounted (`findmnt /mnt/nvme`). Mount it and run again. On a server with only a boot disk (such as a cloud VM), use the system disk on purpose once: `sudo KINEO_ALLOW_SYSTEM_DISK=1 infra/setup.sh`. That saves `KINEO_ALLOW_SYSTEM_DISK=1` in `kineo.env`, so `update.sh` and later runs don't need it. |
| Database container won't start after a reboot          | The data folder is missing: the SSD didn't mount. Fix the mount, then `sudo systemctl restart kineo`.                                                                                                                                                                                                                  |
| `setup.sh`: couldn't fetch Clerk's keys                | Check `CLERK_DOMAIN` (no `https://`) and the server's internet access.                                                                                                                                                                                                                                                 |
| Apps get 401 from the API                              | The Clerk Supabase integration is off (no `role` claim), or Clerk rotated keys: run `sudo infra/setup.sh`.                                                                                                                                                                                                             |
| Apps can't sync (PowerSync 401)                        | The PowerSync JWT template's `aud` doesn't match `POWERSYNC_JWT_AUDIENCE`, or its lifetime is over 60 minutes.                                                                                                                                                                                                         |
| `migration … changed after it was applied`             | An applied migration file was edited. Put changes in a new migration instead.                                                                                                                                                                                                                                          |
| Backup failed                                          | `journalctl -u kineo-backup`. Usually `age` not installed, `BACKUP_DIR` not mounted or writable, or `BACKUP_AGE_RECIPIENT` not set. If only the offsite step failed, the local backup is fine: check the `BACKUP_OFFSITE_*` settings and run `sudo infra/backup/offsite.sh`.                                           |
