import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Pool, PoolClient } from 'pg';

export type DbDialect = 'sqlite' | 'postgres';

export interface DbQueryExecutor {
  dialect: DbDialect;
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  queryOne<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | undefined>;
  execute(sql: string, params?: unknown[]): Promise<void>;
}

export interface DbClient extends DbQueryExecutor {
  transaction<T>(fn: (tx: DbQueryExecutor) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

function toPostgresPlaceholders(sql: string): string {
  let idx = 0;
  let inSingleQuote = false;
  let out = '';
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      if (inSingleQuote && sql[i + 1] === "'") {
        out += "''";
        i += 1;
        continue;
      }
      inSingleQuote = !inSingleQuote;
      out += ch;
    } else if (ch === '?' && !inSingleQuote) {
      idx += 1;
      out += `$${idx}`;
    } else {
      out += ch;
    }
  }
  return out;
}

function normalizeSqliteParam(val: unknown): string | number | bigint | Uint8Array | null {
  if (val === undefined || val === null) return null;
  if (typeof val === 'boolean') return val ? 1 : 0;
  if (typeof val === 'number' || typeof val === 'string' || typeof val === 'bigint') return val;
  if (val instanceof Uint8Array) return val;
  return JSON.stringify(val);
}

function createSqliteExecutor(sqliteDb: DatabaseSync): DbQueryExecutor {
  return {
    dialect: 'sqlite',
    async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
      const stmt = sqliteDb.prepare(sql);
      const bound = params.map(normalizeSqliteParam);
      return stmt.all(...bound) as T[];
    },
    async queryOne<T = Record<string, unknown>>(
      sql: string,
      params: unknown[] = [],
    ): Promise<T | undefined> {
      const stmt = sqliteDb.prepare(sql);
      const bound = params.map(normalizeSqliteParam);
      return stmt.get(...bound) as T | undefined;
    },
    async execute(sql: string, params: unknown[] = []): Promise<void> {
      if (params.length === 0) {
        sqliteDb.exec(sql);
        return;
      }
      const stmt = sqliteDb.prepare(sql);
      stmt.run(...params.map(normalizeSqliteParam));
    },
  };
}

function createPostgresExecutor(client: Pool | PoolClient): DbQueryExecutor {
  return {
    dialect: 'postgres',
    async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
      const pgSql = toPostgresPlaceholders(sql);
      const res = await client.query(pgSql, params);
      return res.rows as T[];
    },
    async queryOne<T = Record<string, unknown>>(
      sql: string,
      params: unknown[] = [],
    ): Promise<T | undefined> {
      const pgSql = toPostgresPlaceholders(sql);
      const res = await client.query(pgSql, params);
      return res.rows[0] as T | undefined;
    },
    async execute(sql: string, params: unknown[] = []): Promise<void> {
      const pgSql = toPostgresPlaceholders(sql);
      await client.query(pgSql, params);
    },
  };
}

export async function createDbClient(databaseUrl?: string): Promise<DbClient> {
  const url = (databaseUrl ?? process.env.DATABASE_URL ?? 'file:./data/vyaparcloud.db').trim();

  if (url.startsWith('postgres://') || url.startsWith('postgresql://')) {
    const explicitSslOff = process.env.DATABASE_SSL === 'false';
    const useSsl =
      !explicitSslOff &&
      (process.env.DATABASE_SSL === 'true' ||
        url.includes('sslmode=require') ||
        url.includes('neon.tech') ||
        url.includes('supabase.co') ||
        url.includes('supabase.com'));
    const connString = useSsl
      ? url.replace(/([?&])sslmode=[^&]*&?/gi, '$1').replace(/[?&]$/, '')
      : url;
    const pool = new Pool({
      connectionString: connString,
      ssl: useSsl ? { rejectUnauthorized: false } : undefined,
      max: 10,
    });
    const base = createPostgresExecutor(pool);
    return {
      ...base,
      async transaction<T>(fn: (tx: DbQueryExecutor) => Promise<T>): Promise<T> {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const txExec = createPostgresExecutor(client);
          const result = await fn(txExec);
          await client.query('COMMIT');
          return result;
        } catch (err) {
          try {
            await client.query('ROLLBACK');
          } catch {
            // Preserve original error if rollback fails on a dropped connection
          }
          throw err;
        } finally {
          client.release();
        }
      },
      async close(): Promise<void> {
        await pool.end();
      },
    };
  }

  const filePath = url.startsWith('file:') ? url.slice(5) : url;
  if (filePath !== ':memory:') {
    const resolved = path.resolve(filePath);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    const sqliteDb = new DatabaseSync(resolved);
    sqliteDb.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    return wrapSqliteDb(sqliteDb);
  }

  const memDb = new DatabaseSync(':memory:');
  memDb.exec('PRAGMA foreign_keys = ON;');
  return wrapSqliteDb(memDb);
}

function wrapSqliteDb(sqliteDb: DatabaseSync): DbClient {
  const base = createSqliteExecutor(sqliteDb);
  let txQueue: Promise<unknown> = Promise.resolve();

  return {
    ...base,
    async transaction<T>(fn: (tx: DbQueryExecutor) => Promise<T>): Promise<T> {
      const run = txQueue.then(async () => {
        sqliteDb.exec('BEGIN IMMEDIATE');
        try {
          const result = await fn(base);
          sqliteDb.exec('COMMIT');
          return result;
        } catch (err) {
          try {
            sqliteDb.exec('ROLLBACK');
          } catch {
            // Preserve original error if rollback fails
          }
          throw err;
        }
      });
      txQueue = run.catch(() => undefined);
      return run;
    },
    async close(): Promise<void> {
      await txQueue.catch(() => undefined);
      sqliteDb.close();
    },
  };
}
