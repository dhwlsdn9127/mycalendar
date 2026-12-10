// 규모 기준 데이터를 개발 DB에 채운다(BE-15). perf_ 계정만 지우고 다시 만든다.
import { readFile } from "node:fs/promises";
import pg from "pg";
import { config } from "../src/config.ts";
import { hashPassword } from "../src/modules/auth/auth.service.ts";

const url = config.DATABASE_URL;
if (/\/[^/?]+_test(\?|$)/.test(url)) {
  console.error("테스트 DB에는 적용하지 않는다(.env 확인).");
  process.exit(1);
}

const PASSWORD = "PerfPass123";
const sql = await readFile(new URL("seed-scale.sql", import.meta.url), "utf8");
const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query("SELECT set_config('seed.hash', $1, false)", [
    await hashPassword(PASSWORD),
  ]);
  await client.query(sql);
  console.log("seed 완료: perf_main 1명 + 제공자 perf_p01~p10");
} catch (err) {
  await client.query("ROLLBACK").catch(() => {});
  console.error("seed 실패:", (err as Error).message);
  process.exitCode = 1;
} finally {
  await client.end();
}
process.exit();
