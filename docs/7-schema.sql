-- MyCalendar 스키마 DDL
-- 기준: 7-erd.md v0.1 / 대상: PostgreSQL 18
-- 적용: 빈 DB에 psql -v ON_ERROR_STOP=1 -d <db> -f 7-schema.sql

BEGIN;

-- 2.1 users
CREATE TABLE users (
    user_id       bigint GENERATED ALWAYS AS IDENTITY,
    login_id      varchar(20) NOT NULL,
    password_hash text        NOT NULL,                        -- NFR-04, PR-45: 해시만 저장
    name          varchar(30) NOT NULL,
    is_test       boolean     NOT NULL DEFAULT false,          -- PQ-03
    CONSTRAINT users_user_id_pk  PRIMARY KEY (user_id),        -- PR-21
    CONSTRAINT users_login_id_uq UNIQUE (login_id),            -- BR-26, Q-16
    CONSTRAINT users_login_id_ck CHECK (login_id ~ '^[a-z0-9_]{4,20}$'),  -- BR-26, NFR-07
    CONSTRAINT users_name_ck     CHECK (char_length(btrim(name)) >= 1)    -- PQ-02
);

-- 2.2 categories
CREATE TABLE categories (
    category_id bigint GENERATED ALWAYS AS IDENTITY,
    owner_id    bigint      NOT NULL,
    name        varchar(20) NOT NULL,
    is_default  boolean     NOT NULL DEFAULT false,
    CONSTRAINT categories_category_id_pk PRIMARY KEY (category_id),
    CONSTRAINT categories_owner_id_fk FOREIGN KEY (owner_id)
        REFERENCES users (user_id) ON DELETE CASCADE,          -- BR-03, Q-23
    CONSTRAINT categories_owner_id_name_uq UNIQUE (owner_id, name),         -- BR-06, EQ-01 (a)
    CONSTRAINT categories_category_id_owner_id_uq UNIQUE (category_id, owner_id),  -- BR-09, BR-15: 복합 FK 참조 대상
    CONSTRAINT categories_name_ck CHECK (char_length(btrim(name)) >= 1)     -- PQ-02
);
-- BR-05: 소유자당 기본 카테고리 최대 1개
CREATE UNIQUE INDEX categories_owner_id_default_uq ON categories (owner_id) WHERE is_default;

-- 2.3 schedules
CREATE TABLE schedules (
    schedule_id          bigint GENERATED ALWAYS AS IDENTITY,
    owner_id             bigint        NOT NULL,
    category_id          bigint        NOT NULL,
    title                varchar(100)  NOT NULL,
    memo                 varchar(1000),                        -- Q-24
    start_date           date          NOT NULL,               -- KST, PPQ-03
    start_time           time,
    end_date             date          NOT NULL,               -- KST, PPQ-03
    end_time             time,
    all_day              boolean       NOT NULL,
    recurrence_frequency varchar(7),                           -- NULL = 반복 없음
    recurrence_until     date,                                 -- NULL = 무한
    completed            boolean       NOT NULL DEFAULT false, -- BR-28, Q-04
    CONSTRAINT schedules_schedule_id_pk PRIMARY KEY (schedule_id),
    CONSTRAINT schedules_owner_id_fk FOREIGN KEY (owner_id)
        REFERENCES users (user_id) ON DELETE CASCADE,          -- BR-02
    CONSTRAINT schedules_category_id_owner_id_fk FOREIGN KEY (category_id, owner_id)
        REFERENCES categories (category_id, owner_id) ON DELETE RESTRICT,  -- BR-04, BR-09, PR-51, RK-05
    CONSTRAINT schedules_title_ck CHECK (char_length(btrim(title)) >= 1),  -- Q-24, PQ-02
    CONSTRAINT schedules_all_day_ck CHECK (                    -- BR-07, PR-22
        (all_day AND start_time IS NULL AND end_time IS NULL)
        OR (NOT all_day AND start_time IS NOT NULL AND end_time IS NOT NULL)),
    CONSTRAINT schedules_start_date_end_date_ck CHECK (        -- BR-08, Q-25: 같음 허용
        start_date + coalesce(start_time, '00:00') <= end_date + coalesce(end_time, '00:00')),
    CONSTRAINT schedules_recurrence_frequency_ck CHECK (       -- BR-10, Q-31
        recurrence_frequency IN ('DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY')),
    CONSTRAINT schedules_recurrence_until_ck CHECK (           -- Q-05, SQ-06
        recurrence_until IS NULL
        OR (recurrence_frequency IS NOT NULL AND recurrence_until >= start_date))
);
CREATE INDEX schedules_owner_id_idx    ON schedules (owner_id);     -- PR-14: 가시성(내 일정), 탈퇴 삭제
CREATE INDEX schedules_category_id_idx ON schedules (category_id);  -- PR-14, Q-09: 가시성(공유 일정), RESTRICT 검사

-- 2.4 share_requests
CREATE TABLE share_requests (
    share_request_id bigint GENERATED ALWAYS AS IDENTITY,
    requester_id     bigint       NOT NULL,
    provider_id      bigint       NOT NULL,
    message          varchar(200) NOT NULL,
    status           varchar(12)  NOT NULL,
    requested_at     timestamptz  NOT NULL DEFAULT now(),      -- FR-12, PR-49
    decided_at       timestamptz,
    ended_at         timestamptz,
    CONSTRAINT share_requests_share_request_id_pk PRIMARY KEY (share_request_id),
    CONSTRAINT share_requests_requester_id_fk FOREIGN KEY (requester_id)
        REFERENCES users (user_id) ON DELETE CASCADE,          -- BR-19, SQ-10
    CONSTRAINT share_requests_provider_id_fk FOREIGN KEY (provider_id)
        REFERENCES users (user_id) ON DELETE CASCADE,          -- BR-20, SQ-10
    CONSTRAINT share_requests_share_request_id_provider_id_uq
        UNIQUE (share_request_id, provider_id),                -- BR-15: 복합 FK 참조 대상
    CONSTRAINT share_requests_provider_id_ck CHECK (requester_id <> provider_id),  -- BR-20
    CONSTRAINT share_requests_message_ck CHECK (char_length(btrim(message)) >= 1), -- BR-14, Q-10
    CONSTRAINT share_requests_status_ck CHECK (                -- 도메인 5.2, PR-22
        status IN ('REQUESTED', 'APPROVED', 'REJECTED', 'CANCELED', 'STOPPED', 'UNSUBSCRIBED')),
    CONSTRAINT share_requests_decided_at_ck CHECK (            -- 도메인 3.2
        (decided_at IS NULL) = (status IN ('REQUESTED', 'CANCELED'))),
    CONSTRAINT share_requests_ended_at_ck CHECK (              -- 도메인 3.2, BR-18
        (ended_at IS NULL) = (status IN ('REQUESTED', 'APPROVED')))
);
-- BR-21, PR-51: 쌍당 진행 중 공유 1개 (위반 시 409 SHARE_ALREADY_ACTIVE)
CREATE UNIQUE INDEX share_requests_active_uq ON share_requests (requester_id, provider_id)
    WHERE status IN ('REQUESTED', 'APPROVED');
CREATE INDEX share_requests_requester_id_idx ON share_requests (requester_id);  -- FR-12: 보낸 요청 목록
CREATE INDEX share_requests_provider_id_idx  ON share_requests (provider_id);   -- FR-12: 받은 요청 목록

-- 2.5 share_request_categories
CREATE TABLE share_request_categories (
    share_request_id bigint NOT NULL,
    category_id      bigint NOT NULL,
    provider_id      bigint NOT NULL,                          -- 두 복합 FK 공통 컬럼, RK-05
    CONSTRAINT share_request_categories_share_request_id_category_id_pk
        PRIMARY KEY (share_request_id, category_id),
    CONSTRAINT share_request_categories_share_request_id_provider_id_fk
        FOREIGN KEY (share_request_id, provider_id)
        REFERENCES share_requests (share_request_id, provider_id) ON DELETE CASCADE,  -- BR-15, PR-22
    CONSTRAINT share_request_categories_category_id_provider_id_fk
        FOREIGN KEY (category_id, provider_id)
        REFERENCES categories (category_id, owner_id) ON DELETE CASCADE              -- BR-15, Q-09
);
CREATE INDEX share_request_categories_category_id_idx ON share_request_categories (category_id);  -- Q-09

-- 2.6 refresh_tokens
CREATE TABLE refresh_tokens (
    refresh_token_id bigint GENERATED ALWAYS AS IDENTITY,
    user_id          bigint      NOT NULL,
    sid              uuid        NOT NULL,                     -- PR-44, SQ-03
    token_hash       bytea       NOT NULL,
    expires_at       timestamptz NOT NULL,                     -- PQ-01, SQ-02: 발급 + 7일
    replaced_at      timestamptz,                              -- 6-arch 2.1: NULL = 사용 가능
    CONSTRAINT refresh_tokens_refresh_token_id_pk PRIMARY KEY (refresh_token_id),
    CONSTRAINT refresh_tokens_user_id_fk FOREIGN KEY (user_id)
        REFERENCES users (user_id) ON DELETE CASCADE,          -- NFR-05, FR-03
    CONSTRAINT refresh_tokens_token_hash_uq UNIQUE (token_hash),                    -- NFR-05
    CONSTRAINT refresh_tokens_token_hash_ck CHECK (octet_length(token_hash) = 32)   -- PR-44: SHA-256
);
CREATE INDEX refresh_tokens_user_id_sid_idx ON refresh_tokens (user_id, sid);  -- PR-44: 세션 폐기

COMMIT;
