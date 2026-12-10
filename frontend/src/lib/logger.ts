// console을 쓰는 유일한 파일. 개발 모드에서만 출력하고 운영 빌드에서는 아무것도 하지 않는다.
// 토큰·비밀번호·요청/응답 본문은 넘기지 않는다.
const dev = import.meta.env.DEV;

export const logger = {
  warn(message: string, meta?: Record<string, string | number>) {
    if (dev) console.warn(`[mycalendar] ${message}`, meta ?? "");
  },
  error(message: string, meta?: Record<string, string | number>) {
    if (dev) console.error(`[mycalendar] ${message}`, meta ?? "");
  },
};
