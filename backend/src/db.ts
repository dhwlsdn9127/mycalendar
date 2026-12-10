import pg from "pg";
import { config } from "./config.ts";
import { logger } from "./lib/logger.ts";

export type Db = pg.Pool | pg.PoolClient;

export const pool = new pg.Pool({
  connectionString: config.DATABASE_URL,
  connectionTimeoutMillis: 5000,
  max: 5, // shortcut: 서버리스 인스턴스당 연결 수 제한, 트래픽이 늘면 DB 풀러(PgBouncer)로 전환
});

pool.on("error", (err) => logger.error({ err }, "idle pg client error"));

export async function withTransaction<T>(
  fn: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  let broken: Error | undefined;
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackErr) {
      broken = rollbackErr as Error; // 연결이 망가졌으니 풀에서 폐기한다
    }
    throw err;
  } finally {
    client.release(broken);
  }
}
