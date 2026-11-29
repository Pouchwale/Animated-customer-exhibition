# Deploying: Supabase (database) + Vercel (app)

The website is static files from `client/dist`; the API is one Vercel function (`api/index.mjs` → `server/src/vercel.ts`).
The database is Supabase Postgres. Prisma connects through Supabase's poolers.

## 1. Supabase database (once)

1. Create a project at supabase.com (region near your visitors, e.g. Mumbai `ap-south-1`).
2. Project → **Connect** → copy two URI connection strings into `server/.env.supabase` (Git ignores it):
   - **Session pooler** (port 5432) → `SUPABASE_SESSION_URL`: for migrations and the data copy, from your computer.
   - **Transaction pooler** (port 6543) → `SUPABASE_TRANSACTION_URL`: for the app on Vercel.
3. Create the tables, then copy the local data (topics, ratings, admin login, settings):

   ```bash
   cd server
   DATABASE_URL="<session pooler URL>" npx prisma migrate deploy
   TO_DATABASE_URL="<session pooler URL>" npx tsx scripts/copy-db.ts
   ```

   `copy-db.ts` reads the local database (`DATABASE_URL` in `server/.env`), copies every table in one transaction and
   checks the row counts. It refuses to overwrite a database that already has rows (`--replace` empties it first).

Later schema changes: run `prisma migrate deploy` with the session pooler URL again. Vercel never runs migrations.

## 2. Vercel

Import the GitHub repository in Vercel (**Add New → Project**). `vercel.json` sets the install and build commands, the
output folder and the `/api` and `/admin` routes, so keep the framework preset on **Other**.

Environment variables (Project → Settings → Environment Variables, Production):

| Name | Value |
|---|---|
| `DATABASE_URL` | Transaction pooler URL + `?pgbouncer=true&connection_limit=1` |
| `JWT_SECRET` | A new random string, 48+ characters: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |

`NODE_ENV` is `production` on Vercel already. Every push to `main` deploys; other branches get preview URLs.

Admin login: the copied admin account keeps its password from the local database.
