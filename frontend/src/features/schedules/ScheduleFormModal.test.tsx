import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { queryKeys } from "../../api/queryKeys";
import type { Schedule } from "../../api/types";
import { AuthProvider } from "../auth/AuthProvider";
import { DEFAULT_CATEGORY, WORK_CATEGORY, mockCategoryServer } from "../../test/categories";
import { makeQueryClient } from "../../test/renderWithProviders";
import { f, setValue } from "../../test/scheduleForm";
import { mockScheduleWriteServer, sched, type ApiFail } from "../../test/schedules";
import { API_BASE, errorBody } from "../../test/fixtures";
import { server } from "../../test/server";
import { mockLoggedInServer } from "../../test/session";
import { ScheduleFormModal } from "./ScheduleFormModal";

type Props = Parameters<typeof ScheduleFormModal>[0];

async function setup(props: Partial<Props> = {}, opts: { fail?: ApiFail } = {}) {
  mockLoggedInServer();
  mockCategoryServer();
  const srv = mockScheduleWriteServer(opts);
  const onClose = vi.fn();
  const onSaved = vi.fn();
  const qc = makeQueryClient();
  const all = { mode: "create", onClose, onSaved, ...props } as Props;
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <AuthProvider>
          <ScheduleFormModal {...all} />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await screen.findByRole("option", { name: "업무" });
  return { srv, onClose, onSaved, qc, user: userEvent.setup() };
}

const recurring = (over: Partial<Schedule> = {}) =>
  sched({ recurrence: { frequency: "WEEKLY", untilDate: null }, ...over });

describe("ScheduleFormModal 등록 (SCR-05, SC-01 5·6)", () => {
  it("기본값: 제목 '일정 등록', 카테고리 '기본', 종일 선택, 시간 입력 숨김, 카운터 0", async () => {
    await setup({ defaultDate: "2026-12-10" });
    expect(screen.getByRole("dialog", { name: "일정 등록" })).toBeInTheDocument();
    expect(f.category()).toHaveDisplayValue("기본");
    expect(f.allDay()).toBeChecked();
    expect(screen.queryByLabelText(/시작 시간/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/종료 시간/)).not.toBeInTheDocument();
    expect(f.recurrence()).toHaveDisplayValue("없음");
    expect(screen.getByText("0/100")).toBeInTheDocument();
    expect(screen.getByText("0/1000")).toBeInTheDocument();
    expect(screen.queryByText(/반복 일정입니다/)).not.toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: /종료 없음/ })).not.toBeInTheDocument();
  });

  it("날짜 칸 클릭의 defaultDate가 시작일·종료일에 채워진다", async () => {
    await setup({ defaultDate: "2026-12-10" });
    expect(f.startDate()).toHaveValue("2026-12-10");
    expect(f.endDate()).toHaveValue("2026-12-10");
  });

  it("글자 수 카운터가 입력에 따라 갱신된다", async () => {
    const { user } = await setup({ defaultDate: "2026-12-10" });
    await user.type(f.title(), "회의");
    await user.type(f.memo(), "abc");
    expect(screen.getByText("2/100")).toBeInTheDocument();
    expect(screen.getByText("3/1000")).toBeInTheDocument();
  });

  it("제목만 입력해 저장하면 기본 카테고리의 종일 일정 본문이 전송되고 onSaved가 호출된다", async () => {
    const { user, srv, onSaved } = await setup({ defaultDate: "2026-12-10" });
    await user.type(f.title(), "  치과  ");
    await user.click(f.save());
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(srv.created).toHaveLength(1);
    const body = srv.created[0]!;
    expect(body).toMatchObject({
      title: "치과",
      allDay: true,
      startDate: "2026-12-10",
      endDate: "2026-12-10",
    });
    expect(body.startTime ?? null).toBeNull();
    expect(body.endTime ?? null).toBeNull();
    expect(body.categoryId ?? 1).toBe(1);
    expect(body.recurrence ?? null).toBeNull();
    expect(body.memo ?? null).toBeNull();
  });

  it("메모는 입력하면 본문에 실린다", async () => {
    const { user, srv, onSaved } = await setup({ defaultDate: "2026-12-10" });
    await user.type(f.title(), "치과");
    await user.type(f.memo(), "예약 확인");
    await user.click(f.save());
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(srv.created[0]).toMatchObject({ memo: "예약 확인" });
  });

  it("저장 성공 시 occurrences 쿼리가 무효화된다", async () => {
    const { user, qc, onSaved } = await setup({ defaultDate: "2026-12-10" });
    const key = queryKeys.occurrences("2026-11-29", "2027-01-09");
    qc.setQueryData(key, []);
    expect(qc.getQueryState(key)?.isInvalidated).toBe(false);
    await user.type(f.title(), "치과");
    await user.click(f.save());
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(qc.getQueryState(key)?.isInvalidated).toBe(true);
  });
});

describe("ScheduleFormModal 검증 (SC-01 5a·5b)", () => {
  it("제목이 비어 있거나 공백뿐이면 요청 없이 '제목을 입력하세요'", async () => {
    const { user, srv } = await setup({ defaultDate: "2026-12-10" });
    await user.click(f.save());
    expect(await screen.findAllByText("제목을 입력하세요")).not.toHaveLength(0);
    await user.type(f.title(), "   ");
    await user.click(f.save());
    expect(screen.getAllByText("제목을 입력하세요").length).toBeGreaterThan(0);
    expect(srv.created).toEqual([]);
  });

  it("제목 101자는 입력 즉시 '제목은 100자 이하입니다'이고 100자는 통과한다", async () => {
    const { user, srv, onSaved } = await setup({ defaultDate: "2026-12-10" });
    setValue(f.title(), "가".repeat(101));
    fireEvent.blur(f.title()); // 필드를 떠나는 즉시 검증(저장 클릭 전)
    expect(await screen.findByText("제목은 100자 이하입니다")).toBeInTheDocument();
    await user.click(f.save());
    expect(srv.created).toEqual([]);
    setValue(f.title(), "가".repeat(100));
    await waitFor(() =>
      expect(screen.queryByText("제목은 100자 이하입니다")).not.toBeInTheDocument(),
    );
    await user.click(f.save());
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });

  it("메모 1001자는 '메모는 1,000자 이하입니다'이고 저장되지 않는다", async () => {
    const { user, srv } = await setup({ defaultDate: "2026-12-10" });
    await user.type(f.title(), "치과");
    setValue(f.memo(), "a".repeat(1001));
    fireEvent.blur(f.memo());
    expect(await screen.findByText("메모는 1,000자 이하입니다")).toBeInTheDocument();
    await user.click(f.save());
    expect(srv.created).toEqual([]);
  });

  it("시작일이 종료일보다 늦으면 즉시 '시작이 종료보다 늦을 수 없습니다'이고 저장되지 않는다", async () => {
    const { user, srv } = await setup({ defaultDate: "2026-12-10" });
    await user.type(f.title(), "치과");
    setValue(f.endDate(), "2026-12-09");
    fireEvent.blur(f.endDate());
    expect(await screen.findByText("시작이 종료보다 늦을 수 없습니다")).toBeInTheDocument();
    await user.click(f.save());
    expect(srv.created).toEqual([]);
  });

  it("시간 지정에서 같은 날 시작 시간이 종료 시간보다 늦으면 같은 오류", async () => {
    const { user, srv } = await setup({ defaultDate: "2026-12-10" });
    await user.type(f.title(), "치과");
    await user.click(f.allDay());
    setValue(f.startTime(), "10:00");
    setValue(f.endTime(), "09:00");
    await user.click(f.save());
    expect(await screen.findByText("시작이 종료보다 늦을 수 없습니다")).toBeInTheDocument();
    expect(srv.created).toEqual([]);
  });

  it("시작 = 종료(같은 일시)는 저장된다(BR-08)", async () => {
    const { user, srv, onSaved } = await setup({ defaultDate: "2026-12-10" });
    await user.type(f.title(), "치과");
    await user.click(f.allDay());
    setValue(f.startTime(), "10:00");
    setValue(f.endTime(), "10:00");
    await user.click(f.save());
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(srv.created[0]).toMatchObject({ startTime: "10:00", endTime: "10:00" });
  });

  it("시작일을 종료일 뒤로 바꾸면 종료일이 시작일로 맞춰진다(SCR-05 ⑤)", async () => {
    await setup({ defaultDate: "2026-12-10" });
    setValue(f.startDate(), "2026-12-15");
    expect(f.endDate()).toHaveValue("2026-12-15");
  });
});

describe("ScheduleFormModal 종일·시간·카테고리 (SC-03 2, BR-07)", () => {
  it("종일을 해제하면 시작·종료 시간 입력이 나타나고 비워 저장하면 '시간을 입력하세요'", async () => {
    const { user, srv } = await setup({ defaultDate: "2026-12-10" });
    await user.type(f.title(), "주간 보고");
    await user.click(f.allDay());
    expect(f.startTime()).toBeInTheDocument();
    expect(f.endTime()).toBeInTheDocument();
    setValue(f.startTime(), "");
    setValue(f.endTime(), "");
    await user.click(f.save());
    expect((await screen.findAllByText("시간을 입력하세요")).length).toBeGreaterThan(0);
    expect(srv.created).toEqual([]);
  });

  it("다시 종일로 돌리면 시간 입력이 숨겨지고 본문의 시간은 null이다", async () => {
    const { user, srv, onSaved } = await setup({ defaultDate: "2026-12-10" });
    await user.type(f.title(), "치과");
    await user.click(f.allDay());
    setValue(f.startTime(), "09:00");
    setValue(f.endTime(), "10:00");
    await user.click(f.allDay());
    expect(screen.queryByLabelText(/시작 시간/)).not.toBeInTheDocument();
    await user.click(f.save());
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(srv.created[0]).toMatchObject({ allDay: true });
    expect(srv.created[0]!.startTime ?? null).toBeNull();
    expect(srv.created[0]!.endTime ?? null).toBeNull();
  });

  it("카테고리 '업무' + 09:00~10:00 시간 일정이 그대로 전송된다", async () => {
    const { user, srv, onSaved } = await setup({ defaultDate: "2026-12-10" });
    await user.type(f.title(), "주간 보고");
    await user.selectOptions(f.category(), "업무");
    await user.click(f.allDay());
    setValue(f.startTime(), "09:00");
    setValue(f.endTime(), "10:00");
    await user.click(f.save());
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(srv.created[0]).toMatchObject({
      title: "주간 보고",
      categoryId: 7,
      allDay: false,
      startDate: "2026-12-10",
      startTime: "09:00",
      endDate: "2026-12-10",
      endTime: "10:00",
    });
  });
});

describe("ScheduleFormModal 반복 (SC-05 1·1d)", () => {
  it("반복 '없음'이 아니면 반복 종료 선택이 나타나고 기본은 '종료 없음'", async () => {
    const { user } = await setup({ defaultDate: "2026-12-10" });
    await user.selectOptions(f.recurrence(), "매주");
    expect(f.untilNone()).toBeChecked();
    await user.selectOptions(f.recurrence(), "없음");
    expect(screen.queryByRole("radio", { name: /종료 없음/ })).not.toBeInTheDocument();
  });

  it.each([
    ["매일", "DAILY"],
    ["매주", "WEEKLY"],
    ["매월", "MONTHLY"],
    ["매년", "YEARLY"],
  ])("'%s' + 종료 없음 → recurrence {frequency: %s, untilDate: null}", async (label, freq) => {
    const { user, srv, onSaved } = await setup({ defaultDate: "2026-12-07" });
    await user.type(f.title(), "팀 회의");
    await user.selectOptions(f.recurrence(), label);
    await user.click(f.save());
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(srv.created[0]).toMatchObject({ recurrence: { frequency: freq, untilDate: null } });
  });

  it("종료일을 지정하면 untilDate로 전송된다", async () => {
    const { user, srv, onSaved } = await setup({ defaultDate: "2026-12-07" });
    await user.type(f.title(), "팀 회의");
    await user.selectOptions(f.recurrence(), "매주");
    await user.click(f.untilDateRadio());
    setValue(f.untilDate(), "2026-12-31");
    await user.click(f.save());
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(srv.created[0]).toMatchObject({
      recurrence: { frequency: "WEEKLY", untilDate: "2026-12-31" },
    });
  });

  it("반복 종료일이 시작일보다 앞서면 '반복 종료일은 시작일 이후여야 합니다'로 거부된다(1d)", async () => {
    const { user, srv } = await setup({ defaultDate: "2026-12-07" });
    await user.type(f.title(), "팀 회의");
    await user.selectOptions(f.recurrence(), "매주");
    await user.click(f.untilDateRadio());
    setValue(f.untilDate(), "2026-12-01");
    await user.click(f.save());
    expect(await screen.findByText("반복 종료일은 시작일 이후여야 합니다")).toBeInTheDocument();
    expect(srv.created).toEqual([]);
  });
});

describe("ScheduleFormModal 수정 모드 (SC-06 2·3·3a)", () => {
  it("수정 모드는 제목 '일정 수정', 기존 값이 채워지고 반복 일정이면 안내 배너가 보인다", async () => {
    await setup({ mode: "edit", initial: recurring({ memo: "메모" }) });
    expect(screen.getByRole("dialog", { name: "일정 수정" })).toBeInTheDocument();
    expect(
      screen.getByText(/반복 일정입니다. 수정하면 모든 회차에 적용됩니다/),
    ).toBeInTheDocument();
    expect(f.title()).toHaveValue("팀 회의");
    expect(f.memo()).toHaveValue("메모");
    expect(f.allDay()).not.toBeChecked();
    expect(f.startDate()).toHaveValue("2026-12-07");
    expect(f.startTime()).toHaveValue("10:00");
    expect(f.endTime()).toHaveValue("11:00");
    expect(f.recurrence()).toHaveDisplayValue("매주");
    expect(screen.getByText("4/100")).toBeInTheDocument();
  });

  it("반복이 아닌 일정은 안내 배너가 없다", async () => {
    await setup({ mode: "edit", initial: sched() });
    expect(screen.queryByText(/반복 일정입니다/)).not.toBeInTheDocument();
  });

  it("시간을 14:00~15:00으로 바꿔 저장하면 PATCH로 전송된다(2)", async () => {
    const { user, srv, onSaved } = await setup({ mode: "edit", initial: recurring() });
    setValue(f.startTime(), "14:00");
    setValue(f.endTime(), "15:00");
    await user.click(f.save());
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(srv.updated).toHaveLength(1);
    expect(srv.updated[0]!.id).toBe(1);
    expect(srv.updated[0]!.body).toMatchObject({ startTime: "14:00", endTime: "15:00" });
  });

  it("반복을 '매일'로 바꾸면 recurrence DAILY(3), '없음'이면 null(3a)", async () => {
    const a = await setup({ mode: "edit", initial: recurring() });
    await a.user.selectOptions(f.recurrence(), "매일");
    await a.user.click(f.save());
    await waitFor(() => expect(a.onSaved).toHaveBeenCalled());
    expect(a.srv.updated[0]!.body).toMatchObject({
      recurrence: { frequency: "DAILY", untilDate: null },
    });
  });

  it("반복을 '없음'으로 바꾸면 recurrence: null을 보낸다(3a)", async () => {
    const { user, srv, onSaved } = await setup({ mode: "edit", initial: recurring() });
    await user.selectOptions(f.recurrence(), "없음");
    await user.click(f.save());
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(srv.updated[0]!.body.recurrence).toBeNull();
  });

  it("시간 일정을 종일로 바꾸면 startTime·endTime을 null로 함께 보낸다(swagger)", async () => {
    const { user, srv, onSaved } = await setup({ mode: "edit", initial: sched() });
    await user.click(f.allDay());
    await user.click(f.save());
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(srv.updated[0]!.body).toMatchObject({ allDay: true, startTime: null, endTime: null });
  });

  it("종일 일정을 시간 지정으로 바꾸면 시간이 필수이고 값이 전송된다", async () => {
    const { user, srv, onSaved } = await setup({
      mode: "edit",
      initial: sched({ allDay: true, startTime: null as never, endTime: null as never }),
    });
    expect(f.allDay()).toBeChecked();
    await user.click(f.allDay());
    setValue(f.startTime(), "");
    setValue(f.endTime(), "");
    await user.click(f.save());
    expect((await screen.findAllByText("시간을 입력하세요")).length).toBeGreaterThan(0);
    expect(srv.updated).toEqual([]);
    setValue(f.startTime(), "09:00");
    setValue(f.endTime(), "10:00");
    await user.click(f.save());
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(srv.updated[0]!.body).toMatchObject({
      allDay: false,
      startTime: "09:00",
      endTime: "10:00",
    });
  });
});

describe("ScheduleFormModal 서버 오류·닫기", () => {
  it("서버 fields 오류가 필드별로 표시되고 입력값이 유지된다", async () => {
    const { user, onSaved } = await setup(
      { defaultDate: "2026-12-10" },
      {
        fail: {
          status: 400,
          code: "VALIDATION_FAILED",
          fields: { title: "TOO_LONG", memo: "TOO_LONG", endDate: "END_BEFORE_START" },
        },
      },
    );
    await user.type(f.title(), "치과");
    await user.type(f.memo(), "메모");
    await user.click(f.save());
    expect(await screen.findByText("제목은 100자 이하입니다")).toBeInTheDocument();
    expect(screen.getByText("메모는 1,000자 이하입니다")).toBeInTheDocument();
    expect(screen.getAllByText("시작이 종료보다 늦을 수 없습니다").length).toBeGreaterThan(0);
    expect(f.title()).toHaveValue("치과");
    expect(f.memo()).toHaveValue("메모");
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("시간 필드 오류(startTime REQUIRED)도 표시된다", async () => {
    const { user } = await setup(
      { defaultDate: "2026-12-10" },
      { fail: { status: 400, code: "VALIDATION_FAILED", fields: { startTime: "REQUIRED" } } },
    );
    await user.type(f.title(), "치과");
    await user.click(f.allDay());
    await user.click(f.save());
    expect(await screen.findByText("시간을 입력하세요")).toBeInTheDocument();
  });

  it("저장 실패(500)면 오류를 보이고 입력값·모달이 유지되며 onSaved는 호출되지 않는다", async () => {
    const { user, onSaved, onClose, qc } = await setup(
      { defaultDate: "2026-12-10" },
      { fail: { status: 500, code: "INTERNAL_ERROR" } },
    );
    const key = queryKeys.occurrences("2026-11-29", "2027-01-09");
    qc.setQueryData(key, []);
    await user.type(f.title(), "치과");
    await user.selectOptions(f.category(), "업무");
    await user.type(f.memo(), "메모");
    await user.click(f.save());
    expect((await screen.findAllByText("불러오지 못했습니다")).length).toBeGreaterThan(0);
    expect(f.title()).toHaveValue("치과");
    expect(f.category()).toHaveDisplayValue("업무");
    expect(f.memo()).toHaveValue("메모");
    expect(f.save()).toBeEnabled();
    expect(onSaved).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(qc.getQueryState(key)?.isInvalidated).toBe(false);
  });

  it("변경이 없으면 닫기·취소가 확인 없이 즉시 닫는다", async () => {
    const { user, onClose } = await setup({ defaultDate: "2026-12-10" });
    await user.click(f.cancel());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("저장하지 않고 나갈까요?")).not.toBeInTheDocument();
  });

  it("변경 후 취소하면 '저장하지 않고 나갈까요?' 확인을 보이고, 계속 편집하면 유지된다", async () => {
    const { user, onClose } = await setup({ defaultDate: "2026-12-10" });
    await user.type(f.title(), "치");
    await user.click(f.cancel());
    expect(await screen.findByText("저장하지 않고 나갈까요?")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: /계속/ }));
    expect(screen.queryByText("저장하지 않고 나갈까요?")).not.toBeInTheDocument();
    expect(f.title()).toHaveValue("치");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("변경 후 '나가기'를 확인하면 닫힌다", async () => {
    const { user, onClose } = await setup({ defaultDate: "2026-12-10" });
    await user.type(f.title(), "치");
    await user.click(f.cancel());
    await user.click(await screen.findByRole("button", { name: /나가기/ }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("Esc·닫기 버튼도 변경이 있으면 확인을 거친다", async () => {
    const { user, onClose } = await setup({ defaultDate: "2026-12-10" });
    await user.type(f.title(), "치");
    await user.keyboard("{Escape}");
    expect(await screen.findByText("저장하지 않고 나갈까요?")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("저장 중에는 저장 버튼이 비활성이고 중복 요청이 나가지 않는다", async () => {
    const { user, onSaved } = await setup({ defaultDate: "2026-12-10" });
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let posts = 0;
    server.use(
      http.post(`${API_BASE}/v1/schedules`, async () => {
        posts++;
        await gate;
        return HttpResponse.json(sched({ scheduleId: 99 }), { status: 201 });
      }),
    );
    await user.type(f.title(), "치과");
    await user.click(f.save());
    await waitFor(() => expect(f.save()).toBeDisabled());
    fireEvent.submit(f.title().closest("form")!);
    release();
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(posts).toBe(1);
  });
});

describe("ScheduleFormModal 카테고리 로딩 실패 (SCR-05)", () => {
  it("목록을 불러오지 못하면 오류와 [다시 시도]를 보이고 저장이 비활성이며 재시도로 복구된다", async () => {
    mockLoggedInServer();
    let fail = true;
    server.use(
      http.get(`${API_BASE}/v1/categories`, () =>
        fail
          ? HttpResponse.json(errorBody("INTERNAL_ERROR"), { status: 500 })
          : HttpResponse.json({ items: [DEFAULT_CATEGORY, WORK_CATEGORY] }),
      ),
    );
    const qc = makeQueryClient();
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <AuthProvider>
            <ScheduleFormModal
              mode="create"
              defaultDate="2026-12-10"
              onClose={vi.fn()}
              onSaved={vi.fn()}
            />
          </AuthProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const user = userEvent.setup();
    expect(await screen.findByText("불러오지 못했습니다")).toBeInTheDocument();
    expect(f.save()).toBeDisabled();
    fail = false;
    await user.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(await screen.findByRole("option", { name: "업무" })).toBeInTheDocument();
    expect(f.save()).toBeEnabled();
  });
});
