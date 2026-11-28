// 캘린더에 자동으로 보여 줄 일정 (저장하지 않고 그때그때 계산해요 → 같은 일정이 여러 번 생기지 않아요)
// 각 일정에는 '연결 ID'(key)가 있어요: 예) budget:<항목id>:delivery
// 일정 날짜가 와도 결제·거래를 자동으로 완료하지 않아요. 보여 주기만 해요.

const pad = (n) => String(n).padStart(2, '0');
const dstr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// 범위 안의 매달 같은 날짜들 (말일이 짧은 달은 그달 마지막 날)
function monthlyDates(day, from, to, until) {
  const out = [];
  const s = new Date(from + 'T00:00:00');
  const e = new Date(to + 'T00:00:00');
  for (let d = new Date(s.getFullYear(), s.getMonth(), 1); d <= e; d.setMonth(d.getMonth() + 1)) {
    const dim = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    const x = dstr(new Date(d.getFullYear(), d.getMonth(), Math.min(day, dim)));
    if (x >= from && x <= to && (!until || x <= until)) out.push(x);
  }
  return out;
}

/**
 * @param sync  워크스페이스의 calendar_sync 설정
 * @param from,to  'YYYY-MM-DD' (to 포함)
 * @returns [{key, date, title, cat, source, sourceId}]
 */
export function autoEvents({ sync = {}, budgetItems = [], assets = [], liabilities = [] }, from, to) {
  const out = [];
  const inRange = (d) => d && d >= from && d <= to;
  const add = (key, date, title, cat, source, sourceId) => out.push({ key, date, title, cat, source, sourceId, auto: true });
  for (const i of budgetItems) {
    if (sync.purchase && inRange(i.purchase_on)) add(`budget:${i.id}:purchase`, i.purchase_on, `구매 예정 · ${i.name}`, '이사', 'budget', i.id);
    if (sync.delivery && inRange(i.delivery_on)) add(`budget:${i.id}:delivery`, i.delivery_on, `배송·설치 · ${i.name}`, '가전·가구 배송', 'budget', i.id);
    if (sync.payment && inRange(i.payment_due_on)) add(`budget:${i.id}:payment`, i.payment_due_on, `결제 예정 · ${i.name}`, '카드 결제', 'budget', i.id);
  }
  for (const a of assets.filter((x) => !x.archived)) {
    if (sync.maturity && inRange(a.matures_on)) add(`asset:${a.id}:maturity`, a.matures_on, `만기 · ${a.name}`, '예적금 만기', 'asset', a.id);
    if (sync.saving && a.payment_day) {
      for (const d of monthlyDates(a.payment_day, from, to, a.matures_on)) add(`asset:${a.id}:pay:${d}`, d, `납입 · ${a.name}`, '적금 납입', 'asset', a.id);
    }
  }
  for (const l of liabilities.filter((x) => !x.archived && Number(x.remaining_principal) > 0)) {
    if (sync.loan && l.pay_day) {
      for (const d of monthlyDates(l.pay_day, from, to, l.matures_on)) add(`loan:${l.id}:${d}`, d, `대출 상환 · ${l.name}`, '대출 상환', 'loan', l.id);
    }
  }
  // 같은 연결 ID는 한 번만
  const seen = new Set();
  return out.filter((e) => (seen.has(e.key) ? false : (seen.add(e.key), true)));
}

export const SYNC_OPTIONS = [
  ['purchase', '구매 예정일', '예산 항목'], ['delivery', '배송·설치 예정일', '예산 항목'], ['payment', '결제 예정일', '예산 항목'],
  ['saving', '적금·연금 납입일', '자산'], ['maturity', '예적금 만기일', '자산'], ['loan', '대출 상환일', '부채']
];
