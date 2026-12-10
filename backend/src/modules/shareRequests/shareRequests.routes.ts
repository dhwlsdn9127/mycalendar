import { Router } from "express";
import { AppError } from "../../lib/errors.ts";
import { parseOrThrow } from "../../lib/validation.ts";
import {
  approveSchema,
  createSchema,
  listQuerySchema,
} from "./shareRequests.schema.ts";
import type { ShareAction } from "../../domain/shareTransitions.ts";
import * as service from "./shareRequests.service.ts";

export const shareRequestsRouter = Router();

shareRequestsRouter.post("/share-requests", async (req, res) => {
  const { providerLoginId, message } = parseOrThrow(createSchema, req.body);
  res
    .status(201)
    .json(await service.create(req.userId, providerLoginId, message));
});

shareRequestsRouter.get("/share-requests", async (req, res) => {
  const { box } = parseOrThrow(listQuerySchema, req.query);
  res.json({ items: await service.list(req.userId, box) });
});

// bigint 범위를 넘는 id가 DB까지 가 500이 되지 않게 형식이 틀리면 404로 처리한다.
function shareRequestId(raw: string): string {
  if (!/^[1-9]\d{0,17}$/.test(raw))
    throw new AppError("SHARE_REQUEST_NOT_FOUND", "share request not found");
  return raw;
}

shareRequestsRouter.post(
  "/share-requests/:shareRequestId/approve",
  async (req, res) => {
    const id = shareRequestId(req.params.shareRequestId);
    const { categoryIds } = parseOrThrow(approveSchema, req.body);
    res.json(
      await service.transition(
        req.userId,
        id,
        "approve",
        categoryIds as number[],
      ),
    );
  },
);

for (const action of [
  "reject",
  "cancel",
  "stop",
  "unsubscribe",
] as const satisfies ShareAction[]) {
  shareRequestsRouter.post(
    `/share-requests/:shareRequestId/${action}`,
    async (req, res) => {
      const id = shareRequestId(req.params.shareRequestId);
      res.json(await service.transition(req.userId, id, action));
    },
  );
}
