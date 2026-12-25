import { Pool, type PoolConfig } from 'pg';
import { LOG_MESSAGES } from '../constants/index.js';
import { env } from './env.js';
import { logger } from './logger.js';

const PG_POOL_DEFAULTS = {
  MAX_CONNECTIONS: 10,
  IDLE_TIMEOUT_MS: 30_000,
  CONNECTION_TIMEOUT_MS: 5_000,
} as const;

let poolClosed = false;

/**
 * Create a configured PostgreSQL connection pool bound to error logging.
 */
export function createPostgresPool(connectionString: string = env.databaseUrl): Pool {
  const config: PoolConfig = {
    connectionString,
    max: PG_POOL_DEFAULTS.MAX_CONNECTIONS,
    idleTimeoutMillis: PG_POOL_DEFAULTS.IDLE_TIMEOUT_MS,
    connectionTimeoutMillis: PG_POOL_DEFAULTS.CONNECTION_TIMEOUT_MS,
  };

  const pgPool = new Pool(config);

  pgPool.on('error', (err: Error) => {
    logger.error({ err }, LOG_MESSAGES.POSTGRES_POOL_ERROR);
  });

  return pgPool;
}

export const pool: Pool = createPostgresPool();

/**
 * Execute a lightweight query to verify PostgreSQL connectivity.
 */
export async function verifyPostgresConnection(): Promise<void> {
  await pool.query('SELECT 1');
  logger.info(LOG_MESSAGES.POSTGRES_CONNECTED);
}

/**
 * Close the shared PostgreSQL pool safely during graceful shutdown.
 */
export async function closePostgresPool(): Promise<void> {
  if (poolClosed) {
    return;
  }
  poolClosed = true;
  await pool.end();
  logger.info(LOG_MESSAGES.POSTGRES_CLOSED);
}
