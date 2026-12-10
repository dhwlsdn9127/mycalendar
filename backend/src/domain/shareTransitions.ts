import type { ErrorCode } from "../lib/errors.ts";

export type ShareRequestStatus =
  | "REQUESTED"
  | "APPROVED"
  | "REJECTED"
  | "CANCELED"
  | "STOPPED"
  | "UNSUBSCRIBED";
export type ShareAction =
  "approve" | "reject" | "cancel" | "stop" | "unsubscribe";
export type ShareRole = "REQUESTER" | "PROVIDER";
export type ShareTransitionResult =
  | { next: ShareRequestStatus }
  | { error: Extract<ErrorCode, "FORBIDDEN" | "SHARE_INVALID_STATE"> };

const TRANSITIONS: Record<
  ShareAction,
  { from: ShareRequestStatus; to: ShareRequestStatus; role: ShareRole }
> = {
  approve: { from: "REQUESTED", to: "APPROVED", role: "PROVIDER" },
  reject: { from: "REQUESTED", to: "REJECTED", role: "PROVIDER" },
  cancel: { from: "REQUESTED", to: "CANCELED", role: "REQUESTER" },
  stop: { from: "APPROVED", to: "STOPPED", role: "PROVIDER" },
  unsubscribe: { from: "APPROVED", to: "UNSUBSCRIBED", role: "REQUESTER" },
};

const TERMINAL: readonly ShareRequestStatus[] = [
  "REJECTED",
  "CANCELED",
  "STOPPED",
  "UNSUBSCRIBED",
];

// 판정 순서: 종료 상태 → 행위자 → 출발 상태
export function transitionShareRequest(
  status: ShareRequestStatus,
  action: ShareAction,
  role: ShareRole,
): ShareTransitionResult {
  const t = TRANSITIONS[action];
  if (TERMINAL.includes(status)) return { error: "SHARE_INVALID_STATE" };
  if (role !== t.role) return { error: "FORBIDDEN" };
  if (status !== t.from) return { error: "SHARE_INVALID_STATE" };
  return { next: t.to };
}
