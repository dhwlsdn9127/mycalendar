import type { ErrorRequestHandler } from "express";
import { AppError, ERROR_STATUS } from "../lib/errors.ts";
import { logger } from "../lib/logger.ts";

export const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  if (err instanceof AppError) {
    const body = {
      code: err.code,
      message: err.message,
      ...(err.fields && { fields: err.fields }),
    };
    res.status(ERROR_STATUS[err.code]).json({ error: body });
    return;
  }
  // body-parser의 잘못된 JSON 본문
  if (err?.type === "entity.parse.failed") {
    res.status(400).json({
      error: { code: "VALIDATION_FAILED", message: "invalid JSON body" },
    });
    return;
  }
  logger.error({ err }, "unhandled error");
  res.status(500).json({
    error: { code: "INTERNAL_ERROR", message: "internal server error" },
  });
};
