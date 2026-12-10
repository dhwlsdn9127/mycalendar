#!/usr/bin/env bash
# 사용자 시나리오(docs/3-user-scenario.md) 기반 E2E 테스트. curl로 실행 중인 API 서버를 호출한다.
# 사용: npm run test:e2e   (서버를 먼저 띄운다. 기본 http://localhost:3000)
#       BASE_URL=http://localhost:4000 bash test/e2e/scenarios.sh
# 사용자는 실행마다 무작위 로그인ID로 만들고 끝에 탈퇴(SC-21)시켜 DB에 남기지 않는다.
# 로그인 속도 제한(분당 10회)을 넘지 않도록 로그인 호출은 최소로 한다.
# 필요 도구: bash, curl, node(JSON 해석용)
set -u
BASE="${BASE_URL:-http://localhost:3000}"
ORIGIN="${APP_ORIGIN:-http://localhost:5173}"
RUN="e2e$(date +%s)$RANDOM"
RUN="${RUN:0:14}"
PASS_COUNT=0
FAIL_COUNT=0
STATUS=""
BODY=""
HDRS="$(mktemp)"
trap 'rm -f "$HDRS" "$EXPR"' EXIT

# req METHOD PATH [JSON] [TOKEN] [EXTRA_CURL_ARGS...] → STATUS, BODY, 응답 헤더는 $HDRS
req() {
  local method="$1" path="$2" data="${3:-}" token="${4:-}"
  shift 4 2>/dev/null || shift $#
  local args=(-s -X "$method" -D "$HDRS" -o "$HDRS.body" -w '%{http_code}' "$BASE$path")
  [ -n "$data" ] && args+=(-H 'Content-Type: application/json' --data-binary @-)
  [ -n "$token" ] && args+=(-H "Authorization: Bearer $token")
  # 본문은 stdin으로 넘긴다(Windows에서 인자로 넘기면 한글이 깨진다)
  STATUS="$(printf '%s' "$data" | curl "${args[@]}" "$@")"
  BODY="$(cat "$HDRS.body")"
  rm -f "$HDRS.body"
}

# j JS식 → BODY(JSON) 를 b로 받아 식을 평가한 값 출력
# 식도 파일로 넘긴다(인자·환경변수로 넘기면 Windows에서 한글이 깨진다)
EXPR="$(mktemp)"
j() {
  printf '%s' "$1" > "$EXPR"
  printf '%s' "$BODY" | node -e 'const fs=require("fs");const s=fs.readFileSync(0,"utf8");const b=s?JSON.parse(s):null;const v=eval(fs.readFileSync(process.argv[1],"utf8"));console.log(typeof v==="object"?JSON.stringify(v):v)' "$EXPR" 2>/dev/null
}

ok() { PASS_COUNT=$((PASS_COUNT + 1)); echo "  PASS  $1"; }
bad() { FAIL_COUNT=$((FAIL_COUNT + 1)); echo "  FAIL  $1 (기대: $2, 실제: $3)"; echo "        본문: ${BODY:0:300}"; }
eq() { if [ "$3" = "$2" ]; then ok "$1"; else bad "$1" "$2" "$3"; fi; }
status() { eq "$1 → HTTP $2" "$2" "$STATUS"; }
code() { eq "$1 → $2 $3" "$2 $3" "$STATUS $(j 'b&&b.error&&b.error.code')"; }
sc() { echo; echo "== $1"; }

signup() { # signup LOGIN NAME → 전역 TOKEN_<LOGIN>
  req POST /v1/auth/signup "{\"loginId\":\"$1\",\"password\":\"Passw0rd$RANDOM\",\"name\":\"$2\"}"
}
ME_A="${RUN}a"; ME_B="${RUN}b"; ME_C="${RUN}c"
PW="Passw0rd1"
reg() { req POST /v1/auth/signup "{\"loginId\":\"$1\",\"password\":\"$PW\",\"name\":\"$2\"}"; }

# ---------------------------------------------------------------- 운영
sc "운영: GET /health (PR-52)"
req GET /health
status "health" 200
eq "database 연결 up" "up" "$(j 'b.checks.database')"
req GET /docs/
status "Swagger UI" 200

# ---------------------------------------------------------------- SC-01
sc "SC-01 첫 가입부터 첫 일정 등록까지"
req GET /v1/categories
code "1a 미인증 접근" 401 AUTH_TOKEN_INVALID
reg "$ME_A" "에이"
status "2 가입" 201
TA="$(j 'b.accessToken')"
eq "4 가입 직후 자동 로그인(AT·Bearer·900초)" "Bearer 900" "$(j 'b.tokenType+" "+b.expiresIn')"
reg "$ME_A" "에이"
code "2a 중복 로그인ID" 409 LOGIN_ID_TAKEN
req POST /v1/auth/signup '{"loginId":"AB","password":"short","name":""}'
eq "2b 형식 위반 400" "400" "$STATUS"
req GET /v1/categories "" "$TA"
status "3 카테고리 조회" 200
eq "3 가입 시 '기본' 1개" "1 기본 true" "$(j 'b.items.length+" "+b.items[0].name+" "+b.items[0].isDefault')"
req POST /v1/schedules '{"title":"첫 일정","allDay":true,"startDate":"2099-12-10","endDate":"2099-12-10"}' "$TA"
status "5-6 종일 일정 등록(시간·카테고리 생략)" 201
S1="$(j 'b.scheduleId')"
eq "6 기본 카테고리 배정" "기본" "$(j 'b.categoryName')"
req GET "/v1/schedules" "" "$TA"
eq "7 목록 1건, 시작 전" "1 NOT_STARTED" "$(j 'b.items.length+" "+b.items[0].progressStatus')"
req POST /v1/schedules '{"title":"   ","allDay":true,"startDate":"2099-12-10","endDate":"2099-12-10"}' "$TA"
eq "5a 공백 제목 거부" "400" "$STATUS"
req POST /v1/schedules '{"title":"역전","allDay":false,"startDate":"2099-12-10","startTime":"10:00","endDate":"2099-12-10","endTime":"09:00"}' "$TA"
eq "5b 시작>종료 거부" "400 END_BEFORE_START" "$STATUS $(j 'b.error.fields.endDate')"
req POST /v1/schedules '{"title":"동일","allDay":false,"startDate":"2099-12-10","startTime":"10:00","endDate":"2099-12-10","endTime":"10:00"}' "$TA"
status "5b 시작=종료는 저장" 201
req POST /v1/auth/login "{\"loginId\":\"$ME_A\",\"password\":\"Wrong0000\"}"
code "4a 틀린 비밀번호" 401 AUTH_INVALID_CREDENTIALS
req POST /v1/auth/login "{\"loginId\":\"nobody$RUN\",\"password\":\"Wrong0000\"}"
code "4a 없는 ID도 같은 오류(구분 불가)" 401 AUTH_INVALID_CREDENTIALS

# ---------------------------------------------------------------- SC-02
sc "SC-02 로그인 유지·토큰 재발급·로그아웃"
req POST /v1/auth/login "{\"loginId\":\"$ME_A\",\"password\":\"$PW\"}" "" 2>/dev/null
LOGIN_AT="$(j 'b.accessToken')"
RT_COOKIE="$(grep -i '^set-cookie: refresh_token=' "$HDRS" | sed -E 's/^[^=]*=([^;]*).*/\1/' | tr -d '\r')"
if [ "$STATUS" = 200 ] && [ -n "$RT_COOKIE" ]; then
  ok "로그인 200 + refresh_token 쿠키"
  grep -i '^set-cookie: refresh_token=' "$HDRS" | grep -qi 'HttpOnly' && ok "쿠키 HttpOnly" || bad "쿠키 HttpOnly" 있음 없음
  grep -i '^set-cookie: refresh_token=' "$HDRS" | grep -qi 'Path=/v1/auth/refresh' && ok "쿠키 Path=/v1/auth/refresh" || bad "쿠키 Path" 있음 없음
  req POST /v1/auth/refresh "" "" -H "Origin: $ORIGIN" -b "refresh_token=$RT_COOKIE"
  status "2 재발급" 200
  NEW_RT="$(grep -i '^set-cookie: refresh_token=' "$HDRS" | sed -E 's/^[^=]*=([^;]*).*/\1/' | tr -d '\r')"
  [ -n "$NEW_RT" ] && [ "$NEW_RT" != "$RT_COOKIE" ] && ok "RT 회전(새 값)" || bad "RT 회전" 새값 동일
  req POST /v1/auth/refresh "" "" -H "Origin: $ORIGIN" -b "refresh_token=$RT_COOKIE"
  code "2a 사용한 RT 재사용(replay) 거부" 401 AUTH_REFRESH_INVALID
  req POST /v1/auth/refresh "" "" -H "Origin: https://evil.example" -b "refresh_token=$NEW_RT"
  eq "PR-43 다른 Origin 재발급 거부" "401" "$STATUS"
  req POST /v1/auth/logout "" "$LOGIN_AT" -H "Origin: $ORIGIN" -b "refresh_token=$NEW_RT"
  eq "4 로그아웃 성공(2xx)" "2" "${STATUS:0:1}"
  req POST /v1/auth/refresh "" "" -H "Origin: $ORIGIN" -b "refresh_token=$NEW_RT"
  eq "4 로그아웃 후 RT 사용 불가" "401" "$STATUS"
else
  bad "로그인 200" 200 "$STATUS"
fi
req GET /v1/schedules "" "$TA"
status "4a 로그아웃과 무관하게 다른 기기 AT 유효(SQ-03)" 200

# ---------------------------------------------------------------- SC-03
sc "SC-03 카테고리 추가 후 일정 등록"
req POST /v1/categories '{"name":"업무"}' "$TA"
status "1 카테고리 '업무' 추가" 201
CAT_WORK="$(j 'b.categoryId')"
req POST /v1/categories '{"name":" 업무 "}' "$TA"
code "1a 공백 제거 후 중복" 409 CATEGORY_NAME_TAKEN
req POST /v1/categories '{"name":"   "}' "$TA"
eq "1b 공백만 거부" "400" "$STATUS"
req POST /v1/schedules "{\"title\":\"주간 보고\",\"categoryId\":$CAT_WORK,\"allDay\":false,\"startDate\":\"2099-12-10\",\"startTime\":\"09:00\",\"endDate\":\"2099-12-10\",\"endTime\":\"10:00\"}" "$TA"
status "2 업무 카테고리 일정" 201
S_WORK="$(j 'b.scheduleId')"
eq "2 categoryName" "업무" "$(j 'b.categoryName')"
req GET "/v1/schedules?categoryId=$CAT_WORK" "" "$TA"
eq "3 카테고리 필터" "1" "$(j 'b.items.length')"

# ---------------------------------------------------------------- SC-04
sc "SC-04 일정 수정·삭제와 소유자 권한"
req PATCH "/v1/schedules/$S_WORK" '{"startTime":"13:00","endTime":"14:00"}' "$TA"
status "2 시간 수정" 200
eq "2 반영됨" "13:00" "$(j 'b.startTime')"
req PATCH "/v1/schedules/$S_WORK" '{"startTime":"15:00","endTime":"14:00"}' "$TA"
eq "2a 시작>종료 거부" "400" "$STATUS"
req GET "/v1/schedules/$S_WORK" "" "$TA"
eq "2a 기존 값 유지" "13:00" "$(j 'b.startTime')"
reg "$ME_B" "비"; TB="$(j 'b.accessToken')"
reg "$ME_C" "씨"; TC="$(j 'b.accessToken')"
req PATCH "/v1/schedules/$S_WORK" '{"title":"해킹"}' "$TB"
code "1b 보이지 않는 타인 일정 수정 → 404" 404 SCHEDULE_NOT_FOUND
req DELETE "/v1/schedules/$S_WORK" "" "$TB"
code "1b 타인 일정 삭제 → 404" 404 SCHEDULE_NOT_FOUND
req GET "/v1/schedules/$S_WORK" "" "$TA"
eq "1b 데이터 불변" "주간 보고" "$(j 'b.title')"
req DELETE "/v1/schedules/$S1" "" "$TA"
status "3 내 일정 삭제" 204
req GET "/v1/schedules/$S1" "" "$TA"
status "3 삭제 후 조회" 404

# ---------------------------------------------------------------- SC-05/06
sc "SC-05·06 반복 일정 등록·펼침·전체 수정·삭제"
req POST /v1/schedules '{"title":"팀 회의","allDay":false,"startDate":"2026-12-07","startTime":"10:00","endDate":"2026-12-07","endTime":"11:00","recurrence":{"frequency":"WEEKLY","untilDate":null}}' "$TA"
status "SC-05 1 매주·무한 등록" 201
S_REC="$(j 'b.scheduleId')"
req GET "/v1/schedules?mine=true&categoryId=1" "" "$TA"
req GET "/v1/schedules" "" "$TA"
eq "2 목록에는 팀 회의 1건" "1" "$(j 'b.items.filter(i=>i.title==="팀 회의").length')"
req GET "/v1/calendar/occurrences?from=2026-12-01&to=2026-12-31" "" "$TA"
status "3 12월 캘린더" 200
eq "3 12/7·14·21·28" '["2026-12-07","2026-12-14","2026-12-21","2026-12-28"]' "$(j 'b.items.filter(i=>i.title==="팀 회의").map(i=>i.startDate)')"
req GET "/v1/calendar/occurrences?from=2027-01-01&to=2027-01-31" "" "$TA"
eq "4 1/4·11·18·25" '["2027-01-04","2027-01-11","2027-01-18","2027-01-25"]' "$(j 'b.items.filter(i=>i.title==="팀 회의").map(i=>i.startDate)')"
req GET "/v1/calendar/occurrences?from=2026-01-01&to=2026-12-31" "" "$TA"
eq "캘린더 62일 초과 거부" "400" "$STATUS"
req POST /v1/schedules '{"title":"종료역전","allDay":true,"startDate":"2026-12-07","endDate":"2026-12-07","recurrence":{"frequency":"DAILY","untilDate":"2026-12-01"}}' "$TA"
eq "SC-05 1d 반복 종료일<시작일 거부" "400" "$STATUS"
req PATCH "/v1/schedules/$S_REC" '{"startTime":"14:00","endTime":"15:00"}' "$TA"
status "SC-06 2 시간 수정(전체 적용)" 200
req GET "/v1/calendar/occurrences?from=2026-12-14&to=2026-12-14" "" "$TA"
eq "SC-06 2 12/14 회차도 14:00" "14:00" "$(j 'b.items.filter(i=>i.title==="팀 회의")[0].startTime')"
req PATCH "/v1/schedules/$S_REC" '{"recurrence":{"frequency":"DAILY","untilDate":null}}' "$TA"
status "SC-06 3 매일로 변경" 200
req GET "/v1/calendar/occurrences?from=2026-12-14&to=2026-12-16" "" "$TA"
eq "SC-06 3 3일 모두 펼침" "3" "$(j 'b.items.filter(i=>i.title==="팀 회의").length')"
req DELETE "/v1/schedules/$S_REC" "" "$TA"
status "SC-06 4 삭제" 204
req GET "/v1/calendar/occurrences?from=2026-12-14&to=2026-12-16" "" "$TA"
eq "SC-06 4 모든 회차 사라짐" "0" "$(j 'b.items.filter(i=>i.title==="팀 회의").length')"

# ---------------------------------------------------------------- SC-07/08
sc "SC-07·08 완료 표시와 진행 상태 필터"
req POST /v1/schedules '{"title":"지난 일정","allDay":false,"startDate":"2020-01-05","startTime":"09:00","endDate":"2020-01-05","endTime":"18:00"}' "$TA"
S_OLD="$(j 'b.scheduleId')"
req GET "/v1/schedules?progressStatus=OVERDUE" "" "$TA"
eq "SC-08 1 기한 초과 미완료에 포함" "1" "$(j 'b.items.filter(i=>i.scheduleId=='"$S_OLD"').length')"
req PUT "/v1/schedules/$S_OLD/completion" '{"completed":true}' "$TA"
status "SC-07 2 완료 표시" 200
eq "SC-07 2 DONE" "DONE" "$(j 'b.progressStatus')"
req GET "/v1/schedules?progressStatus=OVERDUE" "" "$TA"
eq "SC-08 2 완료 후 필터에서 빠짐" "0" "$(j 'b.items.filter(i=>i.scheduleId=='"$S_OLD"').length')"
req GET "/v1/schedules?progressStatus=DONE" "" "$TA"
eq "SC-07 3 완료 필터에 보임" "1" "$(j 'b.items.filter(i=>i.scheduleId=='"$S_OLD"').length')"
req PUT "/v1/schedules/$S_OLD/completion" '{"completed":false}' "$TA"
eq "SC-07 4 완료 취소 → 현재 시각 기준 상태" "OVERDUE" "$(j 'b.progressStatus')"

# ---------------------------------------------------------------- SC-09~13
sc "SC-09 공유 요청(A→B)"
req POST /v1/share-requests "{\"providerLoginId\":\"$ME_B\",\"message\":\"일정 공유 부탁드립니다\"}" "$TA"
status "1-2 요청" 201
SR1="$(j 'b.shareRequestId')"
eq "2 상태 REQUESTED" "REQUESTED" "$(j 'b.status')"
req GET "/v1/share-requests?box=sent" "" "$TA"
eq "2 A 보낸 목록에 B" "$ME_B" "$(j 'b.items[0].provider.loginId')"
req GET "/v1/share-requests?box=received" "" "$TB"
eq "3 B 받은 목록에 A" "$ME_A" "$(j 'b.items[0].requester.loginId')"
req POST /v1/share-requests "{\"providerLoginId\":\"$ME_A\",\"message\":\"자기\"}" "$TA"
eq "1b 자기 자신 거부" "400" "$STATUS"
req POST /v1/share-requests "{\"providerLoginId\":\"nobody$RUN\",\"message\":\"없음\"}" "$TA"
status "1c 없는 로그인ID" 404
req POST /v1/share-requests "{\"providerLoginId\":\"$ME_B\",\"message\":\"중복\"}" "$TA"
eq "1d 진행 중 중복 거부" "409" "$STATUS"
M201="$(node -e 'console.log("가".repeat(201))')"
req POST /v1/share-requests "{\"providerLoginId\":\"$ME_C\",\"message\":\"$M201\"}" "$TA"
eq "1a 201자 거부" "400" "$STATUS"
req POST /v1/share-requests "{\"providerLoginId\":\"$ME_A\",\"message\":\"역방향\"}" "$TB"
status "1e B→A 요청은 별개로 허용" 201
SR_BA="$(j 'b.shareRequestId')"
req POST "/v1/share-requests/$SR_BA/cancel" "" "$TB"
status "(정리) B→A 취소" 200

sc "SC-10 공유 승인과 구분 표시 (B의 카테고리 '기본'·'업무'·'가족')"
req POST /v1/categories '{"name":"업무"}' "$TB"; CB_WORK="$(j 'b.categoryId')"
req POST /v1/categories '{"name":"가족"}' "$TB"; CB_FAM="$(j 'b.categoryId')"
req POST /v1/schedules "{\"title\":\"B 업무일정\",\"categoryId\":$CB_WORK,\"allDay\":true,\"startDate\":\"2099-12-09\",\"endDate\":\"2099-12-10\"}" "$TB"; SB_WORK="$(j 'b.scheduleId')"
req POST /v1/schedules "{\"title\":\"B 가족일정\",\"categoryId\":$CB_FAM,\"allDay\":true,\"startDate\":\"2099-12-09\",\"endDate\":\"2099-12-09\"}" "$TB"; SB_FAM="$(j 'b.scheduleId')"
req GET /v1/schedules "" "$TA"
eq "2a 요청됨 동안 B 일정은 안 보임" "0" "$(j 'b.items.filter(i=>i.title.startsWith("B ")).length')"
req POST "/v1/share-requests/$SR1/approve" '{"categoryIds":[]}' "$TB"
eq "1a 카테고리 미선택 승인 거부" "400" "$STATUS"
req POST "/v1/share-requests/$SR1/approve" "{\"categoryIds\":[$CB_WORK]}" "$TA"
eq "요청자 A는 승인 불가(제공자만)" "403" "$STATUS"
req POST "/v1/share-requests/$SR1/approve" "{\"categoryIds\":[$CB_WORK]}" "$TB"
status "1-2 B가 '업무'만 승인" 200
eq "2 상태 APPROVED" "APPROVED" "$(j 'b.status')"
req GET /v1/schedules "" "$TA"
eq "3 A 목록에 B 업무일정(제공자명 표시)" "비" "$(j 'b.items.filter(i=>i.title==="B 업무일정")[0].providerName')"
eq "3a B 가족일정은 안 보임" "0" "$(j 'b.items.filter(i=>i.title==="B 가족일정").length')"
req GET "/v1/schedules/$SB_WORK" "" "$TA"
status "5 상세 조회 가능" 200
req PATCH "/v1/schedules/$SB_WORK" '{"title":"변조"}' "$TA"
code "5 공유받은 일정 수정 → 403" 403 FORBIDDEN
req DELETE "/v1/schedules/$SB_WORK" "" "$TA"
code "5 공유받은 일정 삭제 → 403" 403 FORBIDDEN
req PUT "/v1/schedules/$SB_WORK/completion" '{"completed":true}' "$TA"
code "5 공유받은 일정 완료 → 403" 403 FORBIDDEN
req GET "/v1/schedules/$SB_FAM" "" "$TA"
status "3a 비공유 카테고리 상세 → 404" 404
req GET "/v1/calendar/occurrences?from=2099-12-01&to=2099-12-31" "" "$TA"
eq "4 캘린더에도 B 업무일정만" '["B 업무일정"]' "$(j 'b.items.filter(i=>i.title.startsWith("B ")).map(i=>i.title)')"
req PATCH "/v1/schedules/$SB_WORK" '{"title":"B 업무일정 수정"}' "$TB"
req GET "/v1/schedules/$SB_WORK" "" "$TA"
eq "3c B 수정이 A 다음 조회에 반영" "B 업무일정 수정" "$(j 'b.title')"
req GET /v1/schedules "" "$TB"
eq "3a B 화면엔 A 일정이 없음" "0" "$(j 'b.items.filter(i=>i.providerId).length')"
req POST "/v1/share-requests/$SR1/approve" "{\"categoryIds\":[$CB_WORK]}" "$TB"
eq "이미 승인된 요청 재승인 거부" "409" "$STATUS"

sc "SC-14 제공자·기간·조건 필터"
req GET "/v1/schedules" "" "$TA"
PID="$(j 'b.items.filter(i=>i.title.startsWith("B 업무")).map(i=>i.providerId)[0]')"
req GET "/v1/schedules?providerId=$PID" "" "$TA"
eq "1 제공자만 선택하면 내 일정 제외" "true" "$(j 'b.items.length>0&&b.items.every(i=>i.providerId!=null)')"
req GET "/v1/schedules?providerId=$PID&mine=true" "" "$TA"
eq "1 '내 일정'과 함께 선택" "true" "$(j 'b.items.some(i=>i.providerId==null)&&b.items.some(i=>i.providerId!=null)')"
req GET "/v1/schedules?providerId=$PID&from=2099-12-10&to=2099-12-16" "" "$TA"
eq "2 경계 접촉(12/9~12/10) 포함" "1" "$(j 'b.items.length')"
req GET "/v1/schedules?providerId=$PID&from=2099-12-11&to=2099-12-16" "" "$TA"
eq "2 기간 밖은 제외" "0" "$(j 'b.items.length')"
req GET "/v1/schedules?from=2099-12-16&to=2099-12-10" "" "$TA"
eq "2a 시작일>종료일 거부" "400" "$STATUS"
req GET "/v1/schedules?providerId=$PID&progressStatus=DONE" "" "$TA"
eq "3 조건은 모두 AND" "0" "$(j 'b.items.length')"
req GET "/v1/schedules?sort=end&order=desc" "" "$TA"
status "4 종료 일시 내림차순 정렬" 200

sc "SC-11 거절 / SC-12 취소 / SC-13 공유 중지·구독 해제"
req POST /v1/share-requests "{\"providerLoginId\":\"$ME_C\",\"message\":\"거절될 요청\"}" "$TA"; SR2="$(j 'b.shareRequestId')"
req POST "/v1/share-requests/$SR2/reject" "" "$TC"
eq "SC-11 1 거절" "REJECTED" "$(j 'b.status')"
req POST "/v1/share-requests/$SR2/approve" "{\"categoryIds\":[1]}" "$TC"
eq "SC-11 종료된 요청은 더 못 바꿈" "409" "$STATUS"
req POST /v1/share-requests "{\"providerLoginId\":\"$ME_C\",\"message\":\"다시 요청\"}" "$TA"
status "SC-11 3 재요청 가능" 201
SR3="$(j 'b.shareRequestId')"
req POST "/v1/share-requests/$SR3/cancel" "" "$TC"
eq "SC-12 요청자가 아니면 취소 불가" "403" "$STATUS"
req POST "/v1/share-requests/$SR3/cancel" "" "$TA"
eq "SC-12 1 A가 취소" "CANCELED" "$(j 'b.status')"
req POST "/v1/share-requests/$SR3/reject" "" "$TC"
eq "SC-11 1a 취소된 요청은 거절 불가" "409" "$STATUS"
req POST "/v1/share-requests/$SR1/cancel" "" "$TA"
eq "SC-12 1a 승인된 요청은 취소 불가" "409" "$STATUS"
req POST "/v1/share-requests/$SR1/stop" "" "$TA"
eq "SC-13 제공자가 아니면 공유 중지 불가" "403" "$STATUS"
req POST "/v1/share-requests/$SR1/stop" "" "$TB"
eq "SC-13 1 B가 공유 중지" "STOPPED" "$(j 'b.status')"
req GET "/v1/schedules" "" "$TA"
eq "SC-13 2 A 목록에서 B 일정 사라짐" "0" "$(j 'b.items.filter(i=>i.providerId!=null).length')"
req GET "/v1/schedules/$SB_WORK" "" "$TA"
status "SC-13 2a 상세도 조회 불가(서버 필터)" 404
req POST "/v1/share-requests/$SR1/unsubscribe" "" "$TA"
eq "SC-13 1b 이미 종료된 요청 거부" "409" "$STATUS"
req POST /v1/share-requests "{\"providerLoginId\":\"$ME_B\",\"message\":\"재구독\"}" "$TA"; SR4="$(j 'b.shareRequestId')"
status "SC-13 1c 종료 뒤 새 요청" 201
req POST "/v1/share-requests/$SR4/approve" "{\"categoryIds\":[$CB_WORK]}" "$TB"
req POST "/v1/share-requests/$SR4/unsubscribe" "" "$TA"
eq "SC-13 1a A가 구독 해제" "UNSUBSCRIBED" "$(j 'b.status')"
req GET "/v1/schedules" "" "$TA"
eq "SC-13 해제 후 B 일정 안 보임" "0" "$(j 'b.items.filter(i=>i.providerId!=null).length')"

# ---------------------------------------------------------------- SC-17
sc "SC-17 카테고리 이름 변경·삭제"
req POST /v1/categories '{"name":"운동"}' "$TA"; CAT_EX="$(j 'b.categoryId')"
for t in 1 2; do req POST /v1/schedules "{\"title\":\"운동$t\",\"categoryId\":$CAT_EX,\"allDay\":true,\"startDate\":\"2099-12-0$t\",\"endDate\":\"2099-12-0$t\"}" "$TA"; done
req POST /v1/schedules "{\"title\":\"운동반복\",\"categoryId\":$CAT_EX,\"allDay\":true,\"startDate\":\"2099-12-03\",\"endDate\":\"2099-12-03\",\"recurrence\":{\"frequency\":\"WEEKLY\",\"untilDate\":null}}" "$TA"
req PATCH "/v1/categories/$CAT_EX" '{"name":"헬스"}' "$TA"
status "1 이름 변경" 200
req PATCH "/v1/categories/$CAT_EX" '{"name":"업무"}' "$TA"
code "1a 다른 카테고리와 같은 이름" 409 CATEGORY_NAME_TAKEN
req GET /v1/categories "" "$TA"
CAT_DEF="$(j 'b.items.find(c=>c.isDefault).categoryId')"
req DELETE "/v1/categories/$CAT_DEF" "" "$TA"
eq "2a 기본 카테고리 삭제 불가" "4" "${STATUS:0:1}"
req DELETE "/v1/categories/$CAT_EX" "" "$TA"
status "2 헬스 삭제" 204
req GET "/v1/schedules?categoryId=$CAT_DEF" "" "$TA"
eq "2 일정 3건이 '기본'으로 이동(반복 포함)" "3" "$(j 'b.items.filter(i=>i.title.startsWith("운동")).length')"
req GET /v1/categories "" "$TB"
req DELETE "/v1/categories/$CAT_EX" "" "$TB"
eq "타인 카테고리 삭제 거부(404)" "404" "$STATUS"

# ---------------------------------------------------------------- SC-21 + 정리
sc "SC-21 회원 탈퇴 (테스트 계정 정리 겸용)"
req DELETE /v1/me "" "$TA"
status "A 탈퇴" 204
req GET /v1/me "" "$TA"
eq "탈퇴 후 토큰 사용 불가" "401" "$STATUS"
req GET "/v1/share-requests?box=received" "" "$TB"
eq "A 탈퇴로 공유 요청 이력도 정리(B 받은 목록에 A 없음)" "0" "$(j 'b.items.filter(i=>i.requester.loginId==="'"$ME_A"'").length')"
req DELETE /v1/me "" "$TB"; status "B 탈퇴" 204
req DELETE /v1/me "" "$TC"; status "C 탈퇴" 204
req POST /v1/auth/login "{\"loginId\":\"$ME_A\",\"password\":\"$PW\"}"
eq "탈퇴한 계정 로그인 불가" "401" "$STATUS"

echo
echo "결과: 통과 $PASS_COUNT, 실패 $FAIL_COUNT"
[ "$FAIL_COUNT" -eq 0 ]
