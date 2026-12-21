import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env.SQL_HOST,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      max: 10,
      connectionTimeoutMillis: 15000,
      idleTimeoutMillis: 20000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10000,
    });

    global._postgresPool.on('error', (err: Error & { code?: string }) => {
      const msg = err?.message || String(err);
      const code = err?.code || '';
      const isExpectedIdleDisconnect =
        msg.includes('Connection terminated unexpectedly') ||
        msg.includes('Connection terminated') ||
        code === 'ECONNRESET' ||
        code === 'ETIMEDOUT' ||
        code === 'EPIPE' ||
        code === '57P01' ||
        code === '57P02' ||
        code === '57P03';

      if (isExpectedIdleDisconnect) {
        // Scale-to-zero Cloud SQL / proxies routinely close idle sockets;
        // pg.Pool automatically removes this client and reconnects on the next query.
        console.warn(`Idle SQL pool client disconnected (${code || msg}); will reconnect on next query.`);
        return;
      }

      console.error(`Unexpected error on idle SQL pool client: ${code ? `[${code}] ` : ''}${msg}`);
    });
  }
  return global._postgresPool;
};

const pool = createPool();

export const db = drizzle(pool, { schema });
