# Putting MyTerra online

This guide puts MyTerra on one small rented Linux server (a "VPS") with HTTPS and a daily database backup.
Nothing here has been bought or deployed yet. Do these steps only when you decide to go live.

## What was tested (2026-11-29)
Tested in a Linux cloud machine with Docker, not on a real VPS:

| Check | Result |
|---|---|
| `docker compose ... up --build` with the production add-on | all 4 parts start (database, API, site, Caddy) |
| Site over HTTPS | 200; plain `http://` is redirected to `https://` |
| `/api/health` | 200, database ok |
| Sign in through HTTPS | works (demo account) |
| Port 8080 closed to the outside | yes, only Caddy (80/443) is open |
| Automatic billing | off by default (`AUTO_BILLING=false`) |
| `backup.sh` then `restore-test.sh` | backup made, restored into a throwaway database, every table's row count matched |

**Not tested:** a real domain name with a real Let's Encrypt certificate (needs a domain pointing at a real server),
the daily cron job firing on its own, real email sending from the server, and copying backups off the server.

## 1. Rent a server
Any small Ubuntu 24.04 VPS with **2 GB RAM** and 20 GB disk is enough (Hetzner, DigitalOcean, Vultr and others,
roughly $5 a month; check current prices). The Angular build needs about 1.5 GB of memory; with only 1 GB, add swap.

## 2. Point your domain at it
At your domain registrar, add an **A record**, e.g. `portal.yourdomain.com` → the server's IP address.
Wait until `ping portal.yourdomain.com` shows that IP.

## 3. Install Docker and get the code
```bash
ssh root@YOUR_SERVER_IP
curl -fsSL https://get.docker.com | sh
git clone https://github.com/younesskassem78-web/myproject.git myterra
cd myterra
```

## 4. Fill in the settings
```bash
cp .env.example .env
nano .env
```
Set at least:

| Setting | Value |
|---|---|
| `POSTGRES_PASSWORD` | a long random password (`openssl rand -hex 24` makes one) |
| `APP_DOMAIN` | `portal.yourdomain.com` (add this line) |
| `APP_URL` | `https://portal.yourdomain.com` |
| `DEMO_DATA` | `false` (never put demo accounts online) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | the owner account created on first start |
| `AUTO_BILLING` | `false` until you are ready to bill real customers automatically |
| `SMTP_*`, `EMAIL_FROM` | your Brevo details (see README), or leave empty: emails are then only written to the log |

## 5. Start it
```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```
Open `https://portal.yourdomain.com`. Caddy gets the HTTPS certificate by itself on the first visit (a few seconds).
To update later: `git pull`, then the same command again. To see problems: `docker compose logs -f backend`.

Firewall (recommended): `ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw enable`.

## 6. Daily backups
`deploy/scripts/backup.sh` saves the database to `backups/` and keeps 14 days. Run it every night at 03:00:
```bash
chmod +x deploy/scripts/*.sh
crontab -e
# add this line (change the path if the code is elsewhere):
0 3 * * * cd /root/myterra && ./deploy/scripts/backup.sh >> backups/backup.log 2>&1
```
A backup on the same server is lost if the server is lost, so also copy `backups/` somewhere else, for example
download it to your PC once a week: `scp -r root@YOUR_SERVER_IP:myterra/backups ./myterra-backups`.

## 7. Prove the backup works
Once a month (and once right after setting up), run:
```bash
./deploy/scripts/restore-test.sh
```
It loads the newest backup into a throwaway database, compares the row count of every table with the real one,
and deletes the copy. "RESTORE TEST PASSED" means the backup is good. The real data is never touched.

### Restoring for real (only if the database is lost)
```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml stop backend
docker compose exec -T db pg_restore -U myterra -d myterra --clean --if-exists --no-owner < backups/myterra-YYYYMMDD-HHMM.dump
docker compose -f docker-compose.yml -f docker-compose.prod.yml start backend
```
