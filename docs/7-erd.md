# MyCalendar ERD (데이터 모델)

## 문서 정보

| 항목 | 내용 |
|------|------|
| 버전 | 0.1 |
| 작성일 | 2026-12-08 |
| 상태 | 초안 |
| 기준 문서 | [1-domain-definition.md](./1-domain-definition.md) v0.3 (Q 전부 확정), [2-prd.md](./2-prd.md) v0.4 (PQ 전부 확정), [3-user-scenario.md](./3-user-scenario.md) v0.2 (SQ-01~SQ-10 미결), [4-wireframes.md](./4-wireframes.md) v0.2 (WQ-01~WQ-06 미결), [5-project-principle.md](./5-project-principle.md) v0.1 (PPQ-01~PPQ-06 미결), [6-arch-diagram.md](./6-arch-diagram.md) v0.1 |

| 버전 | 일자 | 변경 내용 |
|------|------|-----------|
| 0.1 | 2026-12-08 | 최초 작성 |

> 표기: **[결정]** 기준 문서에서 정한 내용(근거 ID로 인용) / **[가정]** 기준 문서에 근거가 없어 이 문서가 제안하는 스키마 세부(대응 EQ-xx가 있으면 거기서 확정, 없으면 이견이 없는 한 이대로 진행)
> ID 규칙: 새 미결 사항은 EQ-01부터 쓴다. 그 밖의 ID는 1~6번 문서의 것이다. 일정 기간 형식은 PPQ-03 권장안((a) KST `date`+`time`), 토큰 세션은 SQ-02·SQ-03·PPQ-06 권장안, 탈퇴 처리는 SQ-10 권장안을 전제로 했다. 결정이 달라지면 해당 절을 고친다.
> 범위: 테이블·컬럼·제약·인덱스·삭제 연쇄까지만 다룬다. 마이그레이션 SQL 파일은 구현 단계에서 이 문서대로 `backend/migrations/`에 작성한다(PR-50). 도구용 `schema_migrations` 테이블은 ERD에서 뺀다.

## 1. 전체 ERD

```mermaid
erDiagram
    users ||--|{ categories : "소유"
    users ||--o{ schedules : "소유"
    categories ||--o{ schedules : "분류"
    users ||--o{ share_requests : "요청자"
    users ||--o{ share_requests : "제공자"
    share_requests ||--o{ share_request_categories : "공유 카테고리"
    categories ||--o{ share_request_categories : "공유 대상"
    users ||--o{ refresh_tokens : "세션"

    users {
        bigint user_id PK
        varchar login_id UK "4~20자 a-z 0-9 _"
        text password_hash "argon2id 또는 bcrypt"
        varchar name "1~30자"
        boolean is_test "KPI 집계 제외"
    }
    categories {
        bigint category_id PK
        bigint owner_id FK "users"
        varchar name "1~20자, 소유자 안에서 UK"
        boolean is_default "소유자당 true 1개"
    }
    schedules {
        bigint schedule_id PK
        bigint owner_id FK "users"
        bigint category_id FK "categories, 같은 소유자"
        varchar title "1~100자"
        varchar memo "0~1000자, NULL 허용"
        date start_date "KST"
        time start_time "종일이면 NULL"
        date end_date "KST"
        time end_time "종일이면 NULL"
        boolean all_day
        varchar recurrence_frequency "DAILY WEEKLY MONTHLY YEARLY, NULL=반복 없음"
        date recurrence_until "NULL=무한"
        boolean completed "진행 상태는 저장 안 함"
    }
    share_requests {
        bigint share_request_id PK
        bigint requester_id FK "users"
        bigint provider_id FK "users"
        varchar message "1~200자"
        varchar status "6개 상태"
        timestamptz requested_at
        timestamptz decided_at "승인 또는 거절 시각"
        timestamptz ended_at "종료 상태 진입 시각"
    }
    share_request_categories {
        bigint share_request_id PK, FK "share_requests"
        bigint category_id PK, FK "categories"
        bigint provider_id FK "제공자 소유 보장용"
    }
    refresh_tokens {
        bigint refresh_token_id PK
        bigint user_id FK "users"
        uuid sid "로그인 세션"
        bytea token_hash UK "SHA-256 32바이트"
        timestamptz expires_at "발급 후 7일"
        timestamptz replaced_at "교체됨 표시, NULL=사용 가능"
    }
```

- **[결정]** 테이블은 6개다. 진행 상태·발생 회차·표시 색은 저장하지 않으므로 `occurrences`·`subscriptions` 같은 테이블이 없다(BR-11, PR-04, PR-23, 6-arch 1장 데이터 보관 위치).
- **[결정]** 반복 일정은 `schedules` 1행이다. 도메인이 회차별 수정·삭제·완료를 범위에서 제외했으므로(도메인 1.3, BR-13, Q-04) 회차 예외 테이블도 두지 않는다.
- **[가정]** PK는 모두 `bigint GENERATED ALWAYS AS IDENTITY`다. 존재 여부는 404로 숨기므로(PR-25) 순번 노출 위험이 작고, 카테고리 색 배정의 '목록 순번'(5-project-principle 6.3 색 배정)을 `category_id` 순으로 안정되게 정할 수 있다.
- **[가정]** 생성·수정 시각 같은 감사 컬럼은 두지 않는다. 이를 쓰는 기능·정렬·KPI가 없다(PQ-03, PQ-06). 시각 컬럼은 도메인이 정의한 공유 시각과 토큰 만료에만 둔다.

## 2. 테이블별 핵심 컬럼

> 타입은 PostgreSQL 18 기준이다. `varchar(n)`과 `char_length`는 코드 포인트 수로 세므로 PR-46의 길이 기준과 같다. 문자열은 서비스가 앞뒤 공백을 제거해 저장하고, DB는 빈 문자열만 한 번 더 막는다.

### 2.1 users

| 컬럼 | 타입 | NULL | 제약·CHECK | 근거 |
|------|------|------|------------|------|
| user_id | bigint identity | N | PK | PR-21 |
| login_id | varchar(20) | N | UNIQUE, CHECK `login_id ~ '^[a-z0-9_]{4,20}$'` | BR-26, NFR-07 |
| password_hash | text | N | 해시만 저장, 평문 없음 | NFR-04, PR-45 |
| name | varchar(30) | N | CHECK `char_length(btrim(name)) >= 1` | PQ-02 |
| is_test | boolean | N | DEFAULT false | PQ-03 **[가정]** 테스트 계정 '별도 표시'를 컬럼으로 구현 |

### 2.2 categories

| 컬럼 | 타입 | NULL | 제약·CHECK | 근거 |
|------|------|------|------------|------|
| category_id | bigint identity | N | PK | - |
| owner_id | bigint | N | FK → users ON DELETE CASCADE | BR-03, Q-23 |
| name | varchar(20) | N | CHECK `char_length(btrim(name)) >= 1`, UNIQUE (owner_id, name) | BR-06, PQ-02, EQ-01 |
| is_default | boolean | N | DEFAULT false, 부분 UNIQUE (owner_id) WHERE is_default | BR-05 |

- 추가 제약: UNIQUE (category_id, owner_id). 단독으로는 중복이지만 아래 두 복합 FK의 참조 대상이 되어 '같은 소유자의 카테고리'를 DB가 보장한다.
- **[결정]** 기본 카테고리 '최소 1개'는 가입 트랜잭션이, '삭제 불가'는 서비스가 지킨다(`DEFAULT_CATEGORY_UNDELETABLE`). 부분 UNIQUE는 '최대 1개'만 보장한다(BR-05, PR-13, PR-25).

### 2.3 schedules

| 컬럼 | 타입 | NULL | 제약·CHECK | 근거 |
|------|------|------|------------|------|
| schedule_id | bigint identity | N | PK | - |
| owner_id | bigint | N | FK → users ON DELETE CASCADE | BR-02 |
| category_id | bigint | N | FK (category_id, owner_id) → categories (category_id, owner_id) ON DELETE RESTRICT | BR-04, BR-09, PR-51 |
| title | varchar(100) | N | CHECK `char_length(btrim(title)) >= 1` | Q-24, PQ-02 |
| memo | varchar(1000) | Y | - | Q-24, PQ-02 |
| start_date / end_date | date | N | KST 날짜, 시간대 없음 | Q-21, PR-26, PPQ-03 |
| start_time / end_time | time | Y | 종일이면 둘 다 NULL | BR-07, Q-06 |
| all_day | boolean | N | CHECK `(all_day AND start_time IS NULL AND end_time IS NULL) OR (NOT all_day AND start_time IS NOT NULL AND end_time IS NOT NULL)` | BR-07, PR-22 |
| (기간 순서) | - | - | CHECK `start_date + coalesce(start_time, '00:00') <= end_date + coalesce(end_time, '00:00')` (같음 허용) | BR-08, Q-25 |
| recurrence_frequency | varchar(7) | Y | CHECK IN (`DAILY`,`WEEKLY`,`MONTHLY`,`YEARLY`), NULL = 반복 없음 | BR-10, Q-31 |
| recurrence_until | date | Y | CHECK `recurrence_until IS NULL OR (recurrence_frequency IS NOT NULL AND recurrence_until >= start_date)`, NULL = 무한 | Q-05, SQ-06 권장안 |
| completed | boolean | N | DEFAULT false. 반복 일정도 전체에 1개 | BR-28, Q-04, PR-04 |

- **[결정]** 진행 상태 컬럼은 없다. 목록의 진행 상태 필터는 SQL 후보 조회 뒤 `domain/progress`로 거른다(도메인 5.1, PR-15).
- **[가정]** 카테고리 FK를 `(category_id, owner_id)` 복합으로 둔다. 남의 카테고리에 내 일정을 넣으면 그 카테고리를 구독하는 제3자에게 노출되므로(RK-05) 서비스 검증 외에 DB로 한 번 더 막는다. 컬럼 추가는 없다.
- 반복 일정 드래그 금지(Q-29), 공유받은 일정 수정 금지(BR-02)는 서비스 책임이다(쓰기는 `owner_id = 나` 조건, PR-14).

### 2.4 share_requests

| 컬럼 | 타입 | NULL | 제약·CHECK | 근거 |
|------|------|------|------------|------|
| share_request_id | bigint identity | N | PK | - |
| requester_id | bigint | N | FK → users ON DELETE CASCADE | BR-19 |
| provider_id | bigint | N | FK → users ON DELETE CASCADE, CHECK `requester_id <> provider_id` | BR-20 |
| message | varchar(200) | N | CHECK `char_length(btrim(message)) >= 1` | BR-14, Q-10 |
| status | varchar(12) | N | CHECK IN (`REQUESTED`,`APPROVED`,`REJECTED`,`CANCELED`,`STOPPED`,`UNSUBSCRIBED`) | 도메인 5.2, PR-22 |
| requested_at | timestamptz | N | DEFAULT now() | FR-12, PR-49 |
| decided_at | timestamptz | Y | CHECK `(decided_at IS NULL) = (status IN ('REQUESTED','CANCELED'))` | 도메인 3.2 |
| ended_at | timestamptz | Y | CHECK `(ended_at IS NULL) = (status IN ('REQUESTED','APPROVED'))` | 도메인 3.2, BR-18 |

- **[결정]** 진행 중 공유는 쌍당 1개: 부분 UNIQUE (requester_id, provider_id) WHERE status IN ('REQUESTED','APPROVED'). 위반은 409 `SHARE_ALREADY_ACTIVE`로 바꾼다(BR-21, PR-51, 6-arch 2.3).
- **[결정]** 상태 전이 규칙은 `domain/shareTransitions`가 판정한다(6-arch 2.3). **[가정]** DB 쓰기는 `UPDATE ... WHERE share_request_id = $1 AND status = <읽은 상태>` 조건부 갱신으로 동시 변경을 막는다(6-arch 2.3의 [가정]). DB CHECK는 상태 값과 시각 컬럼의 짝만 보장한다.
- **[가정]** `decided_at`은 제공자가 승인·거절한 시각, `ended_at`은 거절·취소·중지·구독 해제로 종료된 시각이다. 거절은 둘을 같은 값으로 채운다. 공유 카테고리 변경(FR-18)은 시각 컬럼을 바꾸지 않는다.
- 승인 시 카테고리 1개 이상(PQ-05)은 서비스 책임이다. 승인 후 공유 카테고리가 모두 삭제되면 0개인 채 '승인'으로 남는다(SQ-08 권장안, SC-17 2c).

### 2.5 share_request_categories

| 컬럼 | 타입 | NULL | 제약·CHECK | 근거 |
|------|------|------|------------|------|
| share_request_id | bigint | N | PK(1/2), FK (share_request_id, provider_id) → share_requests (share_request_id, provider_id) ON DELETE CASCADE | BR-15, PR-22 |
| category_id | bigint | N | PK(2/2), FK (category_id, provider_id) → categories (category_id, owner_id) ON DELETE CASCADE | BR-15, Q-09 |
| provider_id | bigint | N | 위 두 복합 FK의 공통 컬럼 | **[가정]** |

- **[가정]** `provider_id`는 정규화 관점의 중복이지만, '공유 카테고리는 제공자 소유여야 한다'를 DB가 보장하게 하려고 둔다. 이게 깨지면 제3자의 일정이 요청자에게 노출된다(RK-05). 값은 INSERT 시 `share_requests.provider_id`를 그대로 넣고, 복합 FK가 불일치를 거부하므로 따로 동기화할 일이 없다. 이를 위해 share_requests에 UNIQUE (share_request_id, provider_id)를 둔다.
- 승인 이후 새 카테고리는 자동 포함되지 않는다. 이 테이블에 행을 추가해야만 공유된다(BR-15, Q-14).

### 2.6 refresh_tokens

| 컬럼 | 타입 | NULL | 제약·CHECK | 근거 |
|------|------|------|------------|------|
| refresh_token_id | bigint identity | N | PK | - |
| user_id | bigint | N | FK → users ON DELETE CASCADE | NFR-05, FR-03 |
| sid | uuid | N | 로그인 1회 = 1개, rotation 때 유지 | PR-44, SQ-03 |
| token_hash | bytea | N | UNIQUE, CHECK `octet_length(token_hash) = 32` | NFR-05, PR-44 |
| expires_at | timestamptz | N | 발급·재발급 시각 + 7일 | PQ-01, SQ-02 |
| replaced_at | timestamptz | Y | NULL이면 사용 가능, 값이 있으면 교체됨 | 6-arch 2.1 |

- **[가정]** 재발급: `UPDATE refresh_tokens SET replaced_at = now() WHERE token_hash = $1 AND replaced_at IS NULL AND expires_at > now()`. 1행이면 같은 `sid`로 새 행 INSERT, 0행인데 해시 행이 있으면 재사용으로 보고 그 `sid` 행을 전부 DELETE한다(6-arch 2.1의 [가정], PPQ-06 권장안).
- **[가정]** 폐기는 별도 컬럼 없이 행 DELETE로 한다. 로그아웃은 `user_id`·`sid` 행 삭제, 탈퇴는 사용자 삭제의 CASCADE다(FR-02, SQ-03). 삭제된 RT는 조회되지 않아 401이 된다.
- **[가정]** 만료·교체된 행 정리는 MVP에서 하지 않는다. 1,000명 규모에서 7일치 행 수가 작다. 필요해지면 `expires_at < now()` 행을 지우는 작업을 추가한다.

## 3. 핵심 인덱스·제약 요약

| 이름 | 대상 | 대상 쿼리·목적 | 근거 |
|------|------|----------------|------|
| users_login_id_uq | users (login_id) | 로그인, 공유 대상 정확 일치 조회, 중복 가입 409 | BR-26, Q-16 |
| categories_owner_id_name_uq | categories (owner_id, name) | 내 카테고리 목록(owner_id 선두), 이름 중복 409 | BR-06 |
| categories_owner_id_default_uq | categories (owner_id) WHERE is_default | 기본 카테고리 1개, 카테고리 삭제·일정 등록 시 기본 카테고리 조회 | BR-04, BR-05 |
| categories_category_id_owner_id_uq | categories (category_id, owner_id) | 복합 FK 참조 대상 | BR-09, BR-15 |
| schedules_owner_id_idx | schedules (owner_id) | 가시성 쿼리의 내 일정 부분, 탈퇴 삭제 | PR-14 |
| schedules_category_id_idx | schedules (category_id) | 가시성 쿼리의 공유 일정 부분, 카테고리 삭제 시 일정 이동·RESTRICT 검사 | PR-14, Q-09 |
| share_requests_active_uq | share_requests (requester_id, provider_id) WHERE status IN ('REQUESTED','APPROVED') | 진행 중 공유 1개, 가시성 쿼리의 APPROVED 공유 조회 | BR-21, PR-51 |
| share_requests_requester_id_idx | share_requests (requester_id) | 보낸 요청 목록(이력 포함), 탈퇴 CASCADE | FR-12 |
| share_requests_provider_id_idx | share_requests (provider_id) | 받은 요청 목록(이력 포함), 탈퇴 CASCADE | FR-12 |
| share_requests_share_request_id_provider_id_uq | share_requests (share_request_id, provider_id) | 복합 FK 참조 대상 | BR-15 |
| share_request_categories_category_id_idx | share_request_categories (category_id) | 카테고리 삭제 CASCADE | Q-09 |
| refresh_tokens_token_hash_uq | refresh_tokens (token_hash) | 재발급 시 RT 조회 | NFR-05 |
| refresh_tokens_user_id_sid_idx | refresh_tokens (user_id, sid) | 로그아웃·재사용 시 세션 폐기, 탈퇴 CASCADE | PR-44 |

- CHECK 이름은 `<테이블>_<컬럼>_ck`로 쓴다 **[가정]**(PR-21 규칙에 `ck` 종류 추가).
- 가시성 쿼리(PR-14)의 형태. 두 인덱스(`schedules_owner_id_idx`, `schedules_category_id_idx`)와 `share_requests_active_uq`를 쓴다. 규모 상한이 사용자당 약 11,000행(PR-15)이라 기간 인덱스는 두지 않는다. NFR-01을 넘기면 실행 계획(EXPLAIN)을 확인한 뒤 PR-15 순서대로 기간 조건과 인덱스를 추가한다.

```sql
SELECT s.*, NULL::bigint AS provider_id
FROM schedules s
WHERE s.owner_id = $1
UNION ALL
SELECT s.*, sr.provider_id
FROM share_requests sr
JOIN share_request_categories src ON src.share_request_id = sr.share_request_id
JOIN schedules s ON s.category_id = src.category_id
WHERE sr.requester_id = $1 AND sr.status = 'APPROVED';
```

## 4. 삭제·탈퇴 시 연쇄 처리

| 행위 | 처리 (한 트랜잭션, PR-13) | 근거 |
|------|---------------------------|------|
| 일정 삭제 | `schedules` 1행 DELETE. 반복 일정도 1행이라 전체 회차가 사라진다 | BR-13 |
| 카테고리 삭제 | ① 기본 카테고리면 409 ② `UPDATE schedules SET category_id = <기본> WHERE category_id = $1` ③ 카테고리 DELETE → `share_request_categories` 행 CASCADE. ②를 빠뜨리면 RESTRICT가 삭제를 막아 일정 손실이 없다 | BR-05, Q-07, Q-09, PR-51, SC-17 |
| 공유 종료(거절·취소·중지·구독 해제) | 행을 지우지 않고 `status`·`ended_at`만 갱신(이력 유지). 공유 카테고리 행은 남지만 가시성 쿼리가 `APPROVED`만 보므로 다음 조회부터 노출되지 않는다 | 도메인 5.2, BR-18, NFR-12 |
| 로그아웃 | 현재 `sid`의 `refresh_tokens` 행 DELETE | FR-02, SQ-03 |
| 회원 탈퇴 | ① 해당 사용자 `schedules` DELETE ② `users` DELETE → categories, share_requests(요청자·제공자 양쪽), share_request_categories, refresh_tokens CASCADE | Q-23, FR-03, PR-51, SQ-10 |

- **[가정]** 탈퇴 시 일정을 먼저 지운다. `users` CASCADE만으로는 카테고리와 일정의 삭제 순서가 보장되지 않아, 카테고리 쪽 RESTRICT 검사가 아직 남은 일정을 보고 탈퇴를 실패시킬 수 있다. RK-07의 운영자 수동 삭제도 같은 순서를 쓰고, 탈퇴 통합 테스트(PR-32)로 확인한다.
- **[가정]** 탈퇴한 사용자가 관련된 공유 요청은 이력까지 삭제되어 상대 목록에서 사라지고, `login_id`가 비므로 같은 ID로 재가입할 수 있다(SQ-10 권장안, SC-21 3a). SQ-10이 '이력 유지'로 결정되면 share_requests의 FK를 SET NULL로 바꾸고 이 절을 고친다.

## 5. 미결 사항

> 차단: Y = 해당 일정(Day) 착수 전 결정 필수. 새 미결 사항은 EQ-02부터.

| ID | 질문 | 선택지 | 권장안 | 영향 | 상태 | 결정 내용 | 차단 |
|----|------|--------|--------|------|------|-----------|------|
| EQ-01 | 카테고리 이름 중복(BR-06) 판정에서 영문 대소문자를 구분하는가? (`Work`와 `work`) | (a) 구분(정확히 같을 때만 중복) (b) 구분 안 함(`lower(name)` UNIQUE) | (a) — 단순 UNIQUE로 끝나고, 영문은 첫 글자를 대문자로 표시하지만(BR-24) 색으로 구분된다(Q-28). 비용: 대소문자만 다른 두 카테고리가 같은 아이콘으로 보일 수 있음 | categories UNIQUE 제약, FR-04, FR-05 | 미결 | - | N |
