import path from 'node:path';
import { Client, types as pgTypes } from 'pg';

// Keep Postgres BIGINT (20) and NUMERIC (1700) as JS numbers to match SQLite behavior,
// and keep TIMESTAMP (1114) / TIMESTAMPTZ (1184) as clean strings for .slice() formatting.
pgTypes.setTypeParser(20, (val) => (val === null ? null : Number(val)));
pgTypes.setTypeParser(1700, (val) => (val === null ? null : Number(val)));
pgTypes.setTypeParser(1114, (val) => val);
pgTypes.setTypeParser(1184, (val) => val);

export function convertPlaceholdersToPg(sql) {
  let out = '';
  let idx = 0;
  let inSingle = false;
  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i];
    if (ch === "'") {
      out += ch;
      if (inSingle && sql[i + 1] === "'") {
        out += "'";
        i += 1;
      } else {
        inSingle = !inSingle;
      }
    } else if (ch === '?' && !inSingle) {
      idx += 1;
      out += `$${idx}`;
    } else {
      out += ch;
    }
  }
  return out;
}

function maybeAddReturningId(pgSql) {
  const trimmed = pgSql.trim().replace(/;+$/, '');
  if (!/^INSERT\s+INTO\s+/i.test(trimmed)) return trimmed;
  if (/\bRETURNING\b/i.test(trimmed)) return trimmed;
  if (/^INSERT\s+INTO\s+(?:public\.)?"?settings"?\b/i.test(trimmed)) return trimmed;
  return `${trimmed} RETURNING id`;
}

function buildPgClientConfig(rawConnectionString) {
  const cleaned = String(rawConnectionString || '').trim();
  const isLocal =
    /localhost|127\.0\.0\.1|hyperdrive\.local/i.test(cleaned) ||
    cleaned.includes('sslmode=disable');
  if (isLocal) {
    return { connectionString: cleaned };
  }
  // Strip sslmode/uselibpqcompat query params so pg doesn't override rejectUnauthorized: false
  let normalizedUrl = cleaned;
  try {
    const u = new URL(cleaned);
    u.searchParams.delete('sslmode');
    u.searchParams.delete('uselibpqcompat');
    normalizedUrl = u.toString();
  } catch {
    // keep raw if URL constructor fails
  }
  return {
    connectionString: normalizedUrl,
    ssl: { rejectUnauthorized: false },
  };
}

function createPgClientAdapter(client) {
  return {
    dialect: 'postgres',
    isAsyncDbAdapter: true,
    async get(sql, ...params) {
      const pgSql = convertPlaceholdersToPg(sql);
      const res = await client.query(pgSql, params);
      return res.rows[0];
    },
    async all(sql, ...params) {
      const pgSql = convertPlaceholdersToPg(sql);
      const res = await client.query(pgSql, params);
      return res.rows;
    },
    async run(sql, ...params) {
      const pgSql = maybeAddReturningId(convertPlaceholdersToPg(sql));
      const res = await client.query(pgSql, params);
      const lastId = res.rows?.[0]?.id ?? null;
      return {
        lastInsertRowid: lastId !== null ? Number(lastId) : 0,
        changes: res.rowCount ?? 0,
      };
    },
    async exec(sql) {
      await client.query(sql);
    },
    async transaction(fn) {
      return fn(this);
    },
  };
}

export function createPgDb(connectionString) {
  const withClient = async (fn) => {
    const client = new Client(buildPgClientConfig(connectionString));
    await client.connect();
    try {
      return await fn(client);
    } finally {
      try {
        await client.end();
      } catch {
        // ignore close errors
      }
    }
  };

  return {
    dialect: 'postgres',
    isAsyncDbAdapter: true,
    async get(sql, ...params) {
      return withClient(async (client) => {
        const res = await client.query(convertPlaceholdersToPg(sql), params);
        return res.rows[0];
      });
    },
    async all(sql, ...params) {
      return withClient(async (client) => {
        const res = await client.query(convertPlaceholdersToPg(sql), params);
        return res.rows;
      });
    },
    async run(sql, ...params) {
      return withClient(async (client) => {
        const pgSql = maybeAddReturningId(convertPlaceholdersToPg(sql));
        const res = await client.query(pgSql, params);
        const lastId = res.rows?.[0]?.id ?? null;
        return {
          lastInsertRowid: lastId !== null ? Number(lastId) : 0,
          changes: res.rowCount ?? 0,
        };
      });
    },
    async exec(sql) {
      return withClient(async (client) => {
        await client.query(sql);
      });
    },
    async transaction(fn) {
      return withClient(async (client) => {
        await client.query('BEGIN');
        try {
          const tx = createPgClientAdapter(client);
          const result = await fn(tx);
          await client.query('COMMIT');
          return result;
        } catch (err) {
          try {
            await client.query('ROLLBACK');
          } catch {
            // ignore rollback error
          }
          throw err;
        }
      });
    },
  };
}

export function wrapSqliteDb(sqliteDb) {
  if (!sqliteDb) throw new Error('SQLite database instance is required');
  if (sqliteDb.isAsyncDbAdapter) return sqliteDb;
  return {
    dialect: 'sqlite',
    isAsyncDbAdapter: true,
    raw: sqliteDb,
    async get(sql, ...params) {
      return sqliteDb.prepare(sql).get(...params);
    },
    async all(sql, ...params) {
      return sqliteDb.prepare(sql).all(...params);
    },
    async run(sql, ...params) {
      const info = sqliteDb.prepare(sql).run(...params);
      return {
        lastInsertRowid: Number(info.lastInsertRowid ?? 0),
        changes: Number(info.changes ?? 0),
      };
    },
    async exec(sql) {
      sqliteDb.exec(sql);
    },
    async transaction(fn) {
      sqliteDb.exec('BEGIN');
      try {
        const result = await fn(this);
        sqliteDb.exec('COMMIT');
        return result;
      } catch (err) {
        try {
          sqliteDb.exec('ROLLBACK');
        } catch {
          // ignore
        }
        throw err;
      }
    },
    close() {
      sqliteDb.close();
    },
  };
}

export function asAsyncDb(db) {
  if (!db) throw new Error('Database handle is required');
  return db.isAsyncDbAdapter ? db : wrapSqliteDb(db);
}

async function resolveCloudflareEnv() {
  try {
    const cfMod = 'cloudflare:' + 'workers';
    const mod = await import(/* @vite-ignore */ /* webpackIgnore: true */ cfMod);
    return mod?.env || null;
  } catch {
    return null;
  }
}

export async function resolvePgConnectionString() {
  const cfEnv = await resolveCloudflareEnv();
  const fromCf =
    cfEnv?.HYPERDRIVE?.connectionString ||
    cfEnv?.DATABASE_URL ||
    cfEnv?.SUPABASE_DB_URL ||
    '';
  if (fromCf) return String(fromCf).trim();
  const fromProc =
    (typeof process !== 'undefined' && (process.env?.DATABASE_URL || process.env?.SUPABASE_DB_URL)) || '';
  return String(fromProc).trim();
}

const globalForDb = globalThis;

export function resolveSqliteDbPath() {
  return (
    (typeof process !== 'undefined' && process.env?.CENTER_DB_PATH) ||
    path.join(process.cwd(), 'data', 'center.sqlite')
  );
}

export function isCloudflareWorkersRuntime() {
  return (
    typeof navigator !== 'undefined' &&
    navigator.userAgent === 'Cloudflare-Workers'
  ) || typeof globalThis.WebSocketPair !== 'undefined';
}

export async function getAppDb() {
  const pgConn = await resolvePgConnectionString();
  if (pgConn) {
    return createPgDb(pgConn);
  }

  if (isCloudflareWorkersRuntime()) {
    throw new Error(
      'Thiếu biến môi trường Runtime DATABASE_URL (Supabase PostgreSQL). Vào Cloudflare Dashboard -> Workers -> happydays-center -> Settings -> Variables and Secrets để thêm DATABASE_URL.'
    );
  }

  // Local Node.js fallback to SQLite (never bundled into Cloudflare Workers)
  const dbPath = resolveSqliteDbPath();
  if (!globalForDb.__happyDaysSqliteAdapter || globalForDb.__happyDaysDbPath !== dbPath) {
    if (globalForDb.__happyDaysSqliteRaw) {
      try {
        globalForDb.__happyDaysSqliteRaw.close();
      } catch {
        // ignore close error
      }
    }
    const localDbMod = './db.' + 'mjs';
    const { initDatabase } = await import(/* @vite-ignore */ /* webpackIgnore: true */ localDbMod);
    const raw = initDatabase(dbPath);
    globalForDb.__happyDaysSqliteRaw = raw;
    globalForDb.__happyDaysSqliteAdapter = wrapSqliteDb(raw);
    globalForDb.__happyDaysDbPath = dbPath;
  }
  return globalForDb.__happyDaysSqliteAdapter;
}

export function closeAppDb() {
  if (globalForDb.__happyDaysSqliteRaw) {
    try {
      globalForDb.__happyDaysSqliteRaw.close();
    } catch {
      // ignore
    }
    globalForDb.__happyDaysSqliteRaw = null;
    globalForDb.__happyDaysSqliteAdapter = null;
    globalForDb.__happyDaysDbPath = null;
  }
}
