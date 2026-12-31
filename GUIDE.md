# Message desk: full guide

An unofficial WhatsApp gateway: QR linking, sending text, images and PDFs, a public API and webhooks.

**Risk:** this is against WhatsApp's terms. Numbers can be restricted or banned. Message only people who agreed, and tell your users before they scan.

## 1. Folders
```
backend/   sql/, supabase/functions/api/, worker.ts, webhooks.ts, alerts.ts, loadtest.ts, postman/
frontend/  Angular 21 app (main screen: src/app/app.ts)
```
Browser → Supabase ← worker → WhatsApp. The worker must run all the time.

## 2. You need
Node.js 22 or newer, a Supabase project, and a spare WhatsApp number.

## 3. Database
In the Supabase SQL editor run, in order: `001`, `002`, `003`, `005`, `006`, `007`, `008`, `009`, `010` (there is no `004`).
Run each once. **If your database is already set up, skip this.** If `005` fails on `pg_cron`, enable Cron in the dashboard and run it again.

## 4. Keys (Settings → API Keys)
| Key | Goes in |
|---|---|
| `sb_publishable_...` | `frontend/src/environments/environment.ts` |
| `sb_secret_...` | `backend/.env` only |

Never put the secret key in the frontend, Git or a screenshot.

## 5. API function
```bash
cd backend
npm install
npx supabase login
npx supabase link --project-ref YOUR-REF
npx supabase functions deploy api --no-verify-jwt
```
`SUPABASE_SECRET_KEYS` is added automatically. You don't set it.

## 6. Worker
Copy `.env.example` to `.env` and fill it in. **If you already have a working `.env`, copy that file over and keep the same `AUTH_KEY`.**

New key:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```
Then, each in its own terminal:
```bash
npm run worker
npm run webhooks
npm run alerts     # only if ALERT_URL is set
```

## 7. Frontend
Put your project URL and publishable key in `src/environments/environment.ts`, then:
```bash
cd frontend
npm install
npm start
```
Open http://localhost:4200. In Supabase → Authentication → URL Configuration, set Site URL to this address.

## 8. First use
1. Create an account and sign in.
2. **Add number**, then scan the QR (WhatsApp → Linked devices → Link a device).
3. Add a contact (country code, digits only) and tick consent.
4. Send a message. Status: queued → sent → delivered → read.

Limits: one message per 20 seconds per number, 30 per 24 hours (`wa_sessions.daily_cap`). A `STOP` reply blocks that contact.

## 9. API
Base: `https://YOUR-REF.supabase.co/functions/v1/api`, header `x-api-key: wk_...` (create it in the app). 60 calls per minute.

| Call | Body |
|---|---|
| `GET /sessions` | |
| `POST /contacts` | `session_id`, `phone`, `opted_in_at` |
| `POST /media` | raw JPG, PNG or PDF, up to 5 MB |
| `POST /messages` (needs `Idempotency-Key` header) | `session_id`, `phone`, `body`, optional `media_path` |
| `GET /messages/{id}` | |

Call it from a server, not a browser. Import `backend/postman/` into Postman. Webhooks are signed in `x-signature` (HMAC SHA-256 of the body).

## 10. Hosting
**Worker: an Ubuntu VPS or VM** (not Supabase or Firebase functions). Upload `backend` without `node_modules`, with your `.env`.
```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs
cd backend && npm install
sudo npm install -g pm2
pm2 start npm --name worker -- run worker
pm2 start npm --name webhooks -- run webhooks
pm2 save && pm2 startup   # then run the command it prints
```
Stop the worker on your PC first.

**Frontend: Firebase Hosting**
```bash
cd frontend
npm run build
npm install -g firebase-tools
firebase login
firebase init hosting    # public: dist/message-desk/browser, single-page: yes, overwrite index.html: no
firebase deploy --only hosting
```
Then change the Supabase Site URL to your live address.

## 11. Troubleshooting
| Problem | Fix |
|---|---|
| `Failed to fetch` | Wrong project URL or key in `environment.ts`, or project paused |
| `permission denied for table` | Run `007_grants.sql` |
| Stuck on "Starting" | Worker not running, or `.env` points to another project |
| `Invalid key length` / AUTH_KEY error | `AUTH_KEY` must be 64 hex characters |
| `Invalid API key` in worker | Use the secret key |
| QR expired or logged out | Click **Refresh QR** |
| Message stays `queued` | Worker off, number not connected, 20-second gap or daily cap |

## 12. Before real customers
- Back up `AUTH_KEY` and turn on database backups.
- Test STOP, worker restart and logout.
- Follow `backend/RUNBOOK.md` and grow in small steps. 1 lakh sessions is **not proven**.
- `loadtest.ts` is for a separate test project only.
- Uploaded files are not cleaned up automatically.
- Publish a privacy policy and terms.
