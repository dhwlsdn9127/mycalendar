import type { RequestHandler } from "express";
import { jwtVerify } from "jose";
import { config } from "../config.ts";
import { AppError } from "../lib/errors.ts";
import { logger } from "../lib/logger.ts";

declare module "express-serve-static-core" {
  interface Request {
    // shortcut: 공개 경로에서는 undefined, 인증 경로만 접근할 것
    userId: string;
    sid: string;
  }
}

const key = new TextEncoder().encode(config.JWT_ACCESS_SECRET);

export const authenticate: RequestHandler = async (req, _res, next) => {
  try {
    const m = /^Bearer (\S+)$/.exec(req.get("authorization") ?? "");
    if (!m) throw new Error("missing bearer");
    const { payload } = await jwtVerify(m[1]!, key, {
      algorithms: ["HS256"],
      requiredClaims: ["sub", "sid", "exp"],
    });
    if (!/^[1-9]\d*$/.test(payload.sub!) || typeof payload.sid !== "string")
      throw new Error("bad claims");
    req.userId = payload.sub!;
    req.sid = payload.sid;
    next();
  } catch {
    logger.warn({ path: req.baseUrl + req.path }, "authentication failed");
    next(
      new AppError("AUTH_TOKEN_INVALID", "access token is invalid or expired"),
    );
  }
};
