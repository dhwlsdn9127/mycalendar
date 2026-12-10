import { z } from "zod";
import { addFieldIssue, text } from "../../lib/validation.ts";

export const createSchema = z.object({
  providerLoginId: text(1, Infinity),
  message: text(1, 200),
});

export const listQuerySchema = z.object({
  box: z.enum(["received", "sent"]),
});

export const approveSchema = z.object({
  categoryIds: z.array(z.unknown()).superRefine((ids, ctx) => {
    if (ids.length === 0) addFieldIssue(ctx, "REQUIRED");
    else if (
      !ids.every((v) => Number.isSafeInteger(v) && (v as number) >= 1) ||
      new Set(ids).size !== ids.length
    )
      addFieldIssue(ctx, "INVALID_FORMAT");
  }),
});
