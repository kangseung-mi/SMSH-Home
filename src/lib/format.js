export const won = (n) => Math.round(Number(n) || 0).toLocaleString('ko-KR');
export const parseWon = (s) => Number(String(s ?? '').replace(/[^\d]/g, '')) || 0;
export const STATUS = {
  considering: { label: '고민 중', next: 'decided' },
  decided: { label: '결정', next: 'purchased' },
  purchased: { label: '구매 완료', next: 'considering' }
};
export const ROOMS = ['집 전체', '거실', '침실', '주방', '욕실', '현관·기타'];
// 받침이 있으면 '이', 없으면 '가'
export const iga = (w) => {
  const c = String(w).slice(-1).charCodeAt(0);
  return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? '이' : '가';
};
