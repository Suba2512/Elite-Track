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
