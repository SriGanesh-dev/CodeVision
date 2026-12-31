import mysql, { type Pool, type PoolOptions } from 'mysql2/promise';

export const MAX_USERS = Number.parseInt(process.env.MAX_USERS ?? '500', 10) || 500;
export const MAX_PROGRESS_ITEMS_PER_USER =
  Number.parseInt(process.env.MAX_PROGRESS_ITEMS_PER_USER ?? '250', 10) || 250;

export function isMysqlConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim() || process.env.MYSQL_HOST?.trim());
}

function buildPoolOptions(): PoolOptions {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  const sslEnabled =
    process.env.MYSQL_SSL === 'true' ||
    Boolean(databaseUrl && /tidbcloud\.com|ssl=/i.test(databaseUrl));

  if (databaseUrl) {
    const url = new URL(databaseUrl);
    return {
      host: url.hostname,
      port: url.port ? Number.parseInt(url.port, 10) : 4000,
      user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      database: url.pathname.replace(/^\//, '') || 'test',
      waitForConnections: true,
      connectionLimit: 5, // Kept small for TiDB Serverless free tier
      queueLimit: 20,
      enableKeepAlive: true,
      ...(sslEnabled ? { ssl: { minVersion: 'TLSv1.2', rejectUnauthorized: true } } : {}),
    };
  }

  return {
    host: process.env.MYSQL_HOST?.trim() || '127.0.0.1',
    port: Number.parseInt(process.env.MYSQL_PORT ?? '4000', 10) || 4000,
    user: process.env.MYSQL_USER?.trim() || 'root',
    password: process.env.MYSQL_PASSWORD ?? '',
    database: process.env.MYSQL_DATABASE?.trim() || 'codevision',
    waitForConnections: true,
    connectionLimit: 5, // Kept small for free tier
    queueLimit: 20,
    enableKeepAlive: true,
    ...(process.env.MYSQL_SSL === 'true'
      ? { ssl: { minVersion: 'TLSv1.2', rejectUnauthorized: true } }
      : {}),
  };
}

let pool: Pool | null = null;
let schemaReady: Promise<void> | null = null;

export function getMysqlPool(): Pool {
  if (!pool) {
    pool = mysql.createPool(buildPoolOptions());
  }
  return pool;
}

/**
 * Single-row-per-user schema optimized for TiDB Serverless free tier:
 * all DSA progress is stored inside `progress_data` as a compact JSON array
 * of signed integers (+n = solved, -n = learning).
 */
export async function ensureMysqlSchema(): Promise<void> {
  if (!schemaReady) {
    schemaReady = (async () => {
      const db = getMysqlPool();
      await db.execute(`
        CREATE TABLE IF NOT EXISTS users (
          id VARCHAR(36) PRIMARY KEY,
          name VARCHAR(80) NOT NULL,
          email VARCHAR(191) NOT NULL UNIQUE,
          password_hash VARCHAR(128) NOT NULL,
          password_salt VARCHAR(64) NOT NULL,
          progress_data TEXT NOT NULL,
          created_at VARCHAR(40) NOT NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
      `);
    })().catch((err) => {
      schemaReady = null;
      throw err;
    });
  }
  return schemaReady;
}

export async function closeMysqlPool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
    schemaReady = null;
  }
}
