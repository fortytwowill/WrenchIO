# Deployment

One container runs the web app and the API. PostgreSQL 19 and S3-compatible storage (MinIO by
default) run beside it. Commands use [Kiri](https://runkiri.com/).

## Install

```bash
cp .env.example .env        # fill in the required values, see ENVIRONMENT.md
kiri compose up -d --build
curl http://localhost:3201/health-check
```

The database is created and upgraded every time the app container starts. Open `APP_URL` and sign
up: the account that creates a company is its administrator.

## HTTPS

Run a reverse proxy in front and set:

```bash
APP_URL=https://cmms.example.com
APP_PORT=127.0.0.1:3201     # only the proxy can reach the app
TRUST_PROXY=1
```

With [Caddy](https://caddyserver.com/) the whole proxy configuration is:

```text
cmms.example.com {
  reverse_proxy 127.0.0.1:3201
}
```

The camera scanner and installing on a phone need HTTPS.

## Back up

```bash
scripts/backup.sh            # writes backups/<UTC time>/database.dump and files.tar
```

Copy the folder off the machine and keep `.env` somewhere safe. Back up before every upgrade.

A backup holds password hashes and all company data. The scripts make it readable only by the account
that runs them. Backups made by an earlier version keep their permissions, so close them once:
`chmod -R go= backups`.

To encrypt a backup, give the absolute path of a file whose first line is a long random passphrase:

```bash
openssl rand -base64 32 > /root/wrenchio-backup.key   # once; keep a copy somewhere else
BACKUP_PASSPHRASE_FILE=/root/wrenchio-backup.key scripts/backup.sh
BACKUP_PASSPHRASE_FILE=/root/wrenchio-backup.key scripts/restore.sh backups/<time>
```

The files are `database.dump.enc` and `files.tar.enc` (AES-256, `openssl enc`). **A lost passphrase loses
the backup**, so do not keep its only copy on the machine being backed up. Encryption hides the contents;
it does not show whether someone changed them, so keep write access to backups restricted. With
`BACKUP_PASSPHRASE_FILE` set, `scripts/restore.sh` refuses a backup that is not encrypted.

## Restore

`scripts/restore.sh` only writes into an empty database, so nothing is overwritten. To restore beside
the current data, stop the stack and use another project name:

```bash
kiri compose down            # keeps the volumes
COMPOSE_PROJECT_NAME=wrenchio-restore scripts/restore.sh backups/<time>
COMPOSE_PROJECT_NAME=wrenchio-restore kiri compose up -d
```

Everyone signs in again after a restore, and reset links mailed before it no longer work. API keys come
back as they were in the backup: revoke again any that were revoked since.

Keep that project name in `.env` afterwards (`COMPOSE_PROJECT_NAME=wrenchio-restore`).

## Update

```bash
scripts/backup.sh
git pull
kiri compose up -d --build
```

To roll back, check out the previous version and restore the backup as above. An older version may not
run on a migrated database (`own_user.password` was removed), so a restore is the only way back.

A new PostgreSQL major version cannot open older data files: back up, start with an empty volume and
restore.

## Upgrading from Atlas CMMS

The script copies your data into new volumes. **It reads the old volumes and never changes them**, so
the old stack still works if you need to go back.

Before you start:

- The installation must have run the last Atlas fork release once (database changeset
  `2026_12_21_invitation_token`). The migration stops otherwise.
- Tell users: they sign in again, passwords and API keys keep working, the mobile app is gone (use
  the web app, which installs on a phone). Offline changes not yet sent must be sent first.
- Integrations that used `POST /auth/signin` need an API key instead.

Steps:

1. Stop the old stack without removing volumes: `kiri compose down` (no `-v`).
2. Note the old volume names: `kiri volume ls`.
3. Write the new `.env`. Set `S3_BUCKET=atlas-bucket` (or your old bucket name). Settings changed
   names: see [ENVIRONMENT.md](ENVIRONMENT.md#names-that-changed-from-atlas-cmms).
4. Run the script. Set `OLD_DB_USER` if the old database user differs from `POSTGRES_USER`, and
   `OLD_DB_NAME` if the database was not `atlas`.

   ```bash
   scripts/upgrade-from-atlas.sh <old-postgres-volume> <old-minio-volume>
   kiri compose up -d
   ```

5. Check: sign in, open a work order with a file, create a new work order.
6. With single sign-on, change the redirect address at the provider to
   `<APP_URL>/api/auth/callback/<provider>`. Microsoft now needs `OAUTH2_DISCOVERY_URL` with your
   tenant, see [ENVIRONMENT.md](ENVIRONMENT.md#single-sign-on).

To go back, run `kiri compose down` and start the old stack on its untouched volumes. Work done in
WrenchIO after the upgrade is not carried back.

Scheduled maintenance runs that fell while both systems were stopped are not created afterwards.

## LDAP

1. Create the company first, with a local account.
2. Set `LDAP_URL`, the base DN, the search account and `LDAP_ORG_ADMIN` (that account's e-mail).
3. Restart. Directory users sign in with their directory name and join that company.

An account remembers the directory's permanent id of its person (`entryUUID`, `objectGUID` or the like),
so a changed user name keeps its account and a user name given to someone else gets a new one. The new
person cannot join while the old account still has their e-mail address: delete the old user in the app.
Directories that give no such id are matched by user name only.

- An account that has no id yet takes that of the entry with its user name, if the account is enabled.
  To let someone who came back in, enable their account. To give the name to a new person instead, run
  `UPDATE own_user SET sso_provider_id = NULL WHERE id = …;` on the old account.
- After moving to another directory server, whose ids are different, run
  `DELETE FROM account WHERE provider_id = 'ldap-entry';` before the next synchronization or sign-in.

## Platform administrator

Set `SUPER_ADMIN_PASSWORD` to sign in as `superadmin@test.com`. It is the only account that can list
bug reports (`GET /api/bug-reports`); set `BUG_REPORT_EMAIL` to receive them by e-mail as well.
