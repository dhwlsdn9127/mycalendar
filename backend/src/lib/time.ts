const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

// 프로세스 시간대와 무관하게 KST 날짜·시각을 돌려준다(PR-49).
export function nowKst(): { date: string; time: string } {
  const iso = new Date(Date.now() + KST_OFFSET_MS).toISOString(); // YYYY-MM-DDTHH:mm:ss.sssZ
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}
