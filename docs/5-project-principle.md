# MyCalendar 프로젝트 구조 설계 원칙

## 문서 정보

| 항목 | 내용 |
|------|------|
| 버전 | 0.1 |
| 작성일 | 2026-12-08 |
| 상태 | 초안 |
| 기준 문서 | [1-domain-definition.md](./1-domain-definition.md) v0.3 (Q 전부 확정), [2-prd.md](./2-prd.md) v0.4 (PQ 전부 확정), [3-user-scenario.md](./3-user-scenario.md) v0.2 (SQ-01~SQ-10 미결), [4-wireframes.md](./4-wireframes.md) v0.2 (WQ-01~WQ-06 미결) |

| 버전 | 일자 | 변경 내용 |
|------|------|-----------|
| 0.1 | 2026-12-08 | 최초 작성 |

> 표기: **[결정]** 기준 문서에서 확정된 내용(근거 ID로 인용) / **[가정]** 기준 문서에 근거가 없어 이 문서가 제안하는 구조·도구 결정(대응 PPQ-xx가 있으면 거기서 확정, 없으면 이견이 없는 한 이대로 진행)
> ID 규칙: PR(원칙), PPQ(미결 사항)는 재사용·재번호하지 않으며, 삭제 시 결번으로 둔다. PR은 절마다 번호대를 나눈다(1절 PR-01~09, 2절 PR-10~19, 3절 PR-20~29, 4절 PR-30~39, 5절 PR-40~59, 6절 PR-60~). 비어 있는 번호는 해당 절에 원칙을 추가할 때 쓴다. R·BR·UC·Q는 도메인 정의서, G·KPI·FR·NFR·PQ·RK는 PRD, SC·SQ는 사용자 시나리오, SCR·WQ는 와이어프레임의 ID다.
> 범위: 구조, 경계, 규약, 인터페이스 형식까지만 정한다. API 엔드포인트 전체 명세, DB 스키마 상세, 화면 컴포넌트 내부 구현은 각 구현 단계에서 정한다.
> 라이브러리: 이름만 [가정]으로 정한다. 버전과 Node.js 26·React 19 호환성은 Day1 오전 골격 단계에서 확인하고 lockfile로 고정한다(RK-08). 호환되지 않으면 해당 라이브러리를 교체하고 이 문서를 고친다.

### 시스템 컨텍스트

```mermaid
flowchart LR
    W["웹 SPA - React 19<br/>app 하위 도메인"] -->|"HTTPS JSON, Bearer AT<br/>재발급만 RT 쿠키"| A["API 서버 1대 - Express<br/>api 하위 도메인"]
    M["모바일 앱 - 향후"] -.->|"같은 API, RT는 본문"| A
    A --> D[("PostgreSQL 18<br/>인스턴스 1개")]
```

## 1. 모든 스택 공통 최상위 원칙

| ID | 원칙 | 근거 |
|----|------|------|
| PR-01 | **가장 단순한 구조로 시작한다.** 구성은 SPA 1개, 모놀리식 API 1개, DB 1개다. 마이크로서비스, 이벤트 소싱·CQRS, 메시지 큐, DI 컨테이너, 헥사고날·포트/어댑터 계층, 리포지토리 인터페이스는 쓰지 않는다. **이유:** 개발 기간은 2일·1인이고, 서버 1대에 동시 접속 50명 규모다. 이런 구조는 배포 단위와 추상 계층만 늘리고 해결할 문제가 없다. | G-1, NFR-03, PQ-01 |
| PR-02 | **도메인 이벤트는 코드 이벤트로 만들지 않는다.** 도메인 정의서 6장의 이벤트는 서비스 함수 안에서 순서대로 처리한다. 예를 들어 '사용자가입됨'은 같은 트랜잭션에서 기본 카테고리를 생성하는 것으로 처리한다. 이벤트를 받을 외부 소비자(알림 등)가 없기 때문이다. | BR-05, Q-15 |
| PR-03 | **규칙의 기준은 서버 하나다.** 인가, 입력 검증, 진행 상태 판정, 반복 회차 펼침, 기간 겹침 판정은 서버에서만 확정한다. 클라이언트 검증은 즉시 피드백을 위한 것이며, 서버 응답으로 덮어쓴다. 향후 모바일 앱이 규칙을 다시 구현하지 않게 하려는 것이다. | NFR-06, NFR-12, PRD 1.4(모바일 재사용) |
| PR-04 | **파생 값은 저장하지 않는다.** 진행 상태와 발생 회차는 조회할 때 계산하고, 저장하는 값은 `completed`와 반복 규칙뿐이다. 이를 위한 캐시 테이블이나 배치 작업도 두지 않는다. | BR-11, BR-12, BR-28, 도메인 5.1 |
| PR-05 | **불변식의 마지막 방어선은 DB 제약이다.** 서비스에서 검증하더라도 유일성·존재성 규칙은 DB 제약으로 한 번 더 막는다. 기본 카테고리 1개, 카테고리 이름 중복 금지, 진행 중 공유 1개, 로그인ID 중복 금지가 대상이다. 동시 요청이 들어와도 규칙이 깨지지 않게 하려는 것이다. | BR-05, BR-06, BR-21, BR-26 |
| PR-06 | **시간은 KST 단일 기준이고, '현재 시각'은 주입받는다.** 판정 로직은 `now`를 인자로 받는 순수 함수로 만들어 시각을 고정한 채 테스트할 수 있게 한다. `now`는 서버의 `nowKst()` 한 곳에서만 만든다. | Q-21, NFR-10, RK-03, RK-04 |
| PR-07 | **API는 클라이언트 중립이다.** 웹 전용으로 처리하는 것은 Refresh Token 전달 방식(쿠키, 본문) 하나뿐이다. 응답에 화면 문구를 넣지 않고 에러 코드를 준다. 문구는 클라이언트가 정한다(PR-25). | NFR-05, PRD 1.4 |
| PR-08 | **P1·P2 기능을 위한 구조를 미리 만들지 않는다.** 확장 지점, 설정 옵션, 범용 추상화는 실제로 그 기능을 구현할 때 추가한다. 예외는 도메인 상태 모델처럼 이미 확정된 것이다. 예를 들어 공유 상태 6개(도메인 5.2)는 P0에서 모두 저장할 수 있게 둔다. | PRD 6.1 |
| PR-09 | **도메인 용어를 코드 이름에 그대로 쓴다.** 용어집(도메인 2장)의 영문명을 식별자로 쓰고, 동의어를 만들지 않는다(PR-22, PR-23). | 도메인 2장 |

## 2. 의존성/레이어 원칙

### 2.1 백엔드

| ID | 원칙 | 근거 |
|----|------|------|
| PR-10 | **[가정]** **기능 모듈 × 얇은 3계층 + 순수 도메인 함수** 구조를 쓴다. 의존 방향은 `routes → service → repo`이고, 각 계층은 `domain`을 사용할 수 있다. 역방향 import, 같은 계층 사이의 순환 import, `domain`에서 I/O(DB·HTTP·시계)를 쓰는 것은 금지한다. 계층 사이에 인터페이스나 클래스 계층은 두지 않고, 모듈 함수를 직접 import한다. | PR-01 |
| PR-11 | **계층별 책임** — `routes`: HTTP 파싱, 스키마 검증, 응답·상태 코드 변환. SQL과 비즈니스 규칙은 두지 않는다. `service`: 유스케이스 하나에 함수 하나(UC-xx)를 두고, 규칙 판정과 트랜잭션 경계를 맡는다. `repo`: 파라미터 바인딩 SQL만 담당하며 소유자·가시성 조건을 쿼리에 포함한다. `domain`: 진행 상태, 반복 펼침, 기간 겹침, 공유 상태 전이표를 담당하며 입출력이 없다. | NFR-06, PRD 5장 테스트 |
| PR-12 | **[가정]** 모듈은 바운디드 컨텍스트를 단순화해 `auth`(사용자·토큰), `categories`, `schedules`, `shareRequests`로 나눈다. 다른 모듈의 `service`·`repo` 함수를 직접 호출할 수 있지만, 순환 호출이 생기면 아래 계층(`repo`)으로 내려서 해결한다. | 도메인 3.1 |
| PR-13 | **트랜잭션 경계는 service가 정한다.** 여러 행을 바꾸는 유스케이스는 트랜잭션 하나로 처리한다. 대상: 가입 + 기본 카테고리 생성, 카테고리 삭제 + 일정을 기본 카테고리로 이동, 승인 + 공유 카테고리 저장, 탈퇴, 토큰 rotation. | BR-05, Q-09, FR-13, FR-03, NFR-05 |
| PR-14 | **가시성 판정 SQL은 한 곳에만 둔다.** '내가 볼 수 있는 일정'은 `schedules.repo` 안의 함수 하나로만 정의하고, 목록·캘린더·상세가 모두 이 함수를 쓴다. 정의: 내가 소유한 일정, 또는 내가 요청자인 `APPROVED` 공유의 공유 카테고리에 속한 일정. 쓰기 작업은 `owner_id = 나` 조건으로만 수행한다. 일정이 존재하지만 쓰기 권한이 없으면 응답 코드는 PR-25를 따른다. | BR-02, BR-16, BR-19, NFR-12, RK-05 |
| PR-15 | **[가정]** 목록 필터는 2단계로 처리한다. SQL에서 가시성·카테고리·제공자 조건으로 후보를 좁히고, 진행 상태와 기간 겹침(반복 포함)은 `domain` 함수로 거른 뒤 정렬한다. 같은 규칙을 SQL과 JS에 중복 구현하지 않으려는 것이다. 후보 상한은 사용자당 약 11,000행(내 일정 1,000개 + 구독 제공자 10명 × 1,000개)이다. NFR-01을 넘기면 비반복 일정의 기간 조건부터 SQL로 내린다. 캘린더 API는 조회 범위 안의 회차만 펼쳐서 돌려주고, 클라이언트는 반복을 계산하지 않는다. **[가정]** 캘린더 조회 범위는 최대 62일이며, 넘으면 400을 돌려준다. 무한 반복을 넓은 범위로 펼쳐 응답이 지연되는 것을 막기 위해서다. | BR-12, BR-22, BR-25, NFR-01, PQ-01, PR-03 |

### 2.2 프론트엔드

| ID | 원칙 | 근거 |
|----|------|------|
| PR-16 | **[가정]** 의존 방향은 `pages → features → api`이고, 어느 계층이든 `components`·`lib`를 쓸 수 있다. `pages`는 라우트 1개에 화면 1개(SCR-xx)로 대응하며 조립만 한다. HTTP 호출은 `api/`에서만 하고, 컴포넌트에서 직접 `fetch`하지 않는다. `components`는 도메인을 모르는 범용 UI다. | SCR-01~SCR-11 |
| PR-17 | **[가정]** 서버 상태는 TanStack Query 캐시로 관리한다. 변경 요청이 성공하면 관련 쿼리를 무효화해 다시 조회한다. 낙관적 갱신은 완료 토글과 드래그에만 쓰고, 실패하면 되돌린다. UI 상태(필터 체크, 뷰 종류)는 컴포넌트 state에 두고 전역 스토어 라이브러리는 쓰지 않는다. 새로고침하면 필터가 초기화되므로 영속화할 필요가 없다. | FR-09, FR-10, SQ-01 권장안, SCR-04 |
| PR-18 | **캘린더 라이브러리는 어댑터 하나로 격리한다.** `features/calendar/CalendarView` 한 파일에서만 라이브러리를 import한다. 라이브러리 용어(예: event)와 데이터 형식 변환은 이 파일 안에서 끝낸다. 호환성 문제로 라이브러리를 교체할 때 이 파일만 고치면 되게 하려는 것이다. | PQ-10, RK-08, PPQ-04 |

### 2.3 공유 코드 (프론트·백엔드)

| ID | 원칙 | 근거 |
|----|------|------|
| PR-19 | **[가정]** 공유 패키지(npm workspace 등)를 두지 않는다. 공유 후보는 세 가지이며 각각 이렇게 처리한다. ① API 타입: 프론트 `api/types.ts`에 직접 정의한다. ② 검증 상수(길이·형식): 양쪽에 중복해 두되 서버 값이 기준이다. ③ 도메인 계산: 서버에만 둔다(PR-03). **이유:** 공유할 양이 상수 십여 개 수준이라 워크스페이스·빌드 설정 비용이 더 크다. 모바일 앱은 공유 패키지를 쓰지 못해 결국 API 계약에 의존한다. **감수하는 비용:** 상수가 불일치할 수 있다. 서버 필드 오류 코드(PR-25)가 최종 판정이므로 영향은 UX 수준이다. | PQ-02, NFR-07, BR-14, PPQ-02 |
## 3. 코드/네이밍 원칙

| ID | 원칙 | 근거 |
|----|------|------|
| PR-20 | **[가정]** 프론트엔드와 백엔드 모두 TypeScript를 쓴다(`strict`). 식별자는 영어, 주석·커밋 메시지는 한국어도 허용한다. TS `enum`, 매개변수 프로퍼티처럼 타입 제거만으로 실행할 수 없는 문법은 쓰지 않는다. 문자열 유니언 타입으로 대신한다. Node 26의 타입 제거 실행(PR-60)과 호환되게 하려는 것이다. | PPQ-01 |
| PR-21 | 이름 규칙은 아래 표를 따른다. | - |
| PR-22 | 도메인 용어와 코드 용어는 아래 매핑을 따른다. 매핑에 없는 새 개념은 용어집에 먼저 추가한 뒤 코드에 쓴다. | 도메인 2장 |
| PR-23 | **금지어**: `event`(캘린더 어댑터 내부만 허용, PR-18), `task`·`todo`(일정은 `schedule`), `tag`(카테고리는 `category`), `subscription` 테이블(구독은 `share_requests`의 국면), `occurrence` 테이블(회차는 저장하지 않음), `status` 단독 사용(일정에서는 `progressStatus`, 공유에서는 `shareRequest.status`로 구분). | 도메인 2장, BR-11 |
| PR-24 | API 경로 규칙은 아래와 같다. | - |
| PR-25 | 에러 응답 형식과 코드 규칙은 아래와 같다. | NFR-06, PR-07 |
| PR-26 | **[가정]** API의 일시 표현은 다음과 같다. 일정 기간은 `YYYY-MM-DD` 날짜와 `HH:mm` 시간 문자열로 주고받는다(시간대 없음, KST로 해석). 종일 여부는 `allDay`이고, 종일이면 시간은 `null`이다. 시스템 시각(요청·결정·종료 일시)은 `+09:00` 오프셋을 붙인 ISO 8601이다. 프론트는 일정 날짜를 `Date`로 바꾸지 않는다. 브라우저 시간대 때문에 날짜가 하루 밀리는 문제를 구조적으로 막기 위해서다. | NFR-10, RK-04, Q-06, PPQ-03 |

### PR-21 이름 규칙

| 대상 | 규칙 | 예 |
|------|------|----|
| 폴더 | camelCase | `shareRequests/`, `features/calendar/` |
| React 컴포넌트 파일·컴포넌트 | PascalCase, 한 파일에 컴포넌트 1개 | `ScheduleFormModal.tsx` |
| 페이지 컴포넌트 | `<화면>Page` | `CalendarPage.tsx`(SCR-03) |
| 그 외 TS 파일 | camelCase. 백엔드 모듈 파일은 `<모듈>.<계층>.ts` | `schedules.service.ts`, `recurrence.ts` |
| 테스트 파일 | `<대상>.test.ts` | `progress.test.ts` |
| 변수·함수 | camelCase. 함수는 동사로 시작하고 불리언은 `is/has/can` 접두어를 붙인다 | `approveShareRequest`, `isDefault` |
| 훅 | `use` 접두어 | `useSchedules` |
| 타입 | PascalCase. `I` 접두어는 쓰지 않는다 | `Schedule`, `ProgressStatus` |
| 상수 | UPPER_SNAKE | `TITLE_MAX_LENGTH` |
| 상태 값(문자열 유니언·DB 값) | UPPER_SNAKE | `APPROVED`, `OVERDUE` |
| DB 테이블 | snake_case 복수형 | `share_requests` |
| DB 컬럼 | snake_case. PK는 `<단수>_id`, FK는 역할명 `_id`, 시각은 `_at` | `schedule_id`, `owner_id`, `requested_at` |
| DB 제약·인덱스 | `<테이블>_<컬럼>_<종류>`(`pk`·`fk`·`uq`·`idx`) | `categories_owner_id_name_uq` |
| API JSON 필드 | camelCase | `providerId`, `progressStatus` |
| 환경 변수 | UPPER_SNAKE. 프론트는 `VITE_` 접두어 | `DATABASE_URL`, `VITE_API_BASE_URL` |

### PR-22 도메인 용어 ↔ 코드 매핑

| 도메인 용어 | 코드(TS) | DB | 비고 |
|-------------|----------|----|------|
| 사용자 / 로그인ID | `User` / `loginId` | `users` / `login_id` | KPI 쿼리의 `users.user_id`와 일치(PRD 2장) |
| 소유자 | `ownerId` | `owner_id` | 일정·카테고리 공통 |
| 카테고리 / 기본 카테고리 | `Category` / `isDefault` | `categories` / `is_default` | |
| 일정 | `Schedule` | `schedules` | |
| 기간 | `start/endDate`, `start/endTime`, `allDay` | `start_date`, `start_time`, `end_date`, `end_time`, `all_day` | PPQ-03 |
| 반복 규칙 | `recurrence: { frequency, untilDate }` | `recurrence_frequency`, `recurrence_until` | `DAILY`·`WEEKLY`·`MONTHLY`·`YEARLY`, 없으면 `null` |
| 발생 회차 | `Occurrence` | (저장 안 함) | 캘린더 API 응답에만 쓴다 |
| 완료 여부 | `completed` | `completed` | |
| 진행 상태 | `progressStatus` | (저장 안 함) | `NOT_STARTED`·`IN_PROGRESS`·`DONE`·`OVERDUE`(도메인 5.1) |
| 공유 요청 / 공유(구독) | `ShareRequest` | `share_requests` | 하나의 애그리거트(도메인 2장 관계 정리) |
| 요청자(구독자) / 제공자 | `requesterId` / `providerId` | `requester_id` / `provider_id` | |
| 공유 요청 상태 | `ShareRequestStatus` | `status` | `REQUESTED`·`APPROVED`·`REJECTED`·`CANCELED`·`STOPPED`·`UNSUBSCRIBED`(도메인 5.2) |
| 공유 카테고리 | `sharedCategoryIds` | `share_request_categories` | 공유 요청 × 카테고리 연결 테이블 |
| 이유 메시지 | `message` | `message` | |
| 승인·거절·취소·중지·구독 해제 | `approve`·`reject`·`cancel`·`stop`·`unsubscribe` | - | 서비스 함수·API 동작 이름 |

### PR-24 API 경로 규칙

- **[가정]** 경로 앞에 버전 `/v1`을 붙인다. 배포된 모바일 앱은 강제로 갱신할 수 없으므로 호환성이 깨지는 변경은 `/v2`로 한다(PRD 1.4).
- 경로는 소문자 kebab-case 복수 명사를 쓰고, 상태 전이처럼 CRUD로 표현하기 어려운 행위는 `POST /<자원>/:id/<동사>`로 표현한다.
- 목록 필터·정렬은 쿼리 문자열로 받고, 복수 값은 같은 키를 반복한다(`?providerId=1&providerId=2`).

| 영역 | 대표 경로(예시) |
|------|------------------|
| 인증 | `POST /v1/auth/signup` · `login` · `refresh` · `logout` |
| 계정 | `GET /v1/me`, `DELETE /v1/me`(탈퇴, P1) |
| 카테고리 | `GET·POST /v1/categories`, `PATCH·DELETE /v1/categories/:id` |
| 일정 | `GET·POST /v1/schedules`, `GET·PATCH·DELETE /v1/schedules/:id`, `PUT /v1/schedules/:id/completion` |
| 캘린더 | `GET /v1/calendar/occurrences?from=YYYY-MM-DD&to=YYYY-MM-DD` |
| 공유 | `GET /v1/share-requests?box=received\|sent`, `POST /v1/share-requests`, `POST /v1/share-requests/:id/approve` · `reject` · `cancel` · `stop` · `unsubscribe`, `PUT /v1/share-requests/:id/categories`(P2) |
| 운영 | `GET /health` |

### PR-25 에러 응답 형식과 코드

- 형식: `{ "error": { "code": "CATEGORY_NAME_TAKEN", "message": "<개발자용 설명>", "fields": { "name": "TOO_LONG" } } }`. `fields`는 검증 오류일 때만 넣는다.
- 코드는 UPPER_SNAKE이고 `<대상>_<사유>` 형태다. 한 번 공개한 코드는 의미를 바꾸지 않는다(모바일 호환). 사용자 문구는 프론트 `lib/errorMessages.ts`가 코드에 문구를 대응시킨다. 문구는 와이어프레임의 것을 쓴다.
- 필드 코드: `REQUIRED`, `TOO_SHORT`, `TOO_LONG`, `INVALID_FORMAT`, `END_BEFORE_START`, `UNTIL_BEFORE_START`.

| HTTP | 코드(대표) | 근거 |
|------|-----------|------|
| 400 | `VALIDATION_FAILED`(+`fields`), `SHARE_SELF_REQUEST` | NFR-06, BR-08, BR-14, BR-20 |
| 401 | `AUTH_INVALID_CREDENTIALS`(어느 값이 틀렸는지 구분하지 않음), `AUTH_TOKEN_INVALID`(AT 만료·변조), `AUTH_REFRESH_INVALID` | FR-02, NFR-05 |
| 403 | `FORBIDDEN`: 볼 수는 있지만 소유자가 아님(공유받은 일정 수정 등) | FR-08, BR-02 |
| 404 | `SCHEDULE_NOT_FOUND`, `CATEGORY_NOT_FOUND`, `SHARE_REQUEST_NOT_FOUND`, `TARGET_USER_NOT_FOUND`: 없거나 나에게 보이지 않음(존재 여부를 노출하지 않음) | NFR-06, NFR-12, Q-16 |
| 409 | `LOGIN_ID_TAKEN`, `CATEGORY_NAME_TAKEN`, `DEFAULT_CATEGORY_UNDELETABLE`, `SHARE_ALREADY_ACTIVE`, `SHARE_INVALID_STATE`(이미 종료·전이 불가) | BR-26, BR-06, BR-05, BR-21, SC-13 |
| 429 | `RATE_LIMITED` | NFR-07 |
| 500 | `INTERNAL_ERROR`(상세는 로그에만 남김) | PR-48 |

## 4. 테스트/품질 원칙

| ID | 원칙 | 근거 |
|----|------|------|
| PR-30 | **자동 테스트는 아래 표의 대상에 한정하고, 반드시 작성한다.** 커버리지 수치 목표는 두지 않는다. 대상은 틀렸을 때 데이터 노출이나 계산 오류로 이어지는 곳이다. 나머지는 P0 인수 조건을 수동으로 확인한다. | PRD 5장 테스트, RK-03, RK-05 |
| PR-31 | **[가정]** `domain` 함수는 단위 테스트한다. `now`와 입력을 고정해 경계값을 표 형식(table-driven)으로 검증한다. 반복·진행 상태 테스트는 M1 완료 기준에 포함한다. | PRD 6.2 M1, PR-06 |
| PR-32 | **[가정]** 인가·공유·토큰은 실제 PostgreSQL을 쓰는 API 통합 테스트로 검증한다(테스트 전용 DB, 테스트마다 데이터 초기화). repo·DB는 목(mock)으로 대체하지 않는다. 검증 대상인 가시성 규칙이 SQL 안에 있기 때문이다(PR-14). | NFR-06, NFR-12 |
| PR-33 | 프론트엔드 자동 테스트는 MVP에서 두지 않는다. 반응형(4개 폭), 시간대를 바꾼 브라우저 확인, SC-19 두 계정 E2E는 수동 체크리스트로 확인한다. | NFR-08, NFR-10, SC-19 |
| PR-34 | **[가정]** 품질 게이트는 `npm run check`(lint + 타입 검사 + 테스트) 하나다. 배포 전에 각 패키지에서 통과해야 한다. 도구는 ESLint 권장 규칙(프론트는 react-hooks 규칙 추가), Prettier 기본 설정, `tsc --noEmit`이다. 규칙 커스터마이즈에 시간을 쓰지 않는다. | G-1 |
| PR-35 | **[가정]** 테스트 러너는 백엔드 Node 내장 `node:test`(의존성 없음)를 쓰고, HTTP 통합 테스트에는 `supertest`를 쓴다. 테스트에서 `app.ts`를 import하므로 서버를 따로 띄우지 않는다. | PR-60 |

### PR-30 반드시 자동 테스트할 대상

| 대상 | 핵심 케이스 | 수준 | 근거 |
|------|-------------|------|------|
| 진행 상태 파생 | 완료가 최우선. now = 시작/종료 경계에서 `IN_PROGRESS`. 종일 일정은 종료일 24:00 이후 `OVERDUE`. 무한 반복은 기한 초과가 되지 않음. 종료일 있는 반복은 마지막 회차가 끝난 뒤부터 기한 초과 | 단위 | 도메인 5.1, BR-28, Q-04~Q-06, SC-08 |
| 반복 회차 펼침 | 4개 주기. 1/31 매월 반복은 2·4월 건너뜀. 2/29 매년 반복은 평년 건너뜀. 반복 종료일 적용. 조회 범위 밖 회차는 만들지 않음. 범위 시작 전에 시작해 범위에 걸친 여러 날 회차 포함 | 단위 | BR-10, BR-12, FR-07, SC-05 |
| 기간 겹침 | 경계 접촉 포함. 반복 일정은 겹치는 회차가 하나라도 있으면 1건으로 포함 | 단위 | BR-25, SC-14 |
| 공유 상태 전이 | 도메인 5.2의 허용 전이만 통과하고 나머지는 거부. 행위자 불일치(요청자/제공자) 거부. 이미 종료된 건은 `SHARE_INVALID_STATE` | 단위 + 통합 | 도메인 5.2, SC-10 1b, SC-13 1b |
| 인가·가시성 | 타인 일정 수정·삭제는 403/404. `REQUESTED`·종료된 공유와 비공유 카테고리의 일정은 응답에 없음. 단방향 | 통합 | BR-02, BR-16, BR-19, NFR-06, NFR-12, RK-05 |
| 공유 요청 검증 | 자기 자신에게 요청 불가. 진행 중 공유가 있으면 중복 거부. 메시지 0자·200자(줄바꿈 포함)·201자 | 통합 | BR-14, BR-20, BR-21 |
| 토큰 | 변조·만료 AT는 401. rotation 뒤 이전 RT는 401. 로그아웃 뒤 RT는 401. RT 쿠키 속성(HttpOnly·Secure·SameSite·Path) | 통합 | NFR-05, FR-02 |
| 가입 | 기본 카테고리 정확히 1개 생성. 중복 로그인ID는 409 | 통합 | FR-01, BR-05, BR-26 |

## 5. 설정/보안/운영 원칙

| ID | 원칙 | 근거 |
|----|------|------|
| PR-40 | **설정은 환경 변수로만 받는다.** 백엔드는 시작할 때 `config.ts` 한 곳에서 읽고 검증하며, 값이 없거나 형식이 틀리면 즉시 종료한다. 코드의 다른 곳에서 `process.env`를 읽지 않는다. `.env.example`은 커밋하고 `.env`는 커밋하지 않는다. 프론트 환경 변수(`VITE_*`)는 빌드 결과물에 공개되므로 비밀값을 넣지 않는다. | NFR-05 |
| PR-41 | **비밀값**은 `DATABASE_URL`, `JWT_ACCESS_SECRET`(32바이트 이상 무작위) 두 개다. 호스팅의 환경 변수 기능에만 저장하고 저장소·로그·에러 응답에 남기지 않는다. JWT 비밀값을 교체하면 모든 Access Token이 무효가 된다. AT 만료가 15분이라 영향이 짧으므로 그대로 받아들인다. | NFR-03, NFR-05 |
| PR-42 | **CORS**는 출처 `APP_ORIGIN` 하나만 허용하고 `credentials: true`를 켠다. 와일드카드와 출처 반사(reflect)는 쓰지 않는다. | PQ-12, PRD 5장 배포 |
| PR-43 | **RT 쿠키**: `HttpOnly; Secure; SameSite=Lax; Path=/v1/auth/refresh`로 두고, `Domain` 속성은 지정하지 않는다. api 호스트 전용 쿠키로 두어 노출 범위를 최소화하려는 것이다. `Max-Age`는 RT 만료와 같게 한다. **[가정]** 쿠키로 오는 재발급 요청은 `Origin`이 `APP_ORIGIN`인지 추가로 확인한다. 같은 사이트 안의 다른 하위 도메인에서 위조 요청을 보내는 것을 막기 위해서다. | NFR-05, PQ-12 |
| PR-44 | **토큰** — AT: JWT HS256, 만료 15분, 클레임은 `sub`(userId)·`sid`(세션)·`iat`·`exp`. 검증할 때 알고리즘을 명시하고, 개인정보는 넣지 않는다. RT: JWT가 아닌 32바이트 무작위 문자열로 만들고, DB에는 SHA-256 해시만 저장한다(엔트로피가 높아 느린 해시가 필요 없음). 재발급할 때마다 트랜잭션 안에서 교체(rotation)한다. **[가정]** `sid`로 로그인 세션을 묶어 두고, 로그아웃은 현재 `sid`만 폐기한다(SQ-03 권장안). 탈퇴는 모든 세션을 폐기한다. 이렇게 하면 로그아웃 경로에 쿠키가 필요 없어 쿠키 경로를 재발급으로 한정할 수 있다. 재발급 시 새 RT에 7일 만료를 다시 준다(SQ-02 권장안). 이미 교체된 RT가 다시 들어오면 401을 주고, 그 세션 전체를 폐기한다(PPQ-06). 토큰 발급(service)과 전달 방식(웹은 쿠키, 모바일은 본문)은 분리한다. MVP에서는 웹 전달 방식만 구현한다. | NFR-05, FR-02, SQ-02, SQ-03 |
| PR-45 | **비밀번호 해시**: **[가정]** argon2id를 쓴다. Node 26 내장 `crypto`의 argon2 지원 여부를 Day1 오전에 확인하고, 지원하지 않으면 bcrypt(`bcryptjs`, 순수 JS라 네이티브 빌드 위험이 없음)를 쓴다. bcrypt를 쓸 경우 비밀번호가 UTF-8 72바이트를 넘으면 거부한다(bcrypt는 72바이트 이후를 무시하기 때문). 평문 비밀번호는 로그·에러에 절대 남기지 않는다. | NFR-04, NFR-07, RK-08 |
| PR-46 | **입력 검증**: 모든 요청 본문과 쿼리는 `routes`에서 스키마로 검증한다(**[가정]** `zod`). 정의하지 않은 필드는 거부하거나 버린다. 문자열은 앞뒤 공백을 제거한 뒤 길이를 잰다. **[가정]** 길이는 코드 포인트 기준이다(`[...s].length`, 이모지 1개 = 1자). 정렬 컬럼처럼 SQL 식별자가 되는 입력은 허용 목록으로 대응시킨다. SQL은 파라미터 바인딩만 쓴다. 로그인 시도는 IP당 분당 10회로 제한한다(**[가정]** `express-rate-limit`, 서버 1대라 메모리 저장소로 충분하다). 프록시 뒤에서는 `trust proxy`를 호스팅 구성에 맞게 설정해야 실제 클라이언트 IP를 얻는다. | NFR-06, NFR-07, BR-14, PQ-02 |
| PR-47 | **출력·헤더**: 사용자 입력(제목·메모·메시지)은 React 기본 이스케이프로만 출력하고 `dangerouslySetInnerHTML`은 쓰지 않는다. 메시지 줄바꿈은 CSS `white-space: pre-wrap`으로 표시한다. API에는 보안 헤더 미들웨어(**[가정]** `helmet`)를 기본 설정으로 적용한다. | NFR-06, SCR-09 |
| PR-48 | **로깅**: 구조화 JSON 로그를 stdout으로 남긴다(**[가정]** `pino`). 요청마다 요청 ID, 메서드, 경로 템플릿, 상태 코드, 소요 시간, userId를 기록한다. 소요 시간 로그로 NFR-01 p95를 측정한다. `Authorization`, `Cookie`, `password`, `refreshToken`은 마스킹한다. 요청·응답 본문(메모·메시지 등 개인정보)은 로그에 남기지 않는다. 처리하지 못한 예외는 스택과 함께 error 레벨로 남기고, 클라이언트에는 `INTERNAL_ERROR`만 준다. | NFR-01, NFR-04 |
| PR-49 | **시간대**: 도메인 계산은 `nowKst()`와 KST 날짜·시간 문자열로만 한다(PR-06, PR-26). 프로세스와 DB의 시간대 설정에 의존하지 않는다. 시스템 시각 컬럼은 `timestamptz`로 저장한다. | NFR-10, Q-21 |
| PR-50 | **마이그레이션**: `backend/migrations/NNNN_<설명>.sql` 형식의 SQL 파일을 쓰고, 앞으로만 적용한다. 이미 적용된 파일은 수정하지 않는다. 적용 이력은 `schema_migrations` 테이블에 기록한다. **[가정]** 도구는 쓰지 않고 `scripts/migrate.ts`(파일을 순서대로 트랜잭션 적용)로 처리한다. 배포 시 앱을 시작하기 전에 실행한다. 데이터를 지우는 변경은 실행 전에 덤프를 확인한다. | NFR-11, PR-05 |
| PR-51 | **DB 제약**(PR-05 구체화, **[가정]**): `users.login_id` UNIQUE. `categories (owner_id, name)` UNIQUE. `categories (owner_id) WHERE is_default` 부분 UNIQUE. `share_requests (requester_id, provider_id) WHERE status IN ('REQUESTED','APPROVED')` 부분 UNIQUE. 상태·주기 값은 CHECK 제약. `schedules.category_id`는 ON DELETE RESTRICT로 두어 카테고리를 삭제하려면 service가 일정을 먼저 기본 카테고리로 옮기게 한다. 사용자 삭제는 일정·카테고리·토큰·공유 요청까지 CASCADE한다(SQ-10 권장안). | BR-05, BR-06, BR-21, BR-26, Q-09, Q-23 |
| PR-52 | **배포**: 환경은 `local`과 `production` 두 개다(스테이징 없음, **[가정]**). 프론트는 정적 빌드 결과물을 app 하위 도메인에 올리고, API는 Node 프로세스 1개를 api 하위 도메인에 올리며, PostgreSQL은 인스턴스 1개다. 배포 순서는 `check` 통과 → 마이그레이션 → API → 프론트다. HTTPS는 호스팅이 종료(terminate)한다. `/health`로 DB 연결까지 확인한다. | NFR-03, NFR-05, PQ-09, PQ-12, PRD 6.2 |
| PR-53 | **도메인 전제**: app과 api는 **직접 소유한 같은 등록 도메인**의 하위 도메인이어야 한다. PaaS 기본 도메인은 공개 접미사 목록(Public Suffix List)에 올라 있는 경우가 많고, 그러면 같은 사이트로 인정되지 않아 `SameSite=Lax` RT 쿠키가 전송되지 않는다. 그래서 커스텀 도메인이 필요하다(PPQ-05). | PQ-12, NFR-05 |
| PR-54 | **백업**: 하루 1회 `pg_dump`, 7일 보관, 복구 리허설 1회. 호스팅이 자동 백업을 제공하면 그것을 우선 쓴다. | NFR-11 |

## 6. 디렉토리 구조

| ID | 원칙 | 근거 |
|----|------|------|
| PR-60 | **[가정]** **저장소 1개에 독립 패키지 2개**를 둔다(`frontend/`, `backend/`). 각 패키지가 자기 `package.json`·lockfile·스크립트를 가지며, npm workspaces나 Turborepo 같은 모노레포 도구는 쓰지 않는다. **이유:** 1인 개발이라 문서·코드·이슈를 한곳에서 관리하는 편이 낫고, 배포 대상이 둘로 나뉘어 있다(PRD 5장). 공유 패키지가 없으므로(PR-19) 워크스페이스로 얻을 이득이 없다. 루트에는 공통 설정 파일만 둔다. **[가정]** 백엔드는 Node 26의 TypeScript 타입 제거 실행으로 빌드 없이 실행한다. 지원이 불충분하면 `tsx`로 대체한다. 프론트는 Vite로 빌드한다. | PRD 5장 배포, RK-08, PPQ-01 |
| PR-61 | 새 폴더는 아래 트리에 역할이 없을 때만 만든다. 파일이 2개 미만이면 폴더를 만들지 않는다. 테스트 파일은 백엔드 `test/` 아래에 원본 경로를 따라 둔다. | PR-08 |

### 6.1 루트

```
mycalendar/
├── docs/                  기획·설계 문서(1~5번)
├── prompts/               작업용 프롬프트(기존 유지)
├── frontend/              React SPA 패키지(app 하위 도메인 배포)
├── backend/               Express API 패키지(api 하위 도메인 배포)
├── .editorconfig          공통 들여쓰기·줄바꿈
├── .prettierrc            공통 포맷 규칙(두 패키지가 상위 탐색으로 공유)
├── .gitignore             node_modules, dist, .env 제외
└── README.md              로컬 실행·배포 절차
```

### 6.2 백엔드

```
backend/
├── package.json           스크립트: dev, start, migrate, test, check
├── tsconfig.json          strict, noEmit, 타입 제거 실행 호환 설정
├── eslint.config.js       ESLint 설정
├── .env.example           필요한 환경 변수 목록(값 없음)
├── migrations/            NNNN_설명.sql 순방향 마이그레이션(PR-50)
├── scripts/
│   └── migrate.ts         마이그레이션 적용기
├── src/
│   ├── server.ts          프로세스 진입점(config 로드, listen)
│   ├── app.ts             Express 조립(보안 헤더·CORS·로거·라우터·에러 처리), 테스트에서 import
│   ├── config.ts          환경 변수 읽기·검증, 유일한 process.env 접근 지점
│   ├── db.ts              pg Pool, 트랜잭션 헬퍼
│   ├── middleware/
│   │   ├── authenticate.ts  Bearer AT 검증 → req.userId, req.sid
│   │   ├── rateLimit.ts     로그인 시도 제한(NFR-07)
│   │   └── errorHandler.ts  AppError → PR-25 형식, 그 외 → INTERNAL_ERROR
│   ├── lib/
│   │   ├── errors.ts      AppError, 에러 코드 상수
│   │   ├── time.ts        nowKst(), KST 날짜·시간 유틸
│   │   └── logger.ts      구조화 로거, 마스킹 설정
│   ├── domain/            순수 함수, I/O 없음
│   │   ├── progress.ts        진행 상태 파생(도메인 5.1)
│   │   ├── recurrence.ts      범위 내 회차 펼침(BR-10, BR-12)
│   │   ├── period.ts          기간 겹침·마지막 회차 종료(BR-25)
│   │   └── shareTransitions.ts 공유 상태 전이표(도메인 5.2)
│   └── modules/           기능 모듈마다 routes·service·repo·schema
│       ├── auth/          가입·로그인·재발급·로그아웃·탈퇴, refresh_tokens
│       ├── categories/    카테고리 CRUD, 삭제 시 일정 이동
│       ├── schedules/     일정 CRUD·완료, 목록 필터, 캘린더 회차, 가시성 쿼리(PR-14)
│       └── shareRequests/ 요청·승인·거절·취소·중지·해제, 공유 카테고리
└── test/
    ├── domain/            domain 단위 테스트(PR-31)
    ├── api/               실제 DB 통합 테스트(PR-32)
    └── helpers.ts         테스트 DB 초기화, 사용자·토큰 생성 헬퍼
```

### 6.3 프론트엔드

```
frontend/
├── package.json           스크립트: dev, build, preview, check
├── vite.config.ts         Vite 설정
├── tsconfig.json          strict
├── eslint.config.js       ESLint + react-hooks
├── .env.example           VITE_API_BASE_URL
├── index.html
└── src/
    ├── main.tsx           진입점, QueryClient·Router·AuthProvider 조립
    ├── router.tsx         라우트 정의, 인증 가드(미인증 → SCR-01)
    ├── api/
    │   ├── client.ts      fetch 래퍼, AT 메모리 보관, 401이면 재발급 1회(동시 요청 단일화) 후 재시도
    │   ├── types.ts       API 요청·응답 타입(PR-19)
    │   ├── auth.ts        인증 API 함수
    │   ├── categories.ts  카테고리 API 함수
    │   ├── schedules.ts   일정·캘린더 API 함수
    │   └── shareRequests.ts 공유 API 함수
    ├── pages/             라우트 1개 = 화면 1개, 조립만 담당
    │   ├── LoginPage.tsx          SCR-01
    │   ├── SignupPage.tsx         SCR-02
    │   ├── CalendarPage.tsx       SCR-03
    │   ├── ScheduleListPage.tsx   SCR-04
    │   ├── CategoryPage.tsx       SCR-07
    │   ├── ShareRequestsPage.tsx  SCR-09
    │   └── AccountPage.tsx        SCR-11(P1)
    ├── features/          도메인별 컴포넌트·훅(쿼리·뮤테이션)
    │   ├── auth/          AuthProvider(앱 시작 시 재발급으로 세션 복원, SC-02), useAuth
    │   ├── calendar/      CalendarView(라이브러리 어댑터, PR-18), CalendarFilter
    │   ├── schedules/     ScheduleFormModal(SCR-05), ScheduleDetailModal(SCR-06), ScheduleFilter, 훅
    │   ├── categories/    카테고리 목록·폼, 훅
    │   └── shareRequests/ ShareRequestForm(SCR-08), ApproveDialog(SCR-10), ShareRequestCard, 훅
    ├── components/        도메인을 모르는 공통 UI: Layout(헤더·하단 내비), Modal, ErrorBanner, Skeleton
    ├── lib/
    │   ├── errorMessages.ts 에러 코드 → 사용자 문구(PR-25)
    │   ├── display.ts     카테고리 첫 글자(BR-24), 카테고리·제공자 색 배정(BR-17, Q-28), 날짜 표시
    │   └── validation.ts  입력 길이·형식 상수와 즉시 검증(서버가 기준, PR-19)
    └── styles/            전역 CSS, 반응형 브레이크포인트 변수(NFR-08)
```

> 색 배정(`lib/display.ts`) **[가정]**: 저장하지 않는다. 카테고리는 내 카테고리 목록의 순번, 제공자는 제공자 목록의 순번으로 12색 이상 팔레트에서 고른다. 해시 방식은 첫 글자가 같은 카테고리끼리 색이 겹칠 수 있어 쓰지 않는다(Q-28). 팔레트 크기를 넘는 개수부터는 색이 반복된다.
> 스타일 **[가정]**: Vite 기본 기능인 CSS Modules를 쓰고 UI 키트는 도입하지 않는다. 와이어프레임이 시각 디자인을 정하지 않으므로(4-wireframes 1.1) 의존성을 늘리지 않는다.

## 7. 미결 사항

> 차단: Y = 해당 일정(Day) 착수 전 결정 필수. 새 미결 사항은 PPQ-07부터. 아래와 별개로 SQ-02·SQ-03(토큰 세션 구조, PR-44), SQ-05(목록 필터 결합, PR-15), SQ-10(탈퇴 시 CASCADE 범위, PR-51)은 권장안을 전제로 설계했다. SQ 결정이 달라지면 해당 PR을 함께 고친다.

| ID | 질문 | 선택지 | 권장안 | 영향 | 상태 | 결정 내용 | 차단 |
|----|------|--------|--------|------|------|-----------|------|
| PPQ-01 | 구현 언어는? | (a) 양쪽 TypeScript (b) 양쪽 JavaScript (c) 프론트만 TS | (a) — API 타입과 도메인 값(상태·주기 유니언)의 오타를 컴파일 단계에서 잡는다. Vite는 설정 없이 지원하고, 백엔드는 Node 타입 제거 실행으로 빌드 단계를 추가하지 않는다. 비용: 타입 작성 시간 | PR-20, PR-60, 전체 코드 | 미결 | - | Y (Day1) |
| PPQ-02 | 프론트·백엔드 공유 코드(타입·검증 상수)를 패키지로 둘 것인가? | (a) 두지 않음(중복 허용) (b) npm workspaces 공유 패키지 (c) 서버 OpenAPI 스키마에서 타입 생성 | (a) — 공유할 양이 적고, 모바일 앱은 어차피 API 계약에 의존한다. 서버 필드 오류 코드가 최종 판정 | PR-19, PR-60 | 미결 | - | N |
| PPQ-03 | 일정 기간의 저장·전송 형식은? | (a) KST 기준 `date`+`time` 컬럼과 문자열(시간대 없음) (b) `timestamptz` + ISO 8601 오프셋 | (a) — 단일 시간대(Q-21)에서 회차 계산이 날짜 단위로 단순해지고, 브라우저 시간대 변환 오류(RK-04)가 원천 차단된다. 비용: 다중 시간대가 필요해지면 데이터를 마이그레이션해야 함(현재 비범위) | PR-26, PR-49, PR-22, 스키마 | 미결 | - | Y (Day1) |
| PPQ-04 | 캘린더 오픈소스 컴포넌트는 무엇을 쓰는가? | (a) FullCalendar 표준 플러그인(daygrid·timegrid·list·interaction) (b) react-big-calendar | (a) — 월/주/일 뷰, 목록형 뷰(WQ-06 모바일 주 뷰), 드래그(FR-10)를 모두 제공한다. 확인 필요: 표준 플러그인의 MIT 라이선스(프리미엄 플러그인은 별도 라이선스), React 19 호환(RK-08) | PR-18, FR-10, FR-21~FR-23, PQ-10 | 미결 | - | Y (Day1) |
| PPQ-05 | 커스텀 도메인을 구매·사용하는가? | (a) 커스텀 도메인 1개 구매(app·api 하위 도메인) (b) PaaS 기본 도메인 사용 | (a) — (b)는 공개 접미사 목록 때문에 RT 쿠키가 크로스 사이트로 차단될 수 있어 PQ-12 전제가 깨진다. 비용: 도메인 연 사용료(호스팅 외 유료 항목, NFR-03 예산 확인 필요) | PR-53, PR-43, NFR-03, PQ-09, PQ-12 | 미결 | - | Y (Day1) |
| PPQ-06 | 이미 교체된 Refresh Token이 재사용되면? | (a) 401 + 해당 세션(`sid`) 전체 폐기 (b) 401만 | (a) — 탈취된 토큰 사용 가능성을 차단하는 표준 대응이고 구현은 쿼리 1개. 비용: 네트워크 재시도로 같은 RT가 두 번 오면 사용자가 다시 로그인해야 함(웹은 재발급 요청 단일화로 완화, 6.3 `api/client.ts`) | PR-44, NFR-05 | 미결 | - | N |
