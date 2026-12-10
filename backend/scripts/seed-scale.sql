-- NFR-01 규모 기준 데이터(BE-15). 개발 DB 전용. 실행은 `npm run seed:scale`.
-- perf_ 접두어 계정만 지우고 다시 만든다(기존 데이터는 건드리지 않는다).
-- 비밀번호 해시는 실행기가 set_config('seed.hash', ...)로 넘긴다.
BEGIN;

DELETE FROM users WHERE login_id LIKE 'perf\_%';  -- 하위 행은 CASCADE

-- perf_main(로그인용) + perf_p01~p10(제공자)
INSERT INTO users (login_id, password_hash, name)
SELECT 'perf_' || CASE WHEN n = 0 THEN 'main' ELSE 'p' || lpad(n::text, 2, '0') END,
       current_setting('seed.hash'), 'perf' || n
FROM generate_series(0, 10) AS n;

-- 사용자마다 카테고리 3개(첫째가 기본)
INSERT INTO categories (owner_id, name, is_default)
SELECT u.user_id, c.name, c.is_default
FROM users u
CROSS JOIN (VALUES ('기본', true), ('업무', false), ('개인', false)) AS c(name, is_default)
WHERE u.login_id LIKE 'perf\_%';

-- 사용자당 일정 1,000개: 날짜는 오늘 전후 ±60일, 10개 중 3개는 반복(매일·매주·매월)
INSERT INTO schedules (owner_id, category_id, title, memo, all_day, start_date, start_time,
                       end_date, end_time, recurrence_frequency, recurrence_until, completed)
SELECT u.user_id,
       (SELECT category_id FROM categories k
         WHERE k.owner_id = u.user_id
           AND k.name = (ARRAY['기본', '업무', '개인'])[i % 3 + 1]),
       'perf 일정 ' || i, '규모 측정용 메모 ' || i,
       i % 3 = 0,
       d, CASE WHEN i % 3 = 0 THEN NULL ELSE time '08:00' + (i % 10) * interval '1 hour' END,
       CASE WHEN i % 3 = 0 AND i % 5 = 0 THEN d + 1 ELSE d END,
       CASE WHEN i % 3 = 0 THEN NULL ELSE time '09:00' + (i % 10) * interval '1 hour' END,
       CASE i % 10 WHEN 0 THEN 'DAILY' WHEN 1 THEN 'WEEKLY' WHEN 2 THEN 'MONTHLY' END,
       CASE WHEN i % 10 < 3 AND i % 4 = 0 THEN d + 90 END,
       i % 7 = 0
FROM users u
CROSS JOIN generate_series(1, 1000) AS i
CROSS JOIN LATERAL (SELECT current_date + ((i * 37) % 121 - 60) AS d) AS dd
WHERE u.login_id LIKE 'perf\_%';

-- perf_main이 제공자 10명에게 보낸 APPROVED 공유, 제공자의 카테고리 3개 모두 공유
INSERT INTO share_requests (requester_id, provider_id, message, status, decided_at)
SELECT m.user_id, p.user_id, 'perf 공유', 'APPROVED', now()
FROM users m JOIN users p ON p.login_id ~ '^perf_p[0-9]{2}$'
WHERE m.login_id = 'perf_main';

INSERT INTO share_request_categories (share_request_id, category_id, provider_id)
SELECT sr.share_request_id, c.category_id, sr.provider_id
FROM share_requests sr
JOIN users m ON m.user_id = sr.requester_id AND m.login_id = 'perf_main'
JOIN categories c ON c.owner_id = sr.provider_id;

COMMIT;
ANALYZE schedules;
