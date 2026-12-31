# Message desk: full guide

An unofficial WhatsApp gateway: QR linking, sending text, images and PDFs, a public API and webhooks.

**Risk:** this is against WhatsApp's terms. Numbers can be restricted or banned. Message only people who agreed, and tell your users before they scan.

## 1. Folders
```
backend/   sql/, supabase/functions/api/, app.js, worker.ts, webhooks.ts, alerts.ts, loadtest.ts, postman/
frontend/  Angular 21 app (main screen: src/app/app.ts)
```
Browser → Supabase ← worker → WhatsApp. The worker must run all the time.

## 2. You need
Node.js 22 or newer, a Supabase project, and a spare WhatsApp number.

## 3. Database
In the Supabase SQL editor run, in order: `001`, `002`, `003`, `005`, `006`, `007`, `008`, `009`, `010`, `011`, `012`, `013` (there is no `004`). `013_history` keeps only the newest 10 messages per number from the last 7 days. `012_phone` asks for the number when it is added. `011_api_sessions` lets the API add numbers and refresh the QR.
Run each once. **If your database is already set up, run only `011`, `012` and `013`, in order, once each.** If `005` fails on `pg_cron`, enable Cron in the dashboard and run it again.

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
2. Type the WhatsApp number with country code, click **Add number**, then scan the QR (WhatsApp → Linked devices → Link a device).
3. Add a contact (country code, digits only) and tick consent.
4. Send a message. Status: queued → sent → delivered → read.

Limits: one message per 20 seconds per number, 30 per 24 hours (`wa_sessions.daily_cap`). A `STOP` reply blocks that contact.

## 9. API
Base: `https://YOUR-REF.supabase.co/functions/v1/api`, header `x-api-key: wk_...` (create it in the app). 60 calls per minute.

| Call | Body |
|---|---|
| `GET /sessions` | |
| `GET /messages?session_id=...` (history: last 7 days, newest 10) | |
| `POST /sessions` (add a number, up to 5, no duplicates in one account) | `phone` |
| `GET /sessions/{id}` (status and QR text) | |
| `POST /sessions/{id}/refresh-qr` (only when `qr_expired` or `logged_out`) | |
| `POST /sessions/{id}/logout` | |
| `POST /contacts` | `session_id`, `phone`, `opted_in_at` |
| `POST /media` | raw JPG, PNG or PDF, up to 5 MB |
| `POST /messages` (needs `Idempotency-Key` header) | `session_id`, `phone`, `body`, optional `media_path` |
| `GET /messages/{id}` | |

**Connect a number by API:** `POST /sessions` with `phone`, then `GET /sessions/{id}` every few seconds. While `status` is `qr`, show the `qr` text as a QR image. Stop at `connected`.

Call it from a server, because a key in browser code can be copied. If a web page must call it, allow its domain (no path, no `/` at the end; the list replaces the old one):
```bash
npx supabase secrets set ALLOWED_ORIGINS="https://yourdomain.com"
```
Import `backend/postman/` into Postman. Webhooks are signed in `x-signature` (HMAC SHA-256 of the body).

## 10. Hosting
### Worker on Plesk (Windows, IIS)
Needs Node.js 24. `app.js` starts the worker only, without `tsx`.

1. Upload `app.js`, `worker.ts`, `package.json`, `package-lock.json` and `.env` to the application folder.
2. Set the Document Root to an empty `public` subfolder, so `.env` cannot be downloaded. Check that `/.env` does not show your keys.
3. Application Startup File: `app.js`. Click **NPM install**, then **Restart App**.
4. Run one copy only. In `web.config`, under `<system.webServer>`: `<iisnode nodeProcessCountPerApplication="1" />`
5. In **Scheduled Tasks**, add **Fetch a URL** for the site every minute, so it stays awake.

**Check:** the site shows `Worker running` and `Supabase reached`. Errors are in `App_Data/error-log.txt`. Stop the worker on your PC first.

### Worker on a Linux VPS
Upload `backend` without `node_modules`, with your `.env`.
```bash
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt-get install -y nodejs
cd backend && npm install
sudo npm install -g pm2
pm2 start npm --name worker -- run worker
pm2 start npm --name webhooks -- run webhooks
pm2 save && pm2 startup   # then run the command it prints
```

### Frontend on your website
```bash
cd frontend
npx ng build --base-href /whatsappsms/
```
Upload the contents of `dist/message-desk/browser` to the `whatsappsms` folder. In Supabase → Authentication → URL Configuration, add `https://tensoftware.in/whatsappsms/` to Redirect URLs.

### Or Firebase Hosting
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
| `uv_os_get_passwd` error on IIS | Start with the current `app.js`, not `tsx` |
| `ERR_REQUIRE_ASYNC_MODULE` | An old `app.js` is on the server |
| `api_create_session` error from the API | Run `011_api_sessions.sql` |
| `supabase` is not recognized | Use `npx supabase` |
| `Failed to fetch` | Wrong project URL or key in `environment.ts`, or project paused |
| `permission denied for table` | Run `007_grants.sql` |
| Stuck on "Starting" | Worker not running, or `.env` points to another project |
| `Invalid key length` / AUTH_KEY error | `AUTH_KEY` must be 64 hex characters |
| `Invalid API key` in worker | Use the secret key |
| QR expired or logged out | Click **Refresh QR** |
| Message stays `queued` | Worker off, number not connected, 20-second gap or daily cap |

## 12. Before real customers
- On Plesk, webhooks and alerts are **not running**: `app.js` starts only the worker.
- Back up `AUTH_KEY` and turn on database backups.
- Test STOP, worker restart and logout.
- Follow `backend/RUNBOOK.md` and grow in small steps. 1 lakh sessions is **not proven**.
- `loadtest.ts` is for a separate test project only.
- Uploaded files are not cleaned up automatically.
- Publish a privacy policy and terms.
