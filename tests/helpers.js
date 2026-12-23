import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';

export const KEY = 'test-key';

/** In-memory Postgres with the real migrations, running as Supabase's public `anon` role. */
export async function freshDb() {
  const db = new PGlite();
  // Mimic Supabase, which grants anon broad table access by default.
  await db.exec(`create role anon; create role authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant all on functions to anon, authenticated;`);
  const dir = new URL('../supabase/migrations/', import.meta.url);
  for (const f of readdirSync(dir).sort()) await db.exec(readFileSync(new URL(f, dir), 'utf8'));
  await db.query('insert into app_secret (key_hash) values ($1)',
    [createHash('sha256').update(KEY).digest('hex')]);
  await db.exec('set role anon');
  return db;
}
