import { fireEvent, screen } from "@testing-library/react";

// ScheduleFormModal 조회 도우미. 레이블이 바뀌면 여기만 고친다(SCR-05 구성요소 ①~⑨).
export const f = {
  dialog: () => screen.getByRole("dialog"),
  title: () => screen.getByLabelText(/제목/),
  category: () => screen.getByLabelText(/카테고리/) as HTMLSelectElement,
  allDay: () => screen.getByRole("checkbox", { name: /종일/ }) as HTMLInputElement,
  startDate: () => screen.getByLabelText(/^시작(일| 날짜)/) as HTMLInputElement,
  startTime: () => screen.getByLabelText(/^시작 시간/) as HTMLInputElement,
  // 반복 종료 라디오 '종료일'과 이름이 같아 date 입력만 고른다.
  endDate: () =>
    screen
      .getAllByLabelText(/^종료(일| 날짜)/)
      .find((el) => (el as HTMLInputElement).type === "date") as HTMLInputElement,
  endTime: () => screen.getByLabelText(/^종료 시간/) as HTMLInputElement,
  recurrence: () => screen.getByLabelText(/^반복$/) as HTMLSelectElement,
  untilNone: () => screen.getByRole("radio", { name: /종료 없음/ }) as HTMLInputElement,
  untilDateRadio: () => screen.getByRole("radio", { name: /^종료일/ }) as HTMLInputElement,
  untilDate: () => screen.getByLabelText(/반복 종료일/) as HTMLInputElement,
  memo: () => screen.getByLabelText(/메모/) as HTMLTextAreaElement,
  save: () => screen.getByRole("button", { name: /^저장/ }),
  cancel: () => screen.getByRole("button", { name: "취소" }),
};

/** date·time·긴 문자열 입력은 change 이벤트로 바로 넣는다. */
export const setValue = (el: HTMLElement, value: string) =>
  fireEvent.change(el, { target: { value } });
