import { pool, withTransaction } from "../../db.ts";
import {
  transitionShareRequest,
  type ShareAction,
} from "../../domain/shareTransitions.ts";
import { AppError } from "../../lib/errors.ts";
import { logger } from "../../lib/logger.ts";
import * as repo from "./shareRequests.repo.ts";

export async function create(
  userId: string,
  providerLoginId: string,
  message: string,
): Promise<repo.ShareRequestItem> {
  const providerId = await repo.findUserIdByLoginId(pool, providerLoginId);
  if (!providerId)
    throw new AppError("TARGET_USER_NOT_FOUND", "target user not found");
  if (providerId === userId)
    throw new AppError(
      "SHARE_SELF_REQUEST",
      "cannot send a share request to yourself",
    );
  let id: string;
  try {
    id = await repo.insert(pool, userId, providerId, message);
  } catch (err) {
    const e = err as { code?: string; constraint?: string };
    if (e.code === "23505" && e.constraint === "share_requests_active_uq")
      throw new AppError(
        "SHARE_ALREADY_ACTIVE",
        "an active share request already exists",
      );
    throw err;
  }
  logger.info({ shareRequestId: id }, "share request created");
  return (await repo.select(pool, "share_request_id", id))[0]!;
}

export const list = (userId: string, box: "received" | "sent") =>
  repo.select(pool, box === "sent" ? "requester_id" : "provider_id", userId);

export async function transition(
  userId: string,
  id: string,
  action: ShareAction,
  categoryIds?: number[],
): Promise<repo.ShareRequestItem> {
  const item = await withTransaction(async (c) => {
    const row = await repo.findForParty(c, id, userId);
    if (!row)
      throw new AppError("SHARE_REQUEST_NOT_FOUND", "share request not found");
    const role = String(row.provider_id) === userId ? "PROVIDER" : "REQUESTER";
    const r = transitionShareRequest(row.status, action, role);
    if ("error" in r)
      throw new AppError(
        r.error,
        r.error === "FORBIDDEN"
          ? "not allowed for this user"
          : "share request is not in a state that allows this action",
      );
    // UPDATE를 먼저 해 동시 요청의 패자가 409를 받게 한다.
    if (!(await repo.updateStatus(c, id, row.status, r.next)))
      throw new AppError(
        "SHARE_INVALID_STATE",
        "share request is not in a state that allows this action",
      );
    if (
      categoryIds &&
      (await repo.insertCategories(c, id, row.provider_id, categoryIds)) !==
        categoryIds.length
    )
      throw new AppError("CATEGORY_NOT_FOUND", "category not found");
    return (await repo.select(c, "share_request_id", id))[0]!;
  });
  logger.info(
    { shareRequestId: id, action, userId },
    "share request transitioned",
  );
  return item;
}
