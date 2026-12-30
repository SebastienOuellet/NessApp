import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import pg from 'pg';

/** Base Drizzle, quel que soit le pilote (PostgreSQL, ou PGlite en développement et dans les tests). */
export type Db = PgDatabase<PgQueryResultHKT>;

const migrationsFolder = fileURLToPath(new URL('../../drizzle', import.meta.url));

/**
 * `DATABASE_CA_CERT` (PEM en base64) : DigitalOcean signe ses certificats avec sa propre autorité. Avec ce certificat,
 * on vérifie VRAIMENT le serveur ; les paramètres `ssl*` de l'URL sont retirés, sinon pg les prendrait à la place.
 */
export function poolConfig(url: string, caCert: string): pg.PoolConfig {
  // Sans délai, `pg` attend indéfiniment une base injoignable et l'API meurt en silence.
  const base = { max: 10, connectionTimeoutMillis: 15_000 };
  if (!caCert) return { ...base, connectionString: url };
  const parsed = new URL(url);
  for (const key of [...parsed.searchParams.keys()]) if (key.startsWith('ssl')) parsed.searchParams.delete(key);
  const ca = caCert.includes('BEGIN CERTIFICATE') ? caCert.replace(/\\n/g, '\n') : Buffer.from(caCert, 'base64').toString('utf8');
  return { ...base, connectionString: parsed.toString(), ssl: { ca, rejectUnauthorized: true } };
}

/** PostgreSQL : applique les migrations, puis ouvre la connexion. */
export async function connectPostgres(url: string, caCert: string): Promise<Db> {
  const db = drizzle(new pg.Pool(poolConfig(url, caCert)));
  await migrate(db, { migrationsFolder });
  return db as unknown as Db;
}

/** PGlite (PostgreSQL en WebAssembly) : développement et tests, rien à installer. Sans dossier : en mémoire. */
export async function connectPglite(dir?: string): Promise<Db> {
  const [{ PGlite }, pglite, { migrate: migratePglite }] = await Promise.all([
    import('@electric-sql/pglite'),
    import('drizzle-orm/pglite'),
    import('drizzle-orm/pglite/migrator'),
  ]);
  if (dir) mkdirSync(dir, { recursive: true });
  const db = pglite.drizzle(new PGlite(dir));
  await migratePglite(db, { migrationsFolder });
  return db as unknown as Db;
}
