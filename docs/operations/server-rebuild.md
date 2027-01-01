# Rebuild the server

What to do when the production server is lost, and the test that proves the backups are enough.

## Test

`sudo ops/vm/rebuild-test.sh` starts all three products next to the live ones from one hourly archive: settings and
secrets from `server-config.tar`, databases from the dumps, the compose files and the images. The copies run in closed
networks, so they cannot send email, charge a card or reach live data, and are removed at the end. Any restore error,
missing table or failed health check fails the run. It takes about 90 seconds and 4 GB of free memory.

Run it every quarter and after a change to the compose files, the backup scripts or the database users.

| Date | Result |
| --- | --- |
| 2027-01-01 | All three products healthy after 86 s. Two gaps found and closed: server settings were not in the scheduled backup, and the AI Software Modernizer dump had no access rights for its limited database user |

## Rebuild

1. Create the server (Oracle Linux 9, arm64, the free size) and point the DNS records at it. Install
   `docker-ce`, `docker-compose-plugin`, `fail2ban`, `firewalld`, `python3`, `git`.
2. Fetch the newest archive under `member-data/` from the off-site bucket (`ops/backup/vm/offsite.py fetch`) and the
   newest nightly archives. The bucket keys and `BACKUP_PASSPHRASE` are in the secret manager, not on the server.
3. Decrypt (`openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000`), check `SHA256SUMS`, unpack `server-config.tar` to `/`.
   Then `systemctl daemon-reload`, `firewall-cmd --reload`, and enable the timers under `/etc/systemd/system`.
4. Check out this repository to `/opt/rap/repo` and create the Python environment `/opt/rap/venv` with `boto3`.
5. Start the databases, then restore in the order of `rebuild-test.sh`: extensions, database users, dumps. The two
   limited database users must exist before their dump is loaded.
6. Images: run the release of each product from its repository. Remote AI Platform images are also in the registry.
7. Restore stored files from the nightly archives, then start the applications and check every `/health` address.
8. Apply account deletions that are newer than the archive ([backups-restore](backups-restore.md)) before opening.

Member data is at most about an hour old. Imported jobs and news come back with the next imports.
