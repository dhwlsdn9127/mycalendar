# MyCalendar 프론트엔드

Vite + React 19 + TypeScript(strict) + react-router + TanStack Query + FullCalendar. 구조·규칙은 `docs/5-project-principle.md` 6.3, 스타일은 `docs/9-style.md`.

## 실행

```bash
cp .env.example .env     # VITE_API_BASE_URL (기본 http://localhost:3000)
npm install
npm run dev              # http://localhost:5173 (포트 고정, 백엔드 APP_ORIGIN과 같아야 함)
npm run check            # lint + tsc + test(커버리지 90%)
npm run build
```

Node 26 이상. `.env`는 커밋하지 않는다. `VITE_*` 값은 빌드 결과물에 공개되므로 비밀값을 넣지 않는다.

## FullCalendar (PPQ-04, RK-08 확인 결과)

- 설치 버전: `@fullcalendar/react` 7.1.5 + `temporal-polyfill` 1.0.9 (2026-12-09 기준 npm `latest`).
- **React 19 호환**: peer `react ^17 || ^18 || ^19`. jsdom에서 daygrid·timegrid·list·interaction·classic 테마 플러그인을 켠 `<FullCalendar>`가 렌더링되고 이벤트 제목이 출력되는 것을 확인했다. 실제 브라우저 렌더링은 CalendarView 구현 Task에서 확인한다.
- **라이선스**: `@fullcalendar/react`, `@fullcalendar/core`, `@full-ui/headless-calendar`, `temporal-polyfill` 모두 MIT(패키지 LICENSE 확인). 표준 플러그인만 쓴다. 프리미엄(Scheduler) 기능은 쓰지 않는다.
- **v6와 패키지 구성이 다르다.** v7에서는 plugin이 `@fullcalendar/react` 안의 하위 경로다: `@fullcalendar/react/daygrid`, `/timegrid`, `/list`, `/interaction`, 스타일은 `@fullcalendar/react/skeleton.css`와 테마(`/themes/classic` 등). 별도 패키지 `@fullcalendar/{core,daygrid,timegrid,list,interaction}`는 v6(6.1.22)이며 v7 core와 peer가 맞지 않아 설치하지 않았다(패키지 README도 v7과 함께 설치하지 말라고 안내). ESLint 제한(`@fullcalendar/*`는 `CalendarView.tsx`만 import)은 하위 경로에도 적용된다.

## 규칙 요약

- `fetch`는 `src/api/client.ts`에서만 쓴다. Access Token은 그 파일의 모듈 메모리에만 있다(저장소·쿠키 금지).
- `console`은 `src/lib/logger.ts`만 쓴다(개발 모드에서만 출력).
- `dangerouslySetInnerHTML` 금지. 날짜·시간은 `Date`로 바꾸지 않고 문자열로 다룬다(PR-26).
- 브레이크포인트: 768px(태블릿), 1024px(데스크톱). `src/styles/tokens.css` 주석 참조.

## 캘린더 시간대 처리 (FE-05)

`CalendarView`는 FullCalendar에 `timeZone="UTC"`를 주고 일정 날짜를 `YYYY-MM-DD`/`YYYY-MM-DDTHH:mm`(오프셋 없음) 문자열 그대로 넘긴다. 변환이 없으므로 브라우저 시간대와 무관하게 같은 날짜·시각에 표시된다(PR-26). 날짜 연산은 `lib/dateString.ts`(문자열·정수)만 쓴다.

## 반응형 (FE-12)

- 브레이크포인트: 모바일 <768px, 태블릿 768~1023px, 데스크톱 ≥1024px. `lib/useMediaQuery.ts`의 `useBreakpoint()`가 구분한다.
- 모바일 캘린더는 처음 진입할 때만 일 뷰로 시작한다. 월 뷰는 날짜별 점(1~2건)·`N건`만 보이고 날짜를 누르면 그 날의 일 뷰로 간다. 주 뷰는 날짜별 목록(FullCalendar list)이다. 태블릿 월 셀은 2건 + `+N건`.
- 필터: 데스크톱 사이드바, 태블릿 슬라이드 패널, 모바일 하단 시트(`FilterSheet`, `Modal variant="panel"`). 캘린더는 즉시 반영, 일정 목록은 `적용`을 눌러야 반영된다.
- **PRD 6.2 축소 순서 (2)(모바일 월 뷰 축약 표시 단순화)는 적용하지 않았다.** 점·건수 축약, 일 뷰 이동, 주 뷰 목록형을 모두 구현했다.
- 360·768·1024·1440px에서 캘린더(월·주·일)·일정 목록·카테고리·공유 요청·계정 화면에 가로 넘침이 없는 것을 브라우저에서 확인했다(로그인·가입, 일정 폼·상세·승인 모달은 이 점검에서 열어 보지 않음).
