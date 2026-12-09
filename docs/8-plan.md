# MyCalendar 작업 실행 계획 (WBS)

## 문서 정보

| 항목 | 내용 |
|------|------|
| 버전 | 0.1 |
| 작성일 | 2026-12-08 |
| 상태 | 초안 |
| 기준 문서 | [1-domain-definition.md](./1-domain-definition.md) v0.3 (Q 전부 확정), [2-prd.md](./2-prd.md) v0.4 (PQ 전부 확정), [3-user-scenario.md](./3-user-scenario.md) v0.2 (SQ-01~SQ-10 미결), [4-wireframes.md](./4-wireframes.md) v0.2 (WQ-01~WQ-06 미결), [5-project-principle.md](./5-project-principle.md) v0.1 (PPQ-01~PPQ-06 미결), [6-arch-diagram.md](./6-arch-diagram.md) v0.1, [7-erd.md](./7-erd.md) v0.1 (EQ-01 미결), [7-schema.sql](./7-schema.sql) |

| 버전 | 일자 | 변경 내용 |
|------|------|-----------|
| 0.1 | 2026-12-08 | 최초 작성 |

> 표기: **[가정]** 기준 문서에 근거가 없어 이 문서가 정한 작업 범위·순서·세부(이견이 없는 한 이대로 진행) / `(P1)` PRD 6.1의 P1 기능 Task. 일정이 밀리면 PRD 6.2 축소 순서 (1)에 따라 가장 먼저 뺀다.
> ID 규칙: Task ID는 단계별로 DB-01~, BE-01~, FE-01~을 쓴다. 재사용·재번호하지 않으며, 삭제 시 결번으로 둔다. 그 밖의 ID는 1~7번 문서의 것이다.
> 범위: 로컬 개발 환경에서 MVP(P0 전부 + P1)를 완성하는 데까지다. 배포·백업·모니터링·도메인 구매·운영 환경 설정(PR-52~PR-54, PPQ-05)과 P2(FR-18)는 제외한다.
> 순서: **[가정]** 단계는 시퀀셜이다. DB Task가 모두 끝나야 백엔드(DB-04 → BE-01), 백엔드가 모두 끝나야 프론트엔드(BE-15 → FE-01)를 시작한다. 단계 안에서는 선행 Task만 지키면 된다.
> 완료 공통 조건: 모든 Task는 해당 패키지의 `npm run check`(PR-34)가 통과해야 완료다. 각 Task에는 이 조건을 따로 쓰지 않는다.

## 착수 전 확인

Day1 착수 전 결정이 필요한 항목이다. 결정이 권장안과 다르면 해당 Task와 5~7번 문서를 먼저 고친다.

| ID | 결정할 내용 | 권장안 | 반영 Task |
|----|-------------|--------|-----------|
| PPQ-01 | 구현 언어 | 양쪽 TypeScript | DB-02 선행 조건 |
| PPQ-03 | 일정 기간 저장·전송 형식 | KST `date`+`time` 문자열(7-schema.sql이 이미 이 전제) | DB-03 선행 조건 |
| PPQ-04 | 캘린더 컴포넌트 | FullCalendar 표준 플러그인(MIT) | FE-01 완료 조건, FE-05 선행 조건 |
| SQ-02 | 로그인 유지 7일 기준 | 재발급마다 7일 다시 부여(슬라이딩) | BE-05·BE-06 선행 조건 |
| SQ-03 | 로그아웃 범위 | 현재 기기(`sid`)만 | BE-06 선행 조건 |
| SQ-05 | 목록 필터 결합 | 모든 조건 AND, 제공자 선택지에 '내 일정', 카테고리 조건은 내 일정에만 적용 | BE-09 선행 조건 |

- 차단 N 항목(PPQ-02·PPQ-06, SQ-01·SQ-04·SQ-06~SQ-10, WQ-01~WQ-06, EQ-01)은 권장안으로 진행한다. 7-schema.sql은 EQ-01 (a)를 이미 반영했다.
- 기술 확인(결정 아님): Node 26 타입 제거 실행(DB-02), `crypto` argon2 지원(BE-05), 라이브러리 호환성(BE-01, FE-01, RK-08).

## 단계 흐름

```mermaid
flowchart LR
    Q["착수 전 확인<br/>PPQ-01·03·04, SQ-02·03·05"] --> DB["DB 단계<br/>DB-01~DB-04"]
    DB -->|"DB-04 → BE-01"| BE["백엔드 단계<br/>BE-01~BE-15"]
    BE -->|"BE-15 → FE-01"| FE["프론트엔드 단계<br/>FE-01~FE-16"]
```

- **[가정]** PRD 6.2 마일스톤은 기능별 수직 진행을 전제로 하므로 이 계획에서는 다음 시점으로 대응한다. M1 = BE-10 + FE-07, M2 = FE-11, M3 = FE-16.

## Task 개요

| ID | 제목 | 선행 |
|----|------|------|
| DB-01 | 저장소 루트 설정과 로컬 PostgreSQL 18 준비 | 없음 |
| DB-02 | 백엔드 패키지 최소 골격과 마이그레이션 적용기 | DB-01 |
| DB-03 | 초기 스키마 마이그레이션 | DB-02 |
| DB-04 | 스키마 제약 검증 테스트와 테스트 DB 헬퍼 | DB-03 |
| BE-01 | API 앱 골격(설정·DB·에러·로깅·보안 헤더) | DB-04 |
| BE-02 | domain/recurrence 반복 회차 펼침 | BE-01 |
| BE-03 | domain/period·progress 기간 겹침과 진행 상태 | BE-02 |
| BE-04 | domain/shareTransitions 공유 상태 전이표 | BE-01 |
| BE-05 | 회원가입·로그인 | BE-01 |
| BE-06 | 인증 미들웨어·토큰 재발급·로그아웃 | BE-05 |
| BE-07 | 카테고리 API(이름 변경·삭제 P1 포함) | BE-06 |
| BE-08 | 일정 등록·상세·수정·삭제·완료와 가시성 쿼리 | BE-03, BE-07 |
| BE-09 | 일정 목록 필터·정렬 API | BE-08 |
| BE-10 | 캘린더 회차 조회 API | BE-08 |
| BE-11 | 공유 요청 생성·목록 API | BE-06 |
| BE-12 | 공유 승인·거절·취소·중지·구독 해제 API | BE-04, BE-07, BE-11 |
| BE-13 | 인가·가시성 통합 테스트 | BE-09, BE-10, BE-12 |
| BE-14 | (P1) 회원 탈퇴 API | BE-12 |
| BE-15 | 백엔드 마감 점검(성능·로그·계약) | BE-13, BE-14 |
| FE-01 | 프론트 패키지 골격과 공통 레이아웃 | BE-15 |
| FE-02 | API 클라이언트·타입·에러 문구 | FE-01 |
| FE-03 | 로그인·회원가입·세션 복원·로그아웃 | FE-02 |
| FE-04 | 카테고리 관리 화면과 표시 규칙 | FE-03 |
| FE-05 | 캘린더 뷰 어댑터(월/주/일, 회차 표시) | FE-04 |
| FE-06 | 일정 등록·수정 모달 | FE-05 |
| FE-07 | 일정 상세 모달(완료·삭제·읽기 전용) | FE-06 |
| FE-08 | 캘린더 표시 구분과 카테고리·제공자 체크박스 | FE-07 |
| FE-09 | 일정 목록 화면(필터·완료 토글·정렬) | FE-07 |
| FE-10 | 공유 요청 보내기·요청 목록 | FE-03 |
| FE-11 | 공유 승인(카테고리 선택) | FE-04, FE-10 |
| FE-12 | 모바일·태블릿 반응형 마감 | FE-08, FE-09, FE-11 |
| FE-13 | (P1) 캘린더 드래그 기간 변경 | FE-12 |
| FE-14 | (P1) 카테고리 이름 변경·삭제, 공유 요청 취소 | FE-12 |
| FE-15 | (P1) 계정 설정·회원 탈퇴 | FE-12 |
| FE-16 | 수동 인수 점검 | FE-13, FE-14, FE-15 |

## 1. 데이터베이스

### DB-01 저장소 루트 설정과 로컬 PostgreSQL 18 준비
- 수행 작업: 루트에 `.editorconfig`, `.prettierrc`, `.gitignore`(node_modules, dist, .env*, `.env.example` 제외), `README.md`(로컬 실행 절차)를 둔다. PostgreSQL 18을 로컬 설치 또는 Docker 컨테이너 1개로 띄우고, 개발 DB `mycalendar`와 테스트 DB `mycalendar_test`를 만든다.
- 선행 Task: 없음
- 관련: PR-32, PR-40, PR-60, PR-61
- 완료 조건:
  - [ ] 두 DB에 접속되고 `select version()`이 PostgreSQL 18.x다
  - [ ] README에 DB 기동·생성·접속 명령이 있고, 그대로 따라 하면 빈 DB 2개가 만들어진다
  - [ ] `.env` 파일이 git 추적 대상이 아니다(`git check-ignore` 확인)

### DB-02 백엔드 패키지 최소 골격과 마이그레이션 적용기
- 수행 작업: `backend/package.json`(스크립트 `migrate`, `test`, `check`), `tsconfig.json`(strict, noEmit, 타입 제거 실행 호환), `.env.example`(`DATABASE_URL`)을 만든다. `pg`를 설치한다. `scripts/migrate.ts`는 `migrations/*.sql`을 파일명 순으로 파일마다 트랜잭션 하나로 적용하고, `schema_migrations`에 기록하며, 이미 적용한 파일은 건너뛴다. **[가정]** 테스트 DB는 `.env.test`(커밋 안 함)의 `DATABASE_URL`로 고르고 Node `--env-file`로 읽는다.
- 선행 Task: DB-01, PPQ-01 결정
- 관련: PR-20, PR-40, PR-50, PR-60, RK-08
- 완료 조건:
  - [ ] Node 26에서 `node scripts/migrate.ts`가 빌드 없이 실행된다(안 되면 `tsx`로 바꾸고 PR-60과 다른 점을 README에 적음)
  - [ ] 빈 DB에서 실행하면 `schema_migrations`가 생기고, 다시 실행해도 변화가 없다
  - [ ] 오류가 있는 임시 SQL 파일은 롤백되고 이력에 남지 않는다(확인 후 임시 파일 삭제)
  - [ ] package-lock.json이 커밋되어 의존성 버전이 고정된다

### DB-03 초기 스키마 마이그레이션
- 수행 작업: `backend/migrations/0001_init.sql`을 7-schema.sql 내용으로 만든다. 적용기가 트랜잭션을 감싸므로 `BEGIN;`·`COMMIT;`만 뺀다. 개발·테스트 DB 양쪽에 적용한다.
- 선행 Task: DB-02, PPQ-03 결정
- 관련: PR-05, PR-50, PR-51, BR-05, BR-06, BR-21, BR-26, EQ-01
- 완료 조건:
  - [ ] 7-schema.sql과의 차이가 `BEGIN;`·`COMMIT;` 두 줄뿐이다
  - [ ] 두 DB에 테이블 6개(`users`, `categories`, `schedules`, `share_requests`, `share_request_categories`, `refresh_tokens`)와 `schema_migrations`가 있다
  - [ ] 인덱스·제약 이름이 7-erd 3절 표와 일치한다(`\d` 확인)

### DB-04 스키마 제약 검증 테스트와 테스트 DB 헬퍼
- 수행 작업: `backend/test/helpers.ts`에 테스트 DB 초기화 함수(전 테이블 `TRUNCATE ... RESTART IDENTITY CASCADE`)를 만든다. PGlite로 검증했던 임시 스크립트(scratchpad의 `ddlcheck/check.mjs`, 세션이 끝나면 사라질 수 있음)의 케이스를 `backend/test/schema.test.ts`(`node:test`)로 옮겨 실제 PostgreSQL 18 테스트 DB에서 돌린다. **[가정]** 이 테스트는 PR-30 표 밖이지만, PG19 결과를 PG18에서 확정하려고 둔다.
- 선행 Task: DB-03
- 관련: PR-05, PR-32, PR-35, PR-51, BR-05, BR-07, BR-08, BR-15, BR-20, Q-09, Q-23, RK-05
- 완료 조건:
  - [ ] 거부 케이스 통과: `login_id` 형식, `all_day`·시간 짝, 시작 > 종료, `decided_at` 짝, `token_hash` 32바이트, 남의 카테고리로 일정 삽입(복합 FK), 남의 카테고리 공유 연결(복합 FK), 일정이 남은 카테고리 삭제(RESTRICT)
  - [ ] 기본 카테고리 2개·같은 이름 카테고리·진행 중 공유 2개가 부분 UNIQUE 제약으로 거부된다
  - [ ] 탈퇴 순서 '일정 삭제 → 사용자 삭제'가 성공하고 categories·share_requests·share_request_categories·refresh_tokens 잔여 행이 0이다
  - [ ] 'users만 바로 삭제'의 PG18 결과를 확인해 기대값으로 고정한다(PG19 결과는 성공. 실패하면 BE-14는 일정 먼저 삭제 순서를 반드시 쓴다)
  - [ ] `npm test`가 테스트 DB만 쓰고 개발 DB 데이터를 건드리지 않는다

## 2. 백엔드

### BE-01 API 앱 골격(설정·DB·에러·로깅·보안 헤더)
- 수행 작업: `config.ts`(`DATABASE_URL`, `JWT_ACCESS_SECRET` 32바이트 이상, `APP_ORIGIN`, `PORT` 검증), `db.ts`(Pool, 트랜잭션 헬퍼), `lib/errors.ts`(AppError, PR-25 코드 상수), `lib/time.ts`(`nowKst()`), `lib/logger.ts`(pino, 마스킹), `middleware/errorHandler.ts`, `app.ts`(helmet, CORS, 요청 로거, `/v1` 라우터, 에러 처리), `server.ts`, `GET /health`. Express, zod, helmet, pino, supertest, ESLint, Prettier를 설치하고 `check` 스크립트(lint + `tsc --noEmit` + test)를 완성한다.
- 선행 Task: DB-04 (DB 단계 마지막 → 백엔드 첫 Task)
- 관련: PR-06, PR-34, PR-40, PR-41, PR-42, PR-47, PR-48, PR-49, NFR-05, NFR-10, RK-08
- 완료 조건:
  - [ ] 라이브러리가 Node 26에 설치·실행되고 lockfile에 고정된다(호환 안 되면 교체하고 5-project-principle 수정 요청)
  - [ ] 필수 환경 변수가 없거나 형식이 틀리면 프로세스가 0이 아닌 코드로 즉시 종료된다
  - [ ] `GET /health`가 DB 연결 상태에서 200이다
  - [ ] 처리하지 못한 예외는 500 `INTERNAL_ERROR`만 응답하고, 스택은 로그에만 남는다
  - [ ] `APP_ORIGIN` 외 출처의 CORS 사전 요청이 허용되지 않는다
  - [ ] `TZ=UTC`로 실행해도 `nowKst()`가 KST 날짜·시각을 돌려준다
  - [ ] `process.env` 접근이 `config.ts`(와 `scripts/migrate.ts`)에만 있다

### BE-02 domain/recurrence 반복 회차 펼침
- 수행 작업: `domain/recurrence.ts`에 일정(기간, 반복 규칙)과 조회 범위(from, to)를 받아 범위에 걸치는 회차 목록을 돌려주는 순수 함수를 만든다. 단위 테스트 `test/domain/recurrence.test.ts`(table-driven)를 쓴다.
- 선행 Task: BE-01
- 관련: BR-10, BR-12, BR-13, FR-07, FR-21, SC-05, Q-20, Q-31, PR-31, RK-03
- 완료 조건:
  - [ ] 단위 테스트 통과: 4개 주기, 1/31 매월은 2·4월 건너뜀, 2/29 매년은 평년 건너뜀, 반복 종료일 적용, 범위 밖 회차 없음, 범위 시작 전에 시작해 범위에 걸친 여러 날 회차 포함
  - [ ] 반복 없는 일정은 범위와 겹칠 때 회차 1개를 돌려준다
  - [ ] 입출력이 KST `YYYY-MM-DD`·`HH:mm` 문자열이고 `Date`의 로컬 시간대에 의존하지 않는다(`TZ=America/New_York`로 테스트해도 통과)

### BE-03 domain/period·progress 기간 겹침과 진행 상태
- 수행 작업: `domain/period.ts`에 기간 겹침 판정(경계 접촉 포함, 반복은 겹치는 회차가 하나라도 있으면 포함)과 반복 일정의 마지막 회차 종료 계산을 만든다. **[가정]** 조회 기간은 시작일 00:00 ~ 종료일 24:00(SQ-05 권장안). `domain/progress.ts`에 `now`를 인자로 받는 진행 상태 판정을 만든다. 단위 테스트 `period.test.ts`, `progress.test.ts`를 쓴다.
- 선행 Task: BE-02
- 관련: BR-25, BR-28, FR-09, FR-20, SC-08, SC-14, Q-04, Q-05, Q-06, Q-18, PR-06, PR-31, RK-03
- 완료 조건:
  - [ ] 진행 상태 테스트 통과: 완료 최우선, now = 시작/종료 경계에서 `IN_PROGRESS`, 종일 일정은 종료일 24:00 이후 `OVERDUE`(23:59는 `IN_PROGRESS`), 무한 반복은 `OVERDUE`가 되지 않음, 종료일 있는 반복은 마지막 회차 종료 뒤부터 `OVERDUE`
  - [ ] 기간 겹침 테스트 통과: 경계 접촉 포함, 반복 일정은 겹치는 회차가 있으면 포함(SC-14의 12/15 회차 예)
  - [ ] SC-08 사전 조건의 X·Y·Z 일정이 now = 2026-12-08 12:00에서 문서의 기대 상태와 같다

### BE-04 domain/shareTransitions 공유 상태 전이표
- 수행 작업: `domain/shareTransitions.ts`에 (현재 상태, 행위, 내 역할) → 다음 상태 또는 거부 사유(`FORBIDDEN`, `SHARE_INVALID_STATE`)를 돌려주는 전이표를 만든다. 행위는 `approve`·`reject`·`cancel`·`stop`·`unsubscribe`다(FR-18 카테고리 변경은 P2라 제외). 단위 테스트를 쓴다.
- 선행 Task: BE-01
- 관련: FR-13, FR-14, FR-15, FR-16, FR-17, UC-10, UC-11, UC-12, UC-14, UC-15, SC-10, SC-13, PR-08, PR-31
- 완료 조건:
  - [ ] 도메인 5.2의 허용 전이 5개만 통과한다(REQUESTED → APPROVED·REJECTED·CANCELED, APPROVED → STOPPED·UNSUBSCRIBED)
  - [ ] 행위자 불일치(요청자의 승인·거절·중지, 제공자의 취소·구독 해제)는 `FORBIDDEN`이다
  - [ ] 종료 상태 4개에서의 모든 행위는 `SHARE_INVALID_STATE`다
  - [ ] 상태 6개 × 행위 5개 × 역할 2개 전체 조합을 테스트가 덮는다

### BE-05 회원가입·로그인
- 수행 작업: `modules/auth`에 `POST /v1/auth/signup`, `POST /v1/auth/login`을 만든다. zod 검증(로그인ID 4~20자 `a-z0-9_`, 비밀번호 8~64자 영문+숫자, 이름 공백 제거 후 1~30자). 비밀번호 해시는 `crypto` argon2를 쓰고, 지원하지 않으면 `bcryptjs` + UTF-8 72바이트 초과 거부. 가입은 사용자 + 기본 카테고리 '기본' 생성을 트랜잭션 하나로 처리하고, **[가정]** 가입 응답도 로그인과 같이 토큰을 발급한다(SQ-01 자동 로그인). AT는 JWT HS256 15분(`sub`·`sid`), RT는 32바이트 무작위 값의 SHA-256 해시를 저장하고 7일 만료 쿠키로 전달한다. **[가정]** JWT 라이브러리는 `jose`를 쓴다. `middleware/rateLimit.ts`로 로그인을 IP당 분당 10회로 제한한다. 통합 테스트 `test/api/auth.test.ts`를 쓴다.
- 선행 Task: BE-01, SQ-02 결정
- 관련: FR-01, FR-02, UC-01, BR-05, BR-26, NFR-04, NFR-05, NFR-07, PR-02, PR-13, PR-43, PR-44, PR-45, PR-46, SC-01
- 완료 조건:
  - [ ] 가입 통합 테스트 통과: 기본 카테고리 정확히 1개 생성, 중복 로그인ID 409 `LOGIN_ID_TAKEN`, 형식 위반은 400 `VALIDATION_FAILED` + `fields`
  - [ ] 로그인 실패는 ID 없음·비밀번호 불일치 모두 같은 401 `AUTH_INVALID_CREDENTIALS`다
  - [ ] 같은 IP의 11번째 로그인 시도가 429 `RATE_LIMITED`다
  - [ ] 토큰 통합 테스트 통과: RT 쿠키 속성이 `HttpOnly; Secure; SameSite=Lax; Path=/v1/auth/refresh`이고 `Max-Age`가 7일이다
  - [ ] DB `password_hash`에 평문이 없고, 로그에 비밀번호·토큰이 남지 않는다
  - [ ] argon2/bcrypt 중 무엇을 썼는지 README에 적는다

### BE-06 인증 미들웨어·토큰 재발급·로그아웃
- 수행 작업: `middleware/authenticate.ts`(Bearer AT 검증, 알고리즘 명시, `req.userId`·`req.sid`), `POST /v1/auth/refresh`(Origin이 `APP_ORIGIN`인지 확인, 조건부 UPDATE로 rotation, 같은 `sid`로 새 RT 7일, 교체된 RT 재사용 시 그 `sid` 전부 삭제), `POST /v1/auth/logout`(현재 `sid` 행 삭제, 쿠키 제거), `GET /v1/me`를 만든다. **[가정]** Origin 불일치는 401 `AUTH_REFRESH_INVALID`로 응답한다.
- 선행 Task: BE-05, SQ-02·SQ-03 결정
- 관련: FR-02, NFR-05, PR-13, PR-43, PR-44, PPQ-06, SC-02
- 완료 조건:
  - [ ] 토큰 통합 테스트 통과: 변조 AT 401, 만료 AT 401 `AUTH_TOKEN_INVALID`
  - [ ] rotation 뒤 이전 RT로 재발급하면 401이고, 그 세션의 새 RT도 함께 무효가 된다(PPQ-06)
  - [ ] 로그아웃 뒤 그 RT로 재발급하면 401이고, 다른 `sid`의 RT는 계속 유효하다(SQ-03)
  - [ ] 쿠키 없는 재발급, Origin 불일치 재발급이 401이다
  - [ ] 인증 없는 `/v1/*` 업무 경로 요청이 401이다

### BE-07 카테고리 API(이름 변경·삭제 P1 포함)
- 수행 작업: `modules/categories`에 `GET /v1/categories`(내 카테고리, `category_id` 순, `isDefault`, **[가정]** SCR-07 표시용 `scheduleCount` 포함), `POST`(공백 제거 후 1~20자, 중복 409 `CATEGORY_NAME_TAKEN`)를 만든다. (P1) `PATCH /:id`(이름 변경), `DELETE /:id`(기본이면 409 `DEFAULT_CATEGORY_UNDELETABLE`, 소속 일정을 기본 카테고리로 옮긴 뒤 삭제를 트랜잭션 하나로)를 만든다.
- 선행 Task: BE-06
- 관련: FR-04, FR-05, UC-02, UC-13, BR-03, BR-05, BR-06, Q-07, Q-09, PR-13, PR-25, SC-03, SC-17
- 완료 조건:
  - [ ] 인가 통합 테스트 통과: 타인 카테고리 `PATCH`·`DELETE`가 404 `CATEGORY_NOT_FOUND`이고 데이터가 바뀌지 않는다
  - [ ] 같은 사용자 안의 같은 이름(앞뒤 공백 제거 후)은 409, 다른 사용자와는 허용된다
  - [ ] (P1) 일정 3개가 있는 카테고리를 삭제하면 3개 모두 기본 카테고리로 옮겨진다(수동 확인)
  - [ ] (P1) 기본 카테고리 삭제는 409, 이름 변경은 성공한다

### BE-08 일정 등록·상세·수정·삭제·완료와 가시성 쿼리
- 수행 작업: `schedules.repo`에 가시성 함수 하나(내 일정 + 내가 요청자인 `APPROVED` 공유의 공유 카테고리 일정, 제공자 정보 포함)를 만든다. `POST /v1/schedules`, `GET·PATCH·DELETE /v1/schedules/:id`, `PUT /v1/schedules/:id/completion`을 만든다. zod 검증: 제목 1~100자, 메모 1,000자 이하, `YYYY-MM-DD`·`HH:mm`, 종일이면 시간 `null`, `END_BEFORE_START`, `UNTIL_BEFORE_START`. 카테고리 미지정은 기본 카테고리(BR-04), 남의 카테고리는 404. 반복 해제(`recurrence: null`)를 허용한다(SQ-06). 상세 응답에 `progressStatus`, 카테고리 이름, 제공자 이름을 넣는다. 쓰기는 `owner_id = 나` 조건으로만 하고, 보이지만 소유자가 아니면 403 `FORBIDDEN`, 보이지 않으면 404 `SCHEDULE_NOT_FOUND`다.
- 선행 Task: BE-03, BE-07
- 관련: FR-06, FR-07, FR-08, FR-09, FR-10, UC-03, UC-04, UC-06, BR-02, BR-04, BR-07, BR-08, BR-09, BR-13, BR-28, PR-11, PR-14, PR-25, PR-26, SC-04, SC-06, SC-07
- 완료 조건:
  - [ ] 인가 통합 테스트 통과: 비공유 타인 일정의 `GET`·`PATCH`·`DELETE`·완료 변경이 404이고 데이터가 바뀌지 않는다
  - [ ] 시작 = 종료는 저장되고 시작 > 종료는 400 `fields.endDate = END_BEFORE_START`다
  - [ ] 반복 일정 수정·삭제가 1행에만 적용된다(BR-13, 수동 확인)
  - [ ] 응답의 일정 날짜·시간이 시간대 없는 문자열이다(PR-26)

### BE-09 일정 목록 필터·정렬 API
- 수행 작업: `GET /v1/schedules`를 만든다. SQL로 가시성·카테고리·제공자 조건을 거른 뒤 `domain`으로 진행 상태·기간 겹침을 거르고 정렬한다(PR-15). **[가정]** 쿼리: `mine=true`(내 일정), `providerId`(반복), `categoryId`(반복, 내 일정에만 적용), `progressStatus`(반복), `from`·`to`, (P1) `sort=start|end`·`order=asc|desc`. 선택하지 않은 조건은 적용하지 않고, 조건 사이는 AND다(SQ-05). 반복 일정은 1건이고 기간은 첫 회차다.
- 선행 Task: BE-08, SQ-05 결정
- 관련: FR-19, FR-20, FR-24, UC-07, BR-11, BR-16, BR-17, BR-22, BR-25, BR-27, PR-15, PR-24, SC-07, SC-08, SC-14
- 완료 조건:
  - [ ] 기간 겹침·진행 상태 판정이 BE-03 함수만 쓴다(SQL에 같은 규칙을 중복 구현하지 않음)
  - [ ] `from` > `to`, 허용 목록 밖 `sort` 값은 400이다
  - [ ] SC-14 데이터로 수동 확인: 제공자 B·C 선택 시 내 일정 제외, 12/10~12/16 기간에 경계 접촉 일정과 반복 일정 1건 포함, 12/17 일정 제외
  - [ ] 기본 정렬이 시작 일시 오름차순이다

### BE-10 캘린더 회차 조회 API
- 수행 작업: `GET /v1/calendar/occurrences?from&to`를 만든다. 날짜 형식, `from` ≤ `to`, **[가정]** 포함 일수 62일 이하를 검증한다. 가시성 쿼리 후보를 범위 안 회차로 펼치고, 진행 상태는 일정 단위로 한 번 판정한다. 응답 회차에는 `scheduleId`, 제목, 회차 기간, `allDay`, 반복 여부, 카테고리 ID·이름, `providerId`·제공자 이름, `progressStatus`를 넣는다.
- 선행 Task: BE-08
- 관련: FR-21, FR-22, UC-08, BR-12, BR-16, BR-17, PR-15, PR-24, SC-05, SC-15
- 완료 조건:
  - [ ] 62일 범위는 200, 63일 범위와 `from` > `to`는 400 `VALIDATION_FAILED`다
  - [ ] SC-05 데이터로 수동 확인: 12월 범위에 12/7·14·21·28, 1월 범위에 1/4·11·18·25 회차가 나온다
  - [ ] 반복 일정의 모든 회차가 같은 `progressStatus`다

### BE-11 공유 요청 생성·목록 API
- 수행 작업: `modules/shareRequests`에 `POST /v1/share-requests`(로그인ID 정확 일치 조회, 메시지 공백 제거 후 코드 포인트 1~200자, 자기 자신 400 `SHARE_SELF_REQUEST`, 없음 404 `TARGET_USER_NOT_FOUND`, 부분 UNIQUE 위반 409 `SHARE_ALREADY_ACTIVE`)와 `GET /v1/share-requests?box=received|sent`(요청 일시 내림차순, 상대 이름·로그인ID, 메시지, 상태, `+09:00` 요청 일시, 승인 건의 공유 카테고리)를 만든다. 통합 테스트 `test/api/shareRequests.test.ts`를 쓴다.
- 선행 Task: BE-06
- 관련: FR-11, FR-12, UC-09, UC-17, BR-14, BR-20, BR-21, Q-10, Q-16, PR-26, PR-46, SC-09, WQ-05
- 완료 조건:
  - [ ] 공유 요청 검증 통합 테스트 통과: 자기 자신 400, 진행 중 공유가 있으면 409, 메시지 0자 400·200자(줄바꿈 포함) 201·201자 400
  - [ ] 없는 로그인ID는 404, 대소문자가 다른 로그인ID는 일치로 보지 않는다
  - [ ] 요청자는 `sent`, 제공자는 `received`에서만 해당 건을 본다

### BE-12 공유 승인·거절·취소·중지·구독 해제 API
- 수행 작업: `POST /v1/share-requests/:id/approve|reject|cancel|stop|unsubscribe`를 만든다. 당사자가 아니면 404, 판정은 BE-04 전이표, DB 쓰기는 '읽은 상태와 같을 때만 UPDATE'(0행이면 409 `SHARE_INVALID_STATE`). 승인은 카테고리 1개 이상, 모두 제공자 소유인지 확인하고 상태 변경과 `share_request_categories` 저장을 트랜잭션 하나로 한다. **[가정]** 남의 카테고리 ID가 섞이면 404 `CATEGORY_NOT_FOUND`다. `decided_at`·`ended_at`은 7-erd 2.4를 따른다.
- 선행 Task: BE-04, BE-07, BE-11
- 관련: FR-13, FR-14, FR-15, FR-16, FR-17, UC-10, UC-11, UC-12, UC-14, UC-15, BR-15, BR-18, BR-21, PQ-05, PR-13, SC-10, SC-11, SC-12, SC-13
- 완료 조건:
  - [ ] 공유 상태 전이 통합 테스트 통과: 허용 전이 5개 성공, 행위자 불일치 403 `FORBIDDEN`, 종료된 건 409 `SHARE_INVALID_STATE`, 비당사자 404
  - [ ] 카테고리 0개 승인은 400이다
  - [ ] 같은 건에 승인과 취소를 동시에 보내면 하나만 성공하고 다른 하나는 409다
  - [ ] 거절·취소·중지·구독 해제 뒤 같은 상대에게 재요청이 성공한다(BR-21)

### BE-13 인가·가시성 통합 테스트
- 수행 작업: `test/api/visibility.test.ts`에 A·B·C 세 계정으로 목록·캘린더·상세 세 경로의 노출을 검증하고, 드러난 결함을 고친다.
- 선행 Task: BE-09, BE-10, BE-12
- 관련: BR-02, BR-15, BR-16, BR-19, NFR-06, NFR-12, RK-05, PR-14, PR-32, SC-10, SC-13, SC-19
- 완료 조건:
  - [ ] `REQUESTED`·거절·취소·중지·구독 해제 공유의 일정이 세 경로 모두에 없다(종료 직후 다음 요청부터)
  - [ ] `APPROVED` 공유에서 공유 카테고리 일정만 보이고 비공유 카테고리 일정은 없으며, 상세 직접 조회는 404다
  - [ ] 공유는 단방향이다(B에게 A의 일정이 없음)
  - [ ] 공유받은 일정의 수정·삭제·완료 변경이 403이다
  - [ ] 승인 뒤 제공자가 만든 새 카테고리, 비공유 카테고리로 옮긴 일정은 요청자에게 보이지 않는다

### BE-14 (P1) 회원 탈퇴 API
- 수행 작업: `DELETE /v1/me`를 만든다. 트랜잭션 하나로 해당 사용자의 `schedules`를 먼저 삭제한 뒤 `users`를 삭제하고(CASCADE), RT 쿠키를 지운다. **[가정]** 공유 요청 이력도 함께 삭제되고 같은 로그인ID 재가입을 허용한다(SQ-10 권장안).
- 선행 Task: BE-12
- 관련: FR-03, UC-18, Q-23, SQ-10, PR-13, PR-51, NFR-05, SC-21
- 완료 조건:
  - [ ] 탈퇴 통합 테스트 통과(PostgreSQL 18): SC-21 사전 조건에서 탈퇴 후 A의 목록·캘린더에 B 일정이 없고, C의 받은 요청에 B의 요청이 없다
  - [ ] 탈퇴한 사용자의 categories·share_requests·share_request_categories·refresh_tokens 잔여 행이 0이다
  - [ ] 탈퇴 전 발급된 모든 `sid`의 RT 재발급이 401이다
  - [ ] 같은 로그인ID로 다시 가입된다

### BE-15 백엔드 마감 점검(성능·로그·계약)
- 수행 작업: 규모 기준 데이터(사용자 1명의 내 일정 1,000개 + 구독 제공자 10명 × 1,000개, 일부 반복)를 개발 DB에 SQL로 채우고 응답 시간을 잰다. 로그 마스킹과 API 경로를 점검한다.
- 선행 Task: BE-13, BE-14
- 관련: NFR-01, NFR-04, NFR-06, PR-24, PR-30, PR-48
- 완료 조건:
  - [ ] 백엔드 `npm run check`가 오류 없이 통과하고 PR-30 표의 대상 8개가 모두 자동 테스트로 덮인다
  - [ ] 규모 기준 데이터에서 일정 목록·캘린더 월 범위 조회 p95 ≤ 500ms, 그 밖의 API p95 ≤ 300ms다(요청 로그의 소요 시간, 각 20회 이상). 넘으면 PR-15 순서로 개선한다
  - [ ] 로그에 `Authorization`, `Cookie`, `password`, `refreshToken` 값과 요청·응답 본문이 없다
  - [ ] PR-24의 경로(FR-18 제외)가 모두 구현되어 있다

## 3. 프론트엔드

### FE-01 프론트 패키지 골격과 공통 레이아웃
- 수행 작업: Vite + React 19 + TypeScript(strict)로 `frontend/`를 만들고 react-router, TanStack Query, FullCalendar 표준 플러그인(daygrid·timegrid·list·interaction)을 설치한다. ESLint(react-hooks), `check` 스크립트, `.env.example`(`VITE_API_BASE_URL`), `styles/`(브레이크포인트 768·1024px 변수), `components/`(Layout: 데스크톱 헤더 메뉴·사용자 메뉴, 모바일 하단 내비 4개 / Modal: 데스크톱 모달·모바일 전체 화면 / ErrorBanner / Skeleton), `router.tsx`(페이지 자리만)를 만든다. **[가정]** 스타일은 CSS Modules, UI 키트 없음.
- 선행 Task: BE-15 (백엔드 단계 마지막 → 프론트 첫 Task)
- 관련: PR-16, PR-17, PR-18, PR-34, PR-60, NFR-08, PPQ-04, WQ-01, WQ-02, RK-08
- 완료 조건:
  - [ ] `npm run build`가 통과하고 lockfile이 커밋된다
  - [ ] FullCalendar 표준 플러그인이 React 19에서 렌더링되고 MIT 라이선스임을 확인했다(안 되면 PPQ-04 대안으로 바꾸고 기록)
  - [ ] 360·768·1024·1440px에서 레이아웃에 가로 스크롤이 없고, 모바일은 하단 내비, 데스크톱은 헤더 메뉴가 보인다

### FE-02 API 클라이언트·타입·에러 문구
- 수행 작업: `api/client.ts`(AT 메모리 보관, Bearer 헤더, 401이면 재발급 1회 후 재시도, 동시 401은 재발급 요청 하나를 공유, 재발급 실패 시 AT 폐기 후 SCR-01), `api/types.ts`(백엔드 응답 기준), `api/auth.ts`·`categories.ts`·`schedules.ts`·`shareRequests.ts`, `lib/errorMessages.ts`(PR-25 코드 → 와이어프레임 문구), `lib/validation.ts`(길이·형식 상수)를 만든다.
- 선행 Task: FE-01
- 관련: FR-02, NFR-05, PR-07, PR-16, PR-19, PR-25, PPQ-06, SC-02
- 완료 조건:
  - [ ] AT가 localStorage·sessionStorage·쿠키 어디에도 저장되지 않는다
  - [ ] AT를 무효로 만든 상태에서 요청 3개를 동시에 보내면 재발급 요청은 1번이고 3개 모두 성공한다(개발자 도구 네트워크 탭)
  - [ ] PR-25 표의 모든 코드와 필드 코드에 문구가 있다
  - [ ] 컴포넌트·페이지에 직접 `fetch` 호출이 없다

### FE-03 로그인·회원가입·세션 복원·로그아웃
- 수행 작업: `features/auth`(AuthProvider: 앱 시작 시 재발급으로 세션 복원, useAuth), 라우트 가드(미인증 → SCR-01, 로그인 상태로 SCR-01 접근 → SCR-03), `LoginPage`(SCR-01), `SignupPage`(SCR-02: 포커스 이탈·제출 시 검증, 가입 후 자동 로그인 → SCR-03), 사용자 메뉴의 로그아웃을 만든다.
- 선행 Task: FE-02
- 관련: FR-01, FR-02, UC-01, BR-01, BR-26, NFR-05, NFR-07, SCR-01, SCR-02, SC-01, SC-02, SQ-01, SQ-04
- 완료 조건:
  - [ ] SC-01 1a·2a·2b·4a가 문서대로 동작한다(분당 10회 초과 시 `잠시 후 다시 시도하세요`)
  - [ ] 새로고침·탭 재열기 후에도 로그인 상태가 유지된다(SC-02 3)
  - [ ] 로그아웃 뒤 뒤로 가기·새로고침해도 앱 화면이 보이지 않는다(SC-02 4)
  - [ ] `document.cookie`로 RT를 읽을 수 없다

### FE-04 카테고리 관리 화면과 표시 규칙
- 수행 작업: `CategoryPage`(SCR-07: 추가 폼, 목록, 아이콘·이름·일정 수, 기본은 `(삭제 불가)`), `features/categories` 훅, `lib/display.ts`(첫 글자: 공백 제거 후 첫 문자·영문 대문자, 카테고리 색: 목록 순번, 제공자 색: 제공자 순번, 12색 이상 팔레트)를 만든다.
- 선행 Task: FE-03
- 관련: FR-04, FR-22, UC-02, BR-03, BR-06, BR-17, BR-24, Q-28, SCR-07, SC-03
- 완료 조건:
  - [ ] SC-03 1·1a·1b가 문서대로 동작하고 오류 문구가 SCR-07과 같다
  - [ ] 'work'는 'W', '업무'·'업무보고'는 둘 다 '업'이고 색이 다르다(SC-03 1c)

### FE-05 캘린더 뷰 어댑터(월/주/일, 회차 표시)
- 수행 작업: `features/calendar/CalendarView`에서만 FullCalendar를 import해 회차 응답을 라이브러리 형식으로 바꾼다. `CalendarPage`(SCR-03)에서 화면 기간이 바뀔 때마다 `GET /v1/calendar/occurrences`를 호출하고, 월/주/일 전환·이전·다음·오늘을 제공한다. 일정 클릭·날짜 칸 클릭 콜백을 노출한다. **[가정]** 데스크톱·태블릿 기본 뷰는 월 뷰(SQ-01).
- 선행 Task: FE-04, PPQ-04 결정
- 관련: FR-21, UC-08, BR-12, PR-18, PR-26, SCR-03, SC-05, SC-15
- 완료 조건:
  - [ ] SC-05 2~4가 캘린더에서 문서대로 보인다(목록 확인은 FE-09)
  - [ ] FullCalendar import가 `CalendarView` 한 파일에만 있다
  - [ ] 브라우저 시간대를 UTC·America/New_York으로 바꿔도 같은 날짜·시각에 표시된다(NFR-10)
  - [ ] 기간 이동 시 범위 밖 회차를 클라이언트가 계산하지 않는다(요청 범위 = 화면 범위)

### FE-06 일정 등록·수정 모달
- 수행 작업: `features/schedules/ScheduleFormModal`(SCR-05)을 만든다. 제목·카테고리(기본값 '기본')·종일(기본 선택)·시작/종료 날짜·시간·반복·반복 종료·메모, 글자 수 카운터, 즉시 검증, 서버 `fields` 오류 표시, 수정 모드 반복 안내 배너, 변경 후 닫기 확인. **[가정]** 날짜 선택기는 브라우저 기본 `<input type="date">`를 쓴다. 캘린더 날짜 칸·`일정 추가` 버튼에서 연다. 저장 성공 시 관련 쿼리를 무효화한다.
- 선행 Task: FE-05
- 관련: FR-06, FR-07, FR-08, UC-03, UC-04, BR-04, BR-07, BR-08, BR-10, BR-13, PR-17, PR-26, SCR-05, SC-01, SC-03, SC-05, SC-06, SQ-06
- 완료 조건:
  - [ ] SC-01 5·6·5a·5b, SC-03 2가 문서대로 동작한다
  - [ ] SC-05 1·1d, SC-06 2·3·3a가 문서대로 동작한다
  - [ ] 일정 날짜 문자열을 `Date`로 바꾸는 코드가 없다(PR-26, 코드 검토)
  - [ ] 저장 실패 시 입력값이 유지된다

### FE-07 일정 상세 모달(완료·삭제·읽기 전용)
- 수행 작업: `features/schedules/ScheduleDetailModal`(SCR-06)을 만든다. 모든 항목과 진행 상태 라벨, 소유자 전용 완료 토글(낙관적 갱신, 실패 시 되돌림)·수정(SCR-05)·삭제(확인 대화상자, 반복은 문구 추가), 공유받은 일정은 제공자 이름 + 읽기 전용, 403/404면 `볼 수 없는 일정입니다`. 캘린더 일정 클릭에서 연다.
- 선행 Task: FE-06
- 관련: FR-08, FR-09, UC-04, UC-06, BR-02, BR-13, BR-17, BR-28, Q-03, Q-17, NFR-12, PR-17, SCR-06, SC-04, SC-06, SC-07, SC-10
- 완료 조건:
  - [ ] SC-04 1~3·1a·2a가 문서대로 동작한다
  - [ ] 반복 일정의 어느 회차를 눌러도 같은 상세가 열리고, 완료 표시하면 모든 회차의 상태가 바뀐다(SC-07 2a)
  - [ ] 공유받은 일정 상세에 수정·삭제·완료 버튼이 없다(SC-10 5)
  - [ ] 공유가 종료된 뒤 열어 둔 일정을 누르면 `볼 수 없는 일정입니다`가 보인다(SC-13 2a)

### FE-08 캘린더 표시 구분과 카테고리·제공자 체크박스
- 수행 작업: `features/calendar/CalendarFilter`(내 카테고리·공유 제공자 체크박스, 처음 전체 선택, 컴포넌트 state)를 만들고, 받은 회차를 클라이언트에서 거른다. 내 일정은 `[첫 글자]제목` + 카테고리 색, 공유받은 일정은 제공자 이름 + 제공자 색, 반복은 `r` 표시. 제공자 목록은 보낸 요청 중 `APPROVED` 건에서 만든다. 빈 상태 문구 3종을 넣는다.
- 선행 Task: FE-07
- 관련: FR-22, FR-23, UC-08, BR-17, BR-23, BR-24, Q-22, Q-28, Q-30, PR-17, SCR-03, SC-15, SQ-01
- 완료 조건:
  - [ ] SC-15 1~5·4a·4b가 문서대로 동작한다
  - [ ] 체크 해제 시 서버 재요청 없이 즉시 숨겨진다
  - [ ] 공유 제공자가 없으면 `공유받는 일정이 없습니다. [공유 요청하기]`가 보인다

### FE-09 일정 목록 화면(필터·완료 토글·정렬)
- 수행 작업: `ScheduleListPage`(SCR-04)와 `features/schedules/ScheduleFilter`를 만든다. 필터: 공유 제공자(`내 일정` 포함, 승인 제공자만), 내 카테고리, 진행 상태, 기간, 조건 초기화. 행: 완료 토글(내 일정만, 낙관적), 아이콘+제목(반복 주기 표시), 기간, 제공자, 진행 상태. (P1) 정렬 컨트롤. 행 클릭 → SCR-06, `일정 추가` → SCR-05.
- 선행 Task: FE-07
- 관련: FR-09, FR-19, FR-20, FR-24, UC-06, UC-07, BR-11, BR-17, BR-22, BR-25, BR-27, SCR-04, SC-07, SC-08, SC-14, SQ-05
- 완료 조건:
  - [ ] SC-07 1~4·3a, SC-08 1~2가 문서대로 동작한다
  - [ ] SC-14 1~3·1a·2a·1b가 문서대로 동작한다(시작일 > 종료일 오류 문구 포함)
  - [ ] 반복 일정이 1건으로 보인다(SC-05 2)
  - [ ] (P1) 정렬 '종료 일시 내림차순'이 적용된다(SC-14 4)

### FE-10 공유 요청 보내기·요청 목록
- 수행 작업: `features/shareRequests/ShareRequestForm`(SCR-08: 로그인ID, 메시지, 공백 제거 후 글자 수 `n/200`, 서버 오류 문구), `ShareRequestsPage`(SCR-09: 받은/보낸 탭, 카드, 상태별 버튼, 거절·중지·구독 해제 확인 대화상자, 새로 고침, 빈 상태), 내비 `공유 요청 (N)` 배지(받은 `REQUESTED` 건수)를 만든다. `SHARE_INVALID_STATE`면 `이미 종료된 요청입니다` 후 목록을 다시 불러온다.
- 선행 Task: FE-03
- 관련: FR-11, FR-12, FR-14, FR-15, FR-16, UC-09, UC-11, UC-12, UC-14, UC-17, BR-14, BR-18, BR-20, BR-21, PR-47, SCR-08, SCR-09, SC-09, SC-11, SC-13, WQ-04, WQ-05
- 완료 조건:
  - [ ] SC-09 1~3·1a~1e가 문서대로 동작한다
  - [ ] SCR-09 상태별 행동 버튼 표대로만 버튼이 보인다(P1 `요청 취소`, P2 `카테고리 변경` 제외)
  - [ ] SC-11 1~3, SC-13 1·1a·1b가 문서대로 동작한다
  - [ ] 메시지 줄바꿈이 유지되고 HTML이 실행되지 않는다(`<script>` 입력으로 확인)

### FE-11 공유 승인(카테고리 선택)
- 수행 작업: `features/shareRequests/ApproveDialog`(SCR-10)를 만든다. 요청자·메시지, 내 카테고리 체크(처음 모두 미선택), 1개 이상일 때만 `승인` 활성, BR-15 안내 문구, 취소된 요청이면 안내 후 목록을 다시 불러온다.
- 선행 Task: FE-04, FE-10
- 관련: FR-13, UC-10, BR-15, BR-16, BR-19, PQ-05, Q-14, SCR-10, SC-10
- 완료 조건:
  - [ ] SC-10 1~5·1a·1b·3a·3b가 문서대로 동작한다(A·B 두 브라우저)
  - [ ] 승인 후 SCR-09 카드가 `승인` + `공유 카테고리: …`로 바뀐다

### FE-12 모바일·태블릿 반응형 마감
- 수행 작업: 모바일 캘린더 기본 일 뷰, 월 뷰 점·건수 축약(날짜 누르면 그 날 일 뷰), 모바일 주 뷰 날짜별 목록형, 태블릿 월 셀 2건 + `+N건`을 적용한다. 필터를 태블릿은 슬라이드 패널, 모바일은 하단 시트로 바꾼다(캘린더 즉시 반영, 목록은 `적용` 버튼). 폼·상세는 모바일 전체 화면, 승인은 하단 시트다.
- 선행 Task: FE-08, FE-09, FE-11
- 관련: NFR-08, FR-21, FR-23, PQ-07, RK-06, SCR-03, SCR-04, SC-18, SQ-09, WQ-02, WQ-03, WQ-06
- 완료 조건:
  - [ ] SC-18 1~7·6a가 360px에서 문서대로 동작한다
  - [ ] 360·768·1024·1440px에서 SCR-01~SCR-10에 가로 스크롤이 없다
  - [ ] 일정이 밀리면 PRD 6.2 축소 순서 (2)를 적용했는지 여부를 README에 적는다

### FE-13 (P1) 캘린더 드래그 기간 변경
- 수행 작업: 데스크톱(≥1024px) 월/주 뷰에서 내 비반복 일정만 드래그를 허용하고, 길이를 유지한 채 `PATCH /v1/schedules/:id`로 저장한다(낙관적 갱신, 실패 시 원위치 + 오류 배너). 공유받은 일정·반복 일정·터치 입력은 드래그를 막는다. 리사이즈·종일 전환은 지원하지 않는다(SQ-07).
- 선행 Task: FE-12
- 관련: FR-10, UC-05, BR-02, BR-08, BR-13, Q-29, PQ-07, PR-17, PR-18, RK-01, SCR-03, SC-16, SQ-07
- 완료 조건:
  - [ ] SC-16 1·2·1a·1b·1c가 문서대로 동작한다
  - [ ] 모바일·태블릿 폭과 터치 입력에서 일정이 끌리지 않는다

### FE-14 (P1) 카테고리 이름 변경·삭제, 공유 요청 취소
- 수행 작업: SCR-07 행 안 이름 변경, 삭제 확인 대화상자(이동 일정 수, 공유 중이면 경고 문구 추가)를 만든다. SCR-09 보낸 요청 `요청됨`에 `요청 취소`(확인 대화상자)를 추가한다.
- 선행 Task: FE-12
- 관련: FR-05, FR-17, UC-13, UC-15, BR-05, BR-06, Q-07, Q-09, Q-11, SCR-07, SCR-09, SC-12, SC-17, SQ-08
- 완료 조건:
  - [ ] SC-17 1~3·1a·2a·2b·2c가 문서대로 동작한다
  - [ ] SC-12 1·2·1a·1b가 문서대로 동작한다

### FE-15 (P1) 계정 설정·회원 탈퇴
- 수행 작업: `AccountPage`(SCR-11: 로그인ID·이름 표시, 영향 안내, 탈퇴 확인 대화상자)를 만들고 사용자 메뉴에 `계정 설정`을 연결한다. 탈퇴 성공 시 AT를 버리고 SCR-01로 이동한다.
- 선행 Task: FE-12
- 관련: FR-03, UC-18, Q-23, RK-07, SCR-11, SC-21
- 완료 조건:
  - [ ] SC-21 1~3·3a가 A·B·C 세 브라우저에서 문서대로 동작한다
  - [ ] 탈퇴한 계정의 다른 브라우저 세션이 다음 재발급 때 SCR-01로 이동한다

### FE-16 수동 인수 점검
- 수행 작업: 로컬 환경(API + SPA + DB)에서 P0 인수 조건과 PR-33 수동 체크리스트를 확인하고, 실패 항목은 해당 Task로 돌려 고친다. **[가정]** SC-19의 사전 조건 '배포 환경'은 배포 제외 범위라 로컬로 대신한다.
- 선행 Task: FE-13, FE-14, FE-15
- 관련: SC-19, NFR-02, NFR-08, NFR-09, NFR-10, PR-33, RK-04, RK-05
- 완료 조건:
  - [ ] SC-19 1~14가 두 브라우저에서 모두 통과한다(M2)
  - [ ] PRD 3장 P0 FR 18개의 인수 조건 체크박스가 모두 통과한다(M3)
  - [ ] 360·768·1024·1440px 네 폭에서 NFR-08 조건을 통과한다
  - [ ] 브라우저 시간대를 바꿔도 같은 일정이 같은 날짜·시각에 보인다(NFR-10)
  - [ ] 로그인 후 캘린더 표시까지 3초 이하다(데스크톱, 개발자 도구, 프로덕션 빌드 `vite preview`)
  - [ ] 최신 Chrome·Edge·Firefox·Safari(iOS 포함)에서 SC-19 핵심 단계(1·5·6·9)가 동작한다(NFR-09)
