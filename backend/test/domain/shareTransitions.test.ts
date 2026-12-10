// 공유 요청 상태 전이(도메인 정의서 5.2). 판정 순서: 종료 상태 -> 행위자 -> 출발 상태.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { transitionShareRequest } from "../../src/domain/shareTransitions.ts";
import type {
  ShareAction,
  ShareRequestStatus,
  ShareRole,
  ShareTransitionResult,
} from "../../src/domain/shareTransitions.ts";

const F = { error: "FORBIDDEN" } as const;
const I = { error: "SHARE_INVALID_STATE" } as const;
const n = (next: ShareRequestStatus): ShareTransitionResult => ({ next });

const ACTIONS: ShareAction[] = [
  "approve",
  "reject",
  "cancel",
  "stop",
  "unsubscribe",
];
const ROLES: ShareRole[] = ["PROVIDER", "REQUESTER"];

// [상태][행위] = [PROVIDER 결과, REQUESTER 결과]
const live: Record<
  "REQUESTED" | "APPROVED",
  Record<ShareAction, [ShareTransitionResult, ShareTransitionResult]>
> = {
  REQUESTED: {
    approve: [n("APPROVED"), F],
    reject: [n("REJECTED"), F],
    cancel: [F, n("CANCELED")],
    stop: [I, F],
    unsubscribe: [F, I],
  },
  APPROVED: {
    approve: [I, F],
    reject: [I, F],
    cancel: [F, I],
    stop: [n("STOPPED"), F],
    unsubscribe: [F, n("UNSUBSCRIBED")],
  },
};
const TERMINAL: ShareRequestStatus[] = [
  "REJECTED",
  "CANCELED",
  "STOPPED",
  "UNSUBSCRIBED",
];

describe("transitionShareRequest (5.2)", () => {
  let total = 0;
  let nexts = 0;
  let forbidden = 0;

  for (const status of ["REQUESTED", "APPROVED"] as const) {
    for (const action of ACTIONS) {
      ROLES.forEach((role, i) => {
        const expected = live[status][action][i]!;
        test(`${status} ${action} ${role}`, () => {
          assert.deepEqual(
            transitionShareRequest(status, action, role),
            expected,
          );
        });
        total++;
        if ("next" in expected) nexts++;
        else if (expected.error === "FORBIDDEN") forbidden++;
      });
    }
  }
  for (const status of TERMINAL) {
    for (const action of ACTIONS) {
      for (const role of ROLES) {
        test(`종료 상태 ${status} ${action} ${role} -> SHARE_INVALID_STATE`, () => {
          assert.deepEqual(transitionShareRequest(status, action, role), I);
        });
        total++;
      }
    }
  }

  test("조합 60, 전이 성공 5, FORBIDDEN 10", () => {
    assert.equal(total, 60);
    assert.equal(nexts, 5);
    assert.equal(forbidden, 10);
  });
});
