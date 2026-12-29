import path from 'node:path';
import { Client, types as pgTypes } from 'pg';
import { getCloudflareEnv } from './cf-env.mjs';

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

function buildPgClientConfig(rawConnectionString, isHyperdrive = false) {
  const cleaned = String(rawConnectionString || '').trim();
  if (isHyperdrive) {
    return {
      connectionString: cleaned,
      connectionTimeoutMillis: 8000,
      query_timeout: 12000,
    };
  }
  const isLocal =
    /localhost|127\.0\.0\.1|hyperdrive\.local/i.test(cleaned) ||
    cleaned.includes('sslmode=disable');
  if (isLocal) {
    return {
      connectionString: cleaned,
      connectionTimeoutMillis: 8000,
      query_timeout: 12000,
    };
  }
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
    connectionTimeoutMillis: 8000,
    query_timeout: 12000,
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

export function createPgDb(connectionString, { isHyperdrive = false } = {}) {
  const withClient = async (fn) => {
    const client = new Client(buildPgClientConfig(connectionString, isHyperdrive));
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
  let inTransaction = false;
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
      if (inTransaction) {
        return fn(this);
      }
      inTransaction = true;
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
      } finally {
        inTransaction = false;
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

export async function resolvePgConnectionInfo() {
  const cfEnv = getCloudflareEnv();
  if (cfEnv?.HYPERDRIVE?.connectionString) {
    return { connectionString: String(cfEnv.HYPERDRIVE.connectionString).trim(), source: 'hyperdrive', isHyperdrive: true };
  }
  if (cfEnv?.DB?.connectionString) {
    return { connectionString: String(cfEnv.DB.connectionString).trim(), source: 'hyperdrive', isHyperdrive: true };
  }
  const cfUrl = cfEnv?.DATABASE_URL || cfEnv?.SUPABASE_DB_URL || '';
  if (cfUrl) {
    return { connectionString: String(cfUrl).trim(), source: 'cf_env', isHyperdrive: false };
  }
  const procUrl =
    (typeof process !== 'undefined' && (process.env?.DATABASE_URL || process.env?.SUPABASE_DB_URL)) || '';
  if (procUrl) {
    return { connectionString: String(procUrl).trim(), source: 'process_env', isHyperdrive: false };
  }
  return { connectionString: '', source: 'none', isHyperdrive: false };
}

export async function resolvePgConnectionString() {
  const info = await resolvePgConnectionInfo();
  return info.connectionString;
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
    (typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers') ||
    typeof globalThis.WebSocketPair !== 'undefined'
  );
}

export async function getAppDb() {
  const pgInfo = await resolvePgConnectionInfo();
  if (pgInfo.connectionString) {
    return createPgDb(pgInfo.connectionString, { isHyperdrive: pgInfo.isHyperdrive });
  }

  if (isCloudflareWorkersRuntime()) {
    throw new Error(
      'Thiếu kết nối Hyperdrive (binding HYPERDRIVE) tới Supabase PostgreSQL. Vào Cloudflare Dashboard -> Storage & Databases -> Hyperdrive tạo cấu hình tới Supabase, rồi gắn binding tên HYPERDRIVE cho Worker happydays-center.'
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
