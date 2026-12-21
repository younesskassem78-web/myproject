# MyTerra handoff (2026-11-12)

Portfolio project: self-service portal for a home fibre internet provider in Lebanon. The owner is not deeply technical:
talk in simple, plain English and keep reports short (few screenshots, results not full logs).

## Project
- Path C:\Users\TT\myterra (Windows 11, Git Bash + PowerShell). Branch feature/myterra, pushed to
  github.com/younesskassem78-web/myproject. Keep main equal: `git branch -f main HEAD`, push both.
  Commits end with: Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
- Stack: Angular 22 (standalone, signals, zoneless) + FastAPI (Python 3.12, psycopg 3, raw SQL) + PostgreSQL 16.
- Read first: README.md, docs/product/FEATURE-GAP.md, docs/qa/AUDIT.md, docs/design/DESIGN-SYSTEM.md.

## Running it
- The app's preview panel can start both servers (.claude/launch.json: "backend" port 8001, "frontend" port 4200).
- DB: `"C:\Program Files\PostgreSQL\16\bin\pg_ctl.exe" -D .pgdata -o "-p 5433" -l .pgdata/server.log start`
  (databases: myterra real, myterra_test pytest, myterra_e2e Playwright).
- Only ~1 GB free RAM: stop the preview servers before the Playwright suite (it starts its own on 8011/4300).
- Test accounts: demo@myterra.app / demo1234, admin@myterra.app / admin1234 (owner). Secrets live in backend/.env (never print).

## Rules
- Back up and rehearse before schema changes: `python backend/scripts/rehearse_upgrade.py`.
- Never drop real data, never weaken tests, verify before claiming. Ask before anything paid, irreversible or emailing real people.
- AUTO_BILLING=false on purpose (real Gmail addresses would be billed/emailed). Ask first.
- Every visible text in English, Arabic, French: `npm run check:i18n`.
- Design: keep the classic look (pine #1d6b58 / #134a3d, amber #f0ad3a, mint #eaf0ee, Bricolage Grotesque, pill buttons).
  Any visual redesign: show 2-4 options first, build only the chosen one.
- Files are a mix of CRLF and LF line endings: edit without changing a file's existing endings.

## Current state (2026-12-21)
- Nov 5-6: design-system tidy-up, loading system, ten finishing touches (see git log). Sign-in page lazy-loaded
  (initial bundle 452 kB, budget 500 kB).
- Dec 21: deployment guide (docs/DEPLOY.md, Caddy HTTPS add-on, daily backup + restore test), README and
  FEATURE-GAP refresh with known limits, README screenshots (docs/screenshots), Playwright tests for the two-step
  sign-in screens (e2e/round5-two-step.spec.ts).
- Decision (KAN-6): MyTerra is a **portfolio demo**. Payments stay simulated; no SMS provider; staff console stays English.
- Tests last run (Linux, Docker PostgreSQL 16): unit 122/122, Playwright 149/149, backend 216/216, i18n complete,
  production build clean.
- Local only: branch design/lightline-dark (rejected dark redesign, kept for reference).

## Still to do (owner's own steps, tracked in Jira)
1. Rotate the leaked 21st.dev API key (KAN-4).
2. Pick a host and a domain, then follow docs/DEPLOY.md (KAN-7). Not tested yet: real domain + Let's Encrypt,
   the nightly cron job, copying backups off the server.
3. Real email through Brevo (KAN-8).
4. Native-speaker review of the Arabic and French (KAN-10).
5. A 1-2 minute demo video and the live link in the README once the site is online (KAN-11).
