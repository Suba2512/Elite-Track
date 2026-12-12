# Elite Track

Elite Track is an institutional placement-preparation and student performance platform built with React, Vite, Express, SQLite/Obj3, and Supabase.

## Local development

Prerequisites:
- Node.js 24
- A configured Supabase project for authenticated production-like flows

```powershell
npm ci
Copy-Item .env.example .env
npm run dev
npm run backend
```

Run verification:

```powershell
npm run lint
npm test
npm run build
npm run build:backend
```

## Supabase access rollout

Apply the migrations in `supabase\migrations` in order, first to staging and then to production. The access-control update is `20261211_approved_google_access.sql`; it seeds the initial approved student email roster and enforces Google-provider and approved-roster checks in the app, backend, and existing RLS-protected tables. Configure the Google OAuth provider and allowed redirect URLs in Supabase before testing.

Verify in staging that an approved Google account can sign in, an unlisted account receives the access message, a revoked account loses access, and only the Super Admin can change the roster. Do not treat `RUN_THIS_IN_SUPABASE.sql` as a substitute for applying later migrations.

## Production containers

Place real `tls.crt` and `tls.key` files in `nginx/certs`, then configure `.env` and run:

```powershell
docker compose up -d --build
```

The backend is internal to the Docker network. Nginx exposes HTTP and HTTPS. HTTP redirects to HTTPS.

Create an SQLite backup:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\backup-sqlite.ps1
```

The script creates an integrity-checked SQLite snapshot in `backups\`. Before production use, perform a restore drill against an isolated staging database; do not replace a live database as a restore test.
