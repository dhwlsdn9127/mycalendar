import { rateLimit } from "express-rate-limit";
import { AppError } from "../lib/errors.ts";

// NFR-07: 로그인 시도는 IP당 분당 10회. 400·401도 횟수에 포함한다.
export const loginRateLimit = rateLimit({
  windowMs: 60_000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (_req, _res, next) =>
    next(new AppError("RATE_LIMITED", "too many login attempts")),
});
