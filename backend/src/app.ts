import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import cors from "cors";
import express from "express";
import helmetImport from "helmet";
import swaggerUi from "swagger-ui-express";
import { parse } from "yaml";
import { config } from "./config.ts";
import { pool } from "./db.ts";
import { logger } from "./lib/logger.ts";
import { errorHandler } from "./middleware/errorHandler.ts";
import { v1Router } from "./v1Router.ts";

// Vercel 빌드는 helmet 타입을 CJS(.d.cts)로 해석해 default가 네임스페이스가 되므로 두 경우 모두 받는다.
const helmet = ((helmetImport as unknown as { default?: unknown }).default ??
  helmetImport) as () => express.RequestHandler;

const app = express();

// Vercel 프록시 1단 뒤: 로그인 속도 제한이 실제 클라이언트 IP를 보게 한다.
app.set("trust proxy", 1);
app.use(helmet());
app.use(cors({ origin: [config.APP_ORIGIN], credentials: true }));

// 요청 로그(PR-48): 본문·헤더는 남기지 않는다.
app.use((req, res, next) => {
  const start = process.hrtime.bigint();
  const reqId = randomUUID();
  res.on("finish", () => {
    logger.info(
      {
        reqId,
        method: req.method,
        // baseUrl은 오류가 라우터 밖으로 나가면 비므로 원래 URL을 쓴다(쿼리는 제외)
        path: req.originalUrl.split("?")[0],
        status: res.statusCode,
        userId: req.userId,
        ms: Number(process.hrtime.bigint() - start) / 1e6,
      },
      "request",
    );
  });
  next();
});

app.use(express.json());

// 외부 리소스 점검 목록. 외부 API 등이 생기면 여기에 항목만 추가한다.
// 오류 내용은 응답에 싣지 않고 로그에만 남긴다.
const HEALTH_TIMEOUT_MS = 3000;
const healthChecks: Record<string, () => Promise<unknown>> = {
  database: () => pool.query("SELECT 1"),
};

async function runCheck(
  name: string,
  check: () => Promise<unknown>,
): Promise<[string, "up" | "down"]> {
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      check(),
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("timeout")),
          HEALTH_TIMEOUT_MS,
        );
      }),
    ]);
    return [name, "up"];
  } catch (err) {
    logger.error({ err, check: name }, "health check failed");
    return [name, "down"];
  } finally {
    clearTimeout(timer);
  }
}

app.get("/health", async (_req, res) => {
  const results = await Promise.all(
    Object.entries(healthChecks).map(([n, c]) => runCheck(n, c)),
  );
  const checks = Object.fromEntries(results);
  const ok = results.every(([, s]) => s === "up");
  res.status(ok ? 200 : 503).json({ status: ok ? "ok" : "down", checks });
});

// Swagger UI. Try it out이 접속한 서버를 향하도록 "/"를 첫 서버로 둔다.
const spec = parse(
  readFileSync(new URL("../swagger.yaml", import.meta.url), "utf8"),
);
spec.servers = [{ url: "/", description: "현재 서버" }, ...spec.servers];
app.use("/docs", swaggerUi.serve, swaggerUi.setup(spec));

app.use("/v1", v1Router);
app.use(errorHandler);

export { app };
export default app; // Vercel이 default export를 함수 엔트리로 쓴다
