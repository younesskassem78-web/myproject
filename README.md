# MyTerra

A self-service portal for a home internet provider. Customers manage their own service instead of calling support; staff run the business from an admin console.

**Stack:** Angular 22 + Chart.js · Python 3.12 + FastAPI · PostgreSQL 16 (UUID keys) · SMTP email (Brevo) · Twilio (SMS)

## Screenshots

| Home page | Customer overview |
|---|---|
| ![Home page](docs/screenshots/home.png) | ![Customer overview with data use and the amount due](docs/screenshots/customer-overview.png) |
| **Billing** | **Admin console** |
| ![Billing page with bills and payments](docs/screenshots/billing.png) | ![Admin overview with customers, revenue and outages](docs/screenshots/admin-console.png) |

<img src="docs/screenshots/mobile-arabic.png" alt="Customer overview on a phone, in Arabic (right to left)" width="260" />

Phone view in Arabic. **[Watch the 70-second demo video](docs/demo/myterra-demo.mp4)**: home page, sign-in, paying a bill, a support ticket, Arabic, and the admin console. Screenshots and video use the demo data; there is no public live site yet (see [docs/DEPLOY.md](docs/DEPLOY.md)).

## What it does

| For customers | Problem it solves |
|---|---|
| **Home page**: plans, live network status, how signing up works, in the classic MyTerra look | "What do you offer and can I trust you?" |
| **English, Arabic and French** (Arabic right-to-left), switch at any time | Using the site in your own language |
| **Overview**: data used this month, daily chart, amount due, quick actions | "How much have I used? What do I owe?" |
| **Network status** banner + public `/status` page | "Is my internet down, or is it everyone?" |
| **Speed test** (ping, download, upload) with history vs. plan speed | "It's slow. Prove it." |
| **Billing**: monthly bills, pay by card or balance, autopay, printable invoices, payment history | "Where's my bill? Did my payment go through?" |
| **Support**: troubleshooter, tickets with a reply thread, attach a speed test | "Did anyone answer me?" |
| **Notifications**: bill ready, payment received, outage nearby, support reply, data at 80% / 100%, installation updates | Finding out before it's a problem |
| **Installation tracker**: booked, technician assigned, installed | "When is the technician coming?" |
| **Extra data packs** (10 / 25 / 50 GB for the rest of the month) | "I ran out of data mid-month" |
| **Move my installation visit** (more than 24 h ahead, up to 3 times) | "I can't be home that day" |
| **Change plan**, **Settings** (password, dark mode, which emails to get, signed-in devices, two-step sign-in) | Self-service instead of a call; lost-phone safety |
| **Apply**: verified email + SMS codes, address, ID, install date, first-month card payment | Signing up without visiting a shop |

| For staff (admin) | |
|---|---|
| **Overview**: active customers, monthly recurring revenue, unpaid and overdue bills, waiting applications, open tickets, active outages, payments chart |
| **Applications**: approve (creates the account, the paid first bill and the install booking, emails a sign-in link) or reject (emails a refund note) |
| **Customers**: search on the server, add, change plan / role / balance / installation step, reset password, deactivate, delete (only without billing history), CSV download |
| **Plans**: add, edit speed / data / price, hide, delete when unused |
| **Billing**: issue this month's bills (safe to run twice, charges autopay, reminds bills due within 3 days), search and filter all bills on the server |
| **Reports**: money received, bills and new customers for any date range; CSV downloads of customers, bills and payments |
| **Outages**: open, update, resolve; customers in that city are notified by app and email |
| **Tickets**: filter, reply, change status (customer is notified) |
| **Audit log**: every admin change, who and when |
| **Staff roles**: Owner sees everything; Billing staff see applications, customers, billing and reports; Support staff see customers, outages and tickets. The server checks the role on every request |
| **Reset two-step sign-in** for someone who lost their phone and recovery codes (signs them out everywhere) |

**Built-in automation** (inside the API, one runner even with several server processes):
- Emails nobody waits for (bills, receipts, outages, ticket replies) are saved in the database first and sent in the background, retrying with growing pauses, so a restart loses nothing.
- Once a day after `BILLING_HOUR`, this month's bills are issued and due-soon reminders sent (`AUTO_BILLING`). It is **off** on the real database on purpose until real billing is wanted.

**Loading and polish:** pages show skeleton placeholders while loading, retry failed reads automatically, show an offline notice and a *Try again* button; small touches (count-up numbers, live status pulse, page cross-fade, theme switch animation, scroll-in) respect *reduce motion*.

Payments are **simulated**: no money moves and only card brand + last 4 digits are ever stored. Test card `4242 4242 4242 4242` (any future date); `4000 0000 0000 0002` is always declined.

## Run it locally

### 1. Database
MyTerra uses its own PostgreSQL 16 server on port 5433, stored in `.pgdata/`:

```bash
"C:\Program Files\PostgreSQL\16\bin\pg_ctl.exe" -D .pgdata -o "-p 5433" -l .pgdata/server.log start
```

Copy `backend/.env.example` to `backend/.env` and fill in the database password. On first start the API creates the tables, upgrades older databases in place (new columns only, nothing is dropped) and adds demo data.

### 2. Backend (http://127.0.0.1:8001)
```bash
cd backend
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements-dev.txt
.venv\Scripts\python -m uvicorn app.main:app --host 127.0.0.1 --port 8001
```

### 3. Frontend (http://localhost:4200)
```bash
cd frontend
npm install
npx ng serve
```
The dev server forwards `/api` to the backend (`proxy.conf.json`), so the site and API share one address.

### Demo accounts
| Email | Password | |
|---|---|---|
| admin@myterra.app | admin1234 | Admin |
| demo@myterra.app | demo1234 | Customer in Beirut, Fiber 50 GB, unpaid bill |
| sara@myterra.app | sara1234 | Customer in Tripoli (has an active outage), Fiber 100 GB |

Demo data is only created when `DEMO_DATA` is not `false`. **Never deploy with demo data.**

### Email and SMS
Without credentials MyTerra runs in **demo mode**: codes and emails are printed in the backend window. To send for real, add to `backend/.env`:
- **Email, Brevo** (free, 300/day, no domain needed): sign up at https://www.brevo.com, verify your address under *Senders, domains & IPs*, create an SMTP key under *SMTP & API*, then set `SMTP_HOST=smtp-relay.brevo.com`, `SMTP_PORT=587`, `SMTP_USER` (the SMTP login Brevo shows), `SMTP_PASSWORD` (the SMTP key) and `EMAIL_FROM` (your verified address). Any other SMTP service works the same way; for Gmail use `smtp.gmail.com`, port `465` and an app password.
- **Twilio trial** (free credit, only to numbers you verify in Twilio): set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM`.

## Configuration
All settings are environment variables; see `backend/.env.example` (local) and `.env.example` (Docker). Key ones:

| Variable | Default | Meaning |
|---|---|---|
| `DATABASE_URL` | – | PostgreSQL connection string |
| `APP_ENV` | `development` | `production` hides `/docs` |
| `APP_URL` | `http://localhost:4200` | Website address used in email links |
| `DEMO_DATA` | `true` | `false` = empty database plus one admin from `ADMIN_EMAIL` / `ADMIN_PASSWORD` |
| `CORS_ORIGINS` | `http://localhost:4200` | Only needed when the site and API are on different addresses |
| `PASSWORD_ITERATIONS` | `600000` | PBKDF2 rounds (OWASP 2023) |
| `DB_POOL_SIZE` | `10` | Database connections kept open |
| `SCHEDULER_ENABLED` | `true` | Background email sender and daily jobs |
| `AUTO_BILLING` | `true` in code, `false` in `.env.example` | Issue bills automatically once a day |
| `BILLING_HOUR` | `8` | Local hour after which the daily billing runs |

## Deploy (Docker)
**Going online on a real server (HTTPS, daily backups, restore test): see [docs/DEPLOY.md](docs/DEPLOY.md).**

To try the Docker version on your own computer:
```bash
cp .env.example .env      # set POSTGRES_PASSWORD, ADMIN_EMAIL, ADMIN_PASSWORD, APP_URL
docker compose up --build
```
The site runs on http://localhost:8080. nginx serves the Angular build and forwards `/api` to the API container; PostgreSQL data lives in the `pgdata` volume. Put the stack behind HTTPS (a load balancer or a reverse proxy such as Caddy) before going public. `GET /api/health` returns 200 when the API and database are up, 503 when the database is unreachable.

## Tests and checks
```bash
cd backend
.venv\Scripts\python -m pytest -q                 # uses the myterra_test database, never the real one
.venv\Scripts\python -m ruff check app tests
.venv\Scripts\python -m pip_audit -r requirements.txt
cd ../frontend
npx ng test --watch=false
npx ng build --configuration production
npm audit
```
Browser tests (Playwright, real Chrome) start their own API on port 8011 against a throwaway `myterra_e2e` database (set `E2E_DATABASE_URL` in `backend/.env`; the server refuses any database whose name doesn't end in `_e2e`) and their own site on port 4300:

```bash
cd frontend
npx playwright test          # report in frontend/e2e-report
```

They cover every page at desktop, tablet and phone sizes and in dark mode (content, console errors, sideways scrolling, WCAG 2.1 AA via axe), full journeys with every write read back from the database, access-control / session / hostile-input checks, and the two-step sign-in screens (setup card, code step on sign-in, admin reset). The audit report is in `docs/qa/AUDIT.md`.

`.github/workflows/ci.yml` runs all of these on every push, with a PostgreSQL service.

## Security notes
- Passwords: PBKDF2-SHA256, 600,000 rounds, random salt; older hashes are upgraded at the next sign-in.
- Sessions: random 256-bit tokens, stored only as SHA-256 fingerprints, expire after 30 days, deleted on sign-out, password change or deactivation; customers can see and end their signed-in devices.
- Two-step sign-in (optional, any account): a 6-digit code from an authenticator app (RFC 6238, a used code can't be replayed) or one of 8 one-time recovery codes, stored only as hashes. 5 wrong codes end the sign-in attempt.
- Sign-in: 5 wrong passwords in 15 minutes locks that email for 15 minutes. At most 10 code emails per hour from one network address (protects the email quota). Password reset by emailed 6-digit code (5 tries per code, 10-minute expiry), checked before the new password is asked for. Unknown emails get a clear "no account" message (a deliberate usability choice: it shows whether an email is a customer).
- Every query is parameterised; every customer endpoint is scoped to the signed-in user (tested for cross-account access).
- Security headers on the API (`nosniff`, `DENY` framing, `no-store` caching) and a strict Content-Security-Policy in nginx.

## API
Interactive docs (development only): http://127.0.0.1:8001/docs

## Known limitations
- Payments, data usage and network speeds are simulated; the speed test measures to the MyTerra server.
- No general per-IP rate limiting (sign-in and code endpoints are limited).
- Arabic and French texts were written by AI and need a review by native speakers before real customers see them.
- The staff console is in English only.
- SMS is not configured (no Twilio account), so phone codes only appear in the backend window.
- Customers with bills or payments cannot be deleted (financial records are kept); deactivate them instead.
