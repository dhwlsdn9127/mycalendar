import { pino } from "pino";

export const logger = pino({
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      "password",
      "*.password",
      "refreshToken",
      "*.refreshToken",
    ],
    censor: "[REDACTED]",
  },
});
