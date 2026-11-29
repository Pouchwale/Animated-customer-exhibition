/**
 * Copies every row of one PostgreSQL database into another with the same schema, e.g. the local embedded database
 * into Supabase after `prisma migrate deploy` created the tables there.
 *
 *   TO_DATABASE_URL="postgresql://…" npx tsx scripts/copy-db.ts [--replace]
 *
 * - FROM_DATABASE_URL defaults to DATABASE_URL in server/.env (the local database). Use Supabase's session pooler
 *   (port 5432) or direct connection as TO_DATABASE_URL, not the transaction pooler.
 * - All tables except _prisma_migrations, parents before children, in one transaction: all or nothing.
 * - Refuses to write into tables that already have rows; --replace empties them first.
 * - Moves sequences past the copied ids, then checks that every table has the same number of rows on both sides.
 * - Prints table names and row counts only, never connection details.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';

const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(here, '..', '.env') });

const fromUrl = process.env.FROM_DATABASE_URL || process.env.DATABASE_URL;
const toUrl = process.env.TO_DATABASE_URL;
const replace = process.argv.includes('--replace');
if (!fromUrl || !toUrl) {
  console.error('[copy-db] set TO_DATABASE_URL (and FROM_DATABASE_URL, or DATABASE_URL in server/.env)');
  process.exit(1);
}
if (fromUrl === toUrl) {
  console.error('[copy-db] FROM and TO are the same database');
  process.exit(1);
}

const from = new PrismaClient({ datasourceUrl: fromUrl, log: ['warn'] });
const to = new PrismaClient({ datasourceUrl: toUrl, log: ['warn'] });
const q = (name: string) => `"${name.replace(/"/g, '""')}"`;

type Db = Pick<PrismaClient, '$queryRawUnsafe' | '$executeRawUnsafe'>;

async function tables(db: Db): Promise<string[]> {
  const rows = await db.$queryRawUnsafe<{ name: string }[]>(
    `SELECT table_name AS name FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> '_prisma_migrations' ORDER BY 1`,
  );
  return rows.map((r) => r.name);
}

async function migrations(db: Db): Promise<string[]> {
  const rows = await db.$queryRawUnsafe<{ name: string }[]>(
    `SELECT migration_name AS name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY 1`,
  );
  return rows.map((r) => r.name);
}

/** Parents before children (foreign keys); self-references are ignored. */
async function copyOrder(db: Db, names: string[]): Promise<string[]> {
  const edges = await db.$queryRawUnsafe<{ child: string; parent: string }[]>(
    `SELECT tc.relname AS child, pc.relname AS parent FROM pg_constraint c
     JOIN pg_class tc ON tc.oid = c.conrelid JOIN pg_class pc ON pc.oid = c.confrelid
     JOIN pg_namespace n ON n.oid = tc.relnamespace
     WHERE c.contype = 'f' AND n.nspname = 'public'`,
  );
  const parents = new Map(names.map((n) => [n, new Set<string>()]));
  for (const e of edges) if (e.child !== e.parent && parents.has(e.child) && parents.has(e.parent)) parents.get(e.child)!.add(e.parent);
  const order: string[] = [];
  const done = new Set<string>();
  while (order.length < names.length) {
    const next = names.find((n) => !done.has(n) && [...parents.get(n)!].every((p) => done.has(p)));
    if (!next) throw new Error('circular foreign keys between tables');
    done.add(next);
    order.push(next);
  }
  return order;
}

async function columns(db: Db, table: string): Promise<string[]> {
  const rows = await db.$queryRawUnsafe<{ name: string }[]>(
    `SELECT a.attname AS name FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relname = $1 AND a.attnum > 0 AND NOT a.attisdropped AND a.attgenerated = '' ORDER BY a.attnum`,
    table,
  );
  return rows.map((r) => r.name);
}

async function count(db: Db, table: string): Promise<number> {
  const [row] = await db.$queryRawUnsafe<{ n: bigint }[]>(`SELECT count(*) AS n FROM ${q(table)}`);
  return Number(row.n);
}

async function main() {
  const [src, dst] = await Promise.all([tables(from), tables(to)]);
  const missing = src.filter((t) => !dst.includes(t));
  if (missing.length) throw new Error(`the target has no table ${missing.join(', ')}: run "prisma migrate deploy" against it first`);
  const [srcMig, dstMig] = await Promise.all([migrations(from), migrations(to)]);
  if (srcMig.join() !== dstMig.join()) throw new Error('the two databases have different migrations applied: run "prisma migrate deploy" against the target');

  const order = await copyOrder(from, src);
  const filled: string[] = [];
  for (const t of order) if ((await count(to, t)) > 0) filled.push(t);
  if (filled.length && !replace) throw new Error(`the target already has rows in ${filled.join(', ')} (use --replace to overwrite them)`);

  // Read everything first (as JSON, so every type survives the trip), then write in one transaction.
  const data = new Map<string, { cols: string[]; json: string; n: number }>();
  for (const t of order) {
    const cols = await columns(from, t);
    const rows = await from.$queryRawUnsafe<{ rows: unknown[] | null }[]>(`SELECT jsonb_agg(to_jsonb(x)) AS rows FROM ${q(t)} x`);
    const list = rows[0]?.rows ?? [];
    data.set(t, { cols, json: JSON.stringify(list), n: list.length });
  }

  await to.$transaction(
    async (tx) => {
      if (replace && filled.length) await tx.$executeRawUnsafe(`TRUNCATE ${order.map(q).join(', ')} CASCADE`);
      for (const t of order) {
        const { cols, json, n } = data.get(t)!;
        if (n === 0) continue;
        const list = cols.map(q).join(', ');
        await tx.$executeRawUnsafe(`INSERT INTO ${q(t)} (${list}) SELECT ${list} FROM jsonb_populate_recordset(NULL::${q(t)}, $1::jsonb)`, json);
      }
      // Serial columns: the next id must come after the copied ones.
      const serials = await tx.$queryRawUnsafe<{ t: string; c: string }[]>(
        `SELECT table_name AS t, column_name AS c FROM information_schema.columns
         WHERE table_schema = 'public' AND column_default LIKE 'nextval(%'`,
      );
      for (const { t, c } of serials) {
        if (!order.includes(t)) continue;
        await tx.$queryRawUnsafe(
          `SELECT setval(pg_get_serial_sequence($1, $2), COALESCE(MAX(${q(c)}), 1), MAX(${q(c)}) IS NOT NULL) FROM ${q(t)}`,
          q(t),
          c,
        );
      }
    },
    { timeout: 120_000, maxWait: 20_000 },
  );

  let ok = true;
  for (const t of order) {
    const [a, b] = [data.get(t)!.n, await count(to, t)];
    if (a !== b) ok = false;
    console.log(`  ${t.padEnd(24)} ${String(a).padStart(5)} → ${String(b).padStart(5)}${a === b ? '' : '  MISMATCH'}`);
  }
  if (!ok) throw new Error('row counts differ after the copy');
  console.log('[copy-db] done: every table copied');
}

main()
  .catch((err: unknown) => {
    // The message only: Prisma errors can include connection details.
    const message = err instanceof Error ? err.message.split('\n').find((l) => l.trim()) : String(err);
    console.error(`[copy-db] failed: ${message}`);
    process.exitCode = 1;
  })
  .finally(() => Promise.all([from.$disconnect(), to.$disconnect()]));
