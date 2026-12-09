# MyCalendar 기술 아키텍처 다이어그램

## 문서 정보

| 항목 | 내용 |
|------|------|
| 버전 | 0.1 |
| 작성일 | 2026-12-08 |
| 상태 | 초안 |
| 기준 문서 | [1-domain-definition.md](./1-domain-definition.md) v0.3 (Q 전부 확정), [2-prd.md](./2-prd.md) v0.4 (PQ 전부 확정), [3-user-scenario.md](./3-user-scenario.md) v0.2 (SQ-01~SQ-10 미결), [4-wireframes.md](./4-wireframes.md) v0.2 (WQ-01~WQ-06 미결), [5-project-principle.md](./5-project-principle.md) v0.1 (PPQ-01~PPQ-06 미결) |

| 버전 | 일자 | 변경 내용 |
|------|------|-----------|
| 0.1 | 2026-12-08 | 최초 작성 |

> 표기: **[결정]** 기준 문서에서 정한 내용(근거 ID로 인용) / **[가정]** 기준 문서에 근거가 없어 이 문서가 제안하는 흐름 세부(이견이 없는 한 이대로 진행)
> ID 규칙: 새 미결 사항은 AQ-01부터 쓴다. 현재 새 미결 사항은 없다. 토큰 흐름은 PPQ-06·SQ-02·SQ-03 권장안을 전제로 그렸으며, 결정이 달라지면 2.1을 고친다. 그 밖의 ID는 1~5번 문서의 것이다.
> 범위: 5-project-principle의 '시스템 컨텍스트'를 한 단계 확대한 구조도 1개와, 규칙이 여러 단계에 걸친 흐름의 시퀀스 3개만 둔다. 단순 CRUD, API 전체 명세, DB 스키마 상세는 다루지 않는다.

## 1. 구조도

```mermaid
flowchart LR
    subgraph FE["웹 SPA - React 19, app 하위 도메인"]
        P["pages<br/>라우트 1개 = 화면 1개"] --> F["features<br/>TanStack Query 훅, CalendarView 어댑터"]
        F --> C["api/client<br/>AT 메모리 보관, 401이면 재발급 1회"]
    end
    MOB["모바일 앱 - 향후"]
    subgraph BE["API 서버 1대 - Express 5, api 하위 도메인"]
        MW["공통 미들웨어<br/>helmet, CORS, 로거, authenticate, rateLimit"] --> R["routes<br/>zod 스키마 검증"]
        R --> S["service<br/>유스케이스, 트랜잭션 경계"]
        S --> RP["repo<br/>바인딩 SQL, 소유자·가시성 조건"]
        S --> DM["domain - 순수 함수<br/>progress, recurrence, period, shareTransitions"]
    end
    C -->|"HTTPS JSON /v1, Bearer AT<br/>재발급만 RT 쿠키"| MW
    MOB -.->|"같은 API, RT는 본문"| MW
    RP --> DB[("PostgreSQL 18<br/>인스턴스 1개")]
```

- **[결정]** 배포 단위는 SPA 1개, API 1개, DB 1개다. 백엔드 모듈 `auth`·`categories`·`schedules`·`shareRequests`가 각각 routes → service → repo 3계층을 가지고, 계층 모두 `domain`을 쓸 수 있다(그림에는 service → domain만 표시). 프론트는 pages → features → api 방향이다(PR-01, PR-10, PR-12, PR-16).
- **[결정]** 규칙 판정(인가, 반복 펼침, 진행 상태, 공유 전이)은 서버에서만 한다. 클라이언트는 표시와 즉시 피드백만 맡는다. 그래서 향후 모바일 앱도 같은 API만 쓰면 된다(PR-03, PR-07, PRD 1.4).
- **[결정]** CORS는 `APP_ORIGIN` 하나만 허용한다. RT 쿠키는 `Path=/v1/auth/refresh`이고, app과 api는 직접 소유한 같은 등록 도메인 아래에 둔다(PR-42, PR-43, PR-53, PQ-12).

**데이터 보관 위치**

| 데이터 | 위치 | 근거 |
|--------|------|------|
| Access Token(15분, `sub`·`sid`) | 웹 메모리만 사용(저장소·쿠키 아님) | NFR-05, PR-44 |
| Refresh Token(7일) | 웹은 HttpOnly 쿠키, 서버는 `refresh_tokens`에 SHA-256 해시와 `sid`를 저장 | NFR-05, PR-44 |
| 사용자, 카테고리, 일정(반복 규칙, `completed`), 공유 요청, 공유 카테고리 | PostgreSQL. 유일성은 DB 제약으로 한 번 더 보장 | PR-05, PR-51 |
| 진행 상태, 발생 회차, 표시 색 | 저장하지 않음. 조회할 때 서버에서 계산(색은 클라이언트) | BR-11, PR-04, 도메인 5.1 |

## 2. 주요 흐름 (시퀀스)

> 시퀀스로 그리지 않은 흐름: 가입 + 기본 카테고리 생성, 카테고리 삭제 + 일정을 기본 카테고리로 이동, 탈퇴는 트랜잭션 하나로 처리하는 단순 다중 쓰기다(PR-13). 일정 목록 필터(FR-20)는 2.2와 같은 경로를 쓰되 회차를 펼치지 않고 `period`로 겹침을 판정한다(PR-15).

### 2.1 로그인과 Access Token 만료 시 재발급 (rotation, 재사용 감지)

```mermaid
sequenceDiagram
    autonumber
    participant W as 웹 api/client
    participant A as API auth 모듈
    participant D as PostgreSQL
    Note over W,D: 로그인
    W->>A: POST /v1/auth/login 로그인ID, 비밀번호
    A->>A: rateLimit IP당 분당 10회, zod 검증
    A->>D: login_id로 사용자 조회
    A->>A: 비밀번호 해시 검증
    alt 사용자 없음 또는 불일치
        A-->>W: 401 AUTH_INVALID_CREDENTIALS
    else 성공
        A->>D: refresh_tokens INSERT 새 sid, RT 해시, 만료 7일
        A-->>W: 200 AT + Set-Cookie RT
        W->>W: AT는 메모리에만 보관
    end
    Note over W,D: 15분 뒤 AT 만료
    W->>A: 업무 API 요청 Bearer AT
    A-->>W: 401 AUTH_TOKEN_INVALID
    W->>W: 재발급 요청 단일화, 동시에 받은 401은 같은 결과를 기다림
    W->>A: POST /v1/auth/refresh RT 쿠키
    A->>A: Origin이 APP_ORIGIN인지 확인, 아니면 거부
    A->>D: BEGIN, RT 해시로 조회
    alt 없음 또는 만료
        A->>D: ROLLBACK
        A-->>W: 401 AUTH_REFRESH_INVALID
    else 이미 교체된 RT 재사용
        A->>D: 같은 sid의 RT 전부 폐기, COMMIT
        A-->>W: 401 AUTH_REFRESH_INVALID
    else 유효
        A->>D: 현재 RT 교체 표시 조건부 UPDATE, 같은 sid로 새 RT INSERT 만료 7일, COMMIT
        A-->>W: 200 새 AT + Set-Cookie 새 RT
        W->>A: 원래 요청 1회 재시도
    end
    Note over W: 재발급이 401이면 AT를 버리고 SCR-01로 이동
```

- **[결정]** AT는 15분짜리 JWT이고, RT는 무작위 32바이트 값의 해시를 DB에 저장한다. 재발급은 트랜잭션 안에서 RT를 교체하고 7일 만료를 다시 부여한다(슬라이딩). 앱을 시작할 때 `AuthProvider`도 같은 재발급 호출로 세션을 복원한다(NFR-05, FR-02, PR-13, PR-44, SQ-02, SC-02).
- **[결정]** 이미 교체된 RT가 다시 들어오면 401을 주고 그 `sid` 전체를 폐기한다. 웹은 재발급 요청을 하나로 묶어 정상 사용자가 자기 세션을 끊는 일을 줄인다(PPQ-06 권장안, PR-44).
- **[가정]** 교체된 RT 행은 바로 지우지 않고 '교체됨'으로 표시해 둔다. 그래야 재사용을 감지할 수 있다. 교체 UPDATE는 `아직 교체되지 않음` 조건부로 실행한다. 동시 요청으로 0행이 갱신되면 재사용으로 처리한다.
- **[결정]** 로그아웃은 Bearer AT의 `sid` 하나만 폐기하고(쿠키 불필요), 탈퇴는 그 사용자의 모든 `sid`를 폐기한다(SQ-03 권장안, PR-44, FR-03).

### 2.2 캘린더 기간 조회 (반복 펼침 + 진행 상태 계산 + 공유 일정 병합)

```mermaid
sequenceDiagram
    autonumber
    participant V as 웹 CalendarPage
    participant S as API schedules 모듈
    participant M as domain
    participant D as repo·PostgreSQL
    V->>S: GET /v1/calendar/occurrences from, to 화면 기간
    S->>S: authenticate, zod 날짜 형식, from이 to 이하, 최대 62일
    alt 검증 실패
        S-->>V: 400 VALIDATION_FAILED
    else 통과
        S->>S: now = nowKst()
        S->>D: 가시성 쿼리 하나로 후보 조회
        D-->>S: 내 일정 + APPROVED 공유의 공유 카테고리 일정, 제공자 정보 포함
        loop 일정마다
            S->>M: recurrence - 조회 범위 안 회차만 펼침
            M-->>S: 회차 목록, 없는 날짜 회차는 건너뜀
            S->>M: progress - 일정 단위로 1번 판정, now 전달
            M-->>S: progressStatus, 모든 회차에 같은 값
        end
        S-->>V: 200 회차 목록 scheduleId, 회차 기간, progressStatus, providerId
    end
    V->>V: 체크박스 필터로 숨김, 아이콘·색 계산, CalendarView에서 라이브러리 형식으로 변환
```

- **[결정]** 가시성은 `schedules.repo` 함수 하나로 정한다. 대상은 '내가 소유한 일정 + 내가 요청자인 `APPROVED` 공유의 공유 카테고리 일정'이다. `REQUESTED`와 종료된 공유의 일정은 SQL 단계에서 빠지므로 공유 종료가 다음 조회에 바로 반영된다. 공유는 단방향이다(PR-14, BR-16, BR-19, NFR-12, RK-05).
- **[결정]** 회차는 저장하지 않고 요청한 범위 안에서만 펼친다. 범위는 최대 62일이고, 1/31 매월 반복과 2/29 매년 반복은 해당 날짜가 없는 달·해를 건너뛴다. 클라이언트는 반복을 계산하지 않는다(BR-10, BR-12, PR-15, FR-21).
- **[결정]** 진행 상태는 저장하지 않는 파생 값이다. 반복 일정은 전체에 완료 여부가 하나라서 회차별이 아닌 일정 단위로 판정한다. `now`는 `nowKst()` 한 곳에서만 만들고, 날짜는 KST `date`+`time` 문자열로 다룬다(도메인 5.1, Q-04, PR-04, PR-06, PR-26, NFR-10).
- **[가정]** 카테고리·제공자 체크박스(FR-23)는 다시 요청하지 않고 받은 응답을 클라이언트에서 거른다. 체크 상태는 화면 상태(PR-17)이고, 해제했을 때 즉시 숨겨야 하기 때문이다(BR-23). 성능 목표는 월 뷰 p95 500ms 이하다(NFR-01).

### 2.3 공유 요청 → 승인·거절 등 상태 전이와 권한 검사

```mermaid
sequenceDiagram
    autonumber
    participant A as 요청자 웹
    participant B as 제공자 웹
    participant S as API shareRequests 모듈
    participant D as repo·PostgreSQL
    Note over A,D: 요청
    A->>S: POST /v1/share-requests 상대 로그인ID, 메시지
    S->>S: zod 메시지 앞뒤 공백 제거 후 1~200자
    S->>D: 로그인ID 정확 일치로 사용자 조회
    alt 없음
        S-->>A: 404 TARGET_USER_NOT_FOUND
    else 자기 자신
        S-->>A: 400 SHARE_SELF_REQUEST
    else 정상
        S->>D: INSERT status REQUESTED
        alt 진행 중 공유가 있어 부분 UNIQUE 위반
            S-->>A: 409 SHARE_ALREADY_ACTIVE
        else 성공
            S-->>A: 201 요청됨
        end
    end
    Note over B,D: 승인 - 거절, 취소, 중지, 구독 해제도 같은 경로
    B->>S: POST /v1/share-requests/{id}/approve 카테고리 ID 1개 이상
    S->>D: id로 조회, 내가 요청자 또는 제공자인 건만
    alt 없음 또는 당사자 아님
        S-->>B: 404 SHARE_REQUEST_NOT_FOUND
    else 당사자임
        S->>S: shareTransitions 현재 상태, 행위, 내 역할 판정
        alt 역할 불일치 예를 들어 요청자가 승인
            S-->>B: 403 FORBIDDEN
        else 전이 불가 예를 들어 이미 CANCELED
            S-->>B: 409 SHARE_INVALID_STATE
        else 허용
            S->>D: BEGIN, 카테고리가 모두 제공자 소유인지 확인
            S->>D: UPDATE APPROVED, decided_at 조건은 status가 읽은 값과 같을 때
            alt 0행 갱신, 상대가 먼저 변경
                S->>D: ROLLBACK
                S-->>B: 409 SHARE_INVALID_STATE
            else 1행 갱신
                S->>D: share_request_categories INSERT, COMMIT
                S-->>B: 200 승인
            end
        end
    end
    Note over A,D: A의 다음 조회부터 2.2 가시성 쿼리에 공유 카테고리 일정이 포함됨
```

- **[결정]** 요청 검증은 메시지 1~200자, 자기 자신 금지, 로그인ID 정확 일치, 진행 중 공유 1개다. 진행 중 공유가 이미 있는지는 `(requester_id, provider_id) WHERE status IN ('REQUESTED','APPROVED')` 부분 UNIQUE 제약으로 판정한다. 이렇게 하면 동시에 들어온 요청에서도 규칙이 깨지지 않는다(FR-11, BR-14, BR-20, BR-21, PR-05, PR-51).
- **[결정]** 상태 전이는 `domain/shareTransitions`의 전이표 하나로 판정한다. 승인할 때는 공유 카테고리를 1개 이상 고르고, 상태 변경과 공유 카테고리 저장을 트랜잭션 하나로 묶는다. 이미 종료된 건에 대한 행위는 `SHARE_INVALID_STATE`로 처리한다(도메인 5.2, FR-13~FR-17, PQ-05, PR-13, PR-25, SC-10, SC-13).
- **[가정]** 행위자 역할이 맞지 않으면(공유 요청은 보이지만 그 행위의 주체가 아님) PR-25의 정의에 따라 403 `FORBIDDEN`을 준다. 당사자가 아니면 존재 여부를 숨기도록 404를 준다.
- **[가정]** 동시 변경(예: 취소와 승인이 겹침)은 행 잠금 대신 '읽은 상태와 같을 때만 UPDATE'하는 조건부 갱신으로 막는다. 쿼리를 하나 더 늘리지 않고 먼저 처리된 쪽만 적용된다(SC-10 1b, SC-13 1b).
