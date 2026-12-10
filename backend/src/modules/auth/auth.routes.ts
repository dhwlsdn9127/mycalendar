import { Router, type Response } from "express";
import { config } from "../../config.ts";
import { AppError } from "../../lib/errors.ts";
import { parseOrThrow } from "../../lib/validation.ts";
import { authenticate } from "../../middleware/authenticate.ts";
import { loginRateLimit } from "../../middleware/rateLimit.ts";
import { loginSchema, signupSchema } from "./auth.schema.ts";
import * as service from "./auth.service.ts";

export const authRouter = Router();

const COOKIE_NAME = "refresh_token";
const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: "lax",
  path: "/v1/auth/refresh",
} as const;

function sendTokens(res: Response, status: number, t: service.Tokens): void {
  res.cookie(COOKIE_NAME, t.refreshToken, {
    ...COOKIE_OPTIONS,
    maxAge: config.REFRESH_TOKEN_TTL_SECONDS * 1000,
  });
  res.status(status).json({
    accessToken: t.accessToken,
    tokenType: "Bearer",
    expiresIn: config.JWT_ACCESS_TTL_SECONDS,
  });
}

authRouter.post("/auth/signup", async (req, res) => {
  const input = parseOrThrow(signupSchema, req.body);
  sendTokens(res, 201, await service.signup(input));
});

authRouter.post("/auth/login", loginRateLimit, async (req, res) => {
  const input = parseOrThrow(loginSchema, req.body);
  sendTokens(res, 200, await service.login(input));
});

authRouter.post("/auth/refresh", async (req, res) => {
  const rt = /(?:^|;\s*)refresh_token=([A-Za-z0-9_-]{43})(?:;|$)/.exec(
    req.headers.cookie ?? "",
  )?.[1];
  if (req.get("origin") !== config.APP_ORIGIN || !rt)
    throw new AppError("AUTH_REFRESH_INVALID", "refresh token is invalid");
  sendTokens(res, 200, await service.refresh(rt));
});

// clearCookie는 Express 5에서 Expires만 넣으므로 Max-Age=0으로 직접 지운다.
function clearRefreshCookie(res: Response): void {
  res.cookie(COOKIE_NAME, "", { ...COOKIE_OPTIONS, maxAge: 0 });
  res.status(204).end();
}

authRouter.post("/auth/logout", authenticate, async (req, res) => {
  await service.logout(req.userId, req.sid);
  clearRefreshCookie(res);
});

authRouter.get("/me", authenticate, async (req, res) => {
  res.json(await service.getMe(req.userId));
});

authRouter.delete("/me", authenticate, async (req, res) => {
  await service.withdraw(req.userId);
  clearRefreshCookie(res);
});
