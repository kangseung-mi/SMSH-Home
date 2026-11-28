// 자산·부채·수입·지출 계산. 화면과 분리해 두면 테스트하기 쉬워요.

export const ASSET_TYPES = [
  { group: '현금·예금', types: ['현금', '입출금통장', 'CMA', '예금', '적금', '청약통장'] },
  { group: '투자', types: ['국내주식', '해외주식', 'ETF', 'ISA', '연금저축', 'IRP', '비트코인', '기타 가상자산'] },
  { group: '실물·부동산', types: ['금', '부동산', '임차보증금'] },
  { group: '기타', types: ['보험 해약환급금', '기타 자산'] }
];
export const INVEST_TYPES = ASSET_TYPES[1].types;
export const SAVING_TYPES = ['예금', '적금', '청약통장'];
export const groupOf = (type) => ASSET_TYPES.find((g) => g.types.includes(type))?.group || '기타';
export const LIABILITY_TYPES = ['주택담보대출', '신용대출', '전세자금대출', '가족 차용금', '기타 부채'];
export const REPAY_METHODS = ['원리금균등', '원금균등', '만기일시상환', '직접 입력'];
export const GRAMS_PER_DON = 3.75;

// 거래 유형: 어떻게 집계되는지까지 함께 적어 둬요
export const TX_TYPES = {
  expense:        { label: '지출', kind: 'expense', from: true, sign: -1 },
  income:         { label: '수입', kind: 'income', to: true, sign: 1 },
  transfer:       { label: '계좌 간 이체', from: true, to: true, needBoth: true },
  saving:         { label: '저축', from: true, to: true, needBoth: true },
  invest_buy:     { label: '투자 매수', from: true, to: true, needBoth: true },
  invest_sell:    { label: '투자 매도', from: true, to: true, needBoth: true },
  refund:         { label: '환불', kind: 'expense', to: true, sign: 1 },
  interest:       { label: '이자 납부', kind: 'expense', from: true, liability: true, sign: -1 },
  loan_principal: { label: '대출 원금 상환', from: true, liability: true, needLiability: true },
  loan_draw:      { label: '대출 실행', to: true, liability: true, needLiability: true },
  valuation:      { label: '자산 평가액 조정', to: true, needTo: true, signed: true }
};
export const MAIN_TYPES = ['expense', 'income', 'transfer'];

const n = (v) => Number(v) || 0;

/** 종목 하나의 평가액·원금(원화) */
export function holdingValue(h) {
  const fx = n(h.fx_rate) || 1;
  const value = Math.round(n(h.quantity) * n(h.current_price) * fx);
  const cost = Math.round(n(h.quantity) * n(h.avg_price) * fx);
  return { value, cost, gain: value - cost, rate: cost ? (value - cost) / cost : null };
}

/**
 * 자산 하나의 평가액. 투자 계좌는 예수금(current_value) + 종목 합계,
 * 금은 보유 중량 × 현재 단가(입력했을 때), 그 밖에는 current_value.
 * share 는 소유 지분(%)을 반영한 금액이에요.
 */
export function assetValue(a, holdings = []) {
  const hs = holdings.filter((h) => h.asset_id === a.id).map(holdingValue);
  let value;
  let cost = n(a.principal);
  if (INVEST_TYPES.includes(a.type) && hs.length) {
    value = n(a.current_value) + hs.reduce((s, h) => s + h.value, 0);
  } else if (a.type === '금' && a.quantity != null && a.unit_price != null && n(a.unit_price) > 0) {
    value = Math.round(n(a.quantity) * n(a.unit_price));
  } else {
    value = n(a.current_value);
  }
  if (INVEST_TYPES.includes(a.type) && hs.length) {
    // 투자 원금 = 종목 매입 원금 + 예수금
    cost = n(a.current_value) + hs.reduce((s, h) => s + h.cost, 0);
  }
  const share = n(a.share_pct || 100) / 100;
  const isInvest = INVEST_TYPES.includes(a.type) || a.type === '금';
  return {
    value, share: Math.round(value * share), cost,
    gain: isInvest ? value - cost : null,
    rate: isInvest && cost ? (value - cost) / cost : null
  };
}

/** 오래된 평가 정보인지 (기본 30일) */
export function isStale(dateStr, today = new Date(), days = 30) {
  if (!dateStr) return true;
  const d = new Date(dateStr + 'T00:00:00');
  return (today - d) / 86400000 > days;
}

/**
 * 소유자 필터. who: 'all' | 'me' | 'partner' | 'joint'
 * owner_id 가 null 이면 공동.
 */
export function ownedBy(row, who, me) {
  if (who === 'all') return true;
  if (who === 'joint') return row.owner_id == null;
  if (who === 'me') return row.owner_id === me;
  return row.owner_id != null && row.owner_id !== me;
}

/** 총자산·총부채·순자산. 공동 자산은 한 줄이라 한 번만 더해져요. */
export function netWorth(assets, holdings, liabilities, who = 'all', me = null) {
  const as = assets.filter((a) => !a.archived && ownedBy(a, who, me));
  const ls = liabilities.filter((l) => !l.archived && ownedBy(l, who, me));
  const rows = as.map((a) => ({ asset: a, ...assetValue(a, holdings) }));
  const totalAssets = rows.reduce((s, r) => s + r.share, 0);
  const totalDebt = ls.reduce((s, l) => s + n(l.remaining_principal), 0);
  const invest = rows.filter((r) => r.gain != null);
  const investCost = invest.reduce((s, r) => s + r.cost, 0);
  const investGain = invest.reduce((s, r) => s + r.gain, 0);
  const byGroup = ASSET_TYPES.map((g) => ({ group: g.group, value: rows.filter((r) => g.types.includes(r.asset.type)).reduce((s, r) => s + r.share, 0) }));
  return {
    rows, totalAssets, totalDebt, net: totalAssets - totalDebt, byGroup,
    investGain, investRate: investCost ? investGain / investCost : null
  };
}

/**
 * 한 달 수입·지출 집계 규칙
 * - 수입: income 만 (대출 실행·이체·투자 매도·평가액 조정은 수입이 아니에요)
 * - 지출: expense + interest − refund (환불은 지출에서 빼요)
 * - 저축·투자 납입: saving + invest_buy (자산 간 이동이라 지출이 아니에요)
 * - 대출 원금 상환은 지출이 아니라 빚을 줄인 것으로 따로 보여 줘요
 */
export function monthSummary(txs, ym, who = 'all', me = null) {
  const inMonth = txs.filter((t) => t.occurred_on?.startsWith(ym) && actorMatch(t, who, me));
  const total = (types) => inMonth.filter((t) => types.includes(t.type)).reduce((s, t) => s + n(t.amount), 0);
  const income = total(['income']);
  const expense = total(['expense', 'interest']) - total(['refund']);
  return {
    income, expense, diff: income - expense,
    savingInvest: total(['saving', 'invest_buy']),
    loanPrincipal: total(['loan_principal']),
    count: inMonth.length, list: inMonth
  };
}
export function actorMatch(t, who, me) {
  if (who === 'all') return true;
  if (who === 'joint') return t.actor_id == null;
  if (who === 'me') return t.actor_id === me;
  return t.actor_id != null && t.actor_id !== me;
}

/** 카테고리별 지출 (환불 차감) */
export function expenseByCategory(list, categories) {
  const m = new Map();
  for (const t of list) {
    if (!['expense', 'interest', 'refund'].includes(t.type)) continue;
    const k = t.category_id || 'none';
    m.set(k, (m.get(k) || 0) + (t.type === 'refund' ? -n(t.amount) : n(t.amount)));
  }
  return [...m.entries()].map(([id, v]) => ({ id, name: categories.find((c) => c.id === id)?.name || '미분류', value: v }))
    .filter((x) => x.value > 0).sort((a, b) => b.value - a.value);
}

/**
 * 대출 상환 예정표 (예정일 기준, 실제 상환 기록과는 따로)
 * @returns [{no, date, principal, interest, payment, balance}]
 */
export function loanSchedule(l, maxRows = 600) {
  const P = n(l.remaining_principal);
  const r = n(l.rate) / 100 / 12;
  const start = l.start_on ? new Date(l.start_on + 'T00:00:00') : new Date();
  const total = n(l.term_months);
  // 남은 개월: 만기일이 있으면 오늘부터 만기까지, 없으면 전체 기간
  const today = new Date();
  let months = total;
  if (l.matures_on) {
    const m = new Date(l.matures_on + 'T00:00:00');
    months = Math.max(1, (m.getFullYear() - today.getFullYear()) * 12 + (m.getMonth() - today.getMonth()));
  }
  if (!P || !months) return [];
  months = Math.min(months, maxRows);
  const payDay = n(l.pay_day) || start.getDate();
  const rows = [];
  let bal = P;
  const fixed = r ? (P * r) / (1 - Math.pow(1 + r, -months)) : P / months;
  for (let i = 1; i <= months && bal > 0; i++) {
    const d = new Date(today.getFullYear(), today.getMonth() + i, 1);
    const dim = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(payDay, dim));
    const interest = Math.round(bal * r);
    let principal;
    if (l.repay_method === '원리금균등') principal = Math.round(fixed - interest);
    else if (l.repay_method === '원금균등') principal = Math.round(P / months);
    else if (l.repay_method === '만기일시상환') principal = i === months ? bal : 0;
    else principal = Math.max(0, n(l.monthly_payment) - interest);
    if (i === months || principal > bal) principal = l.repay_method === '직접 입력' ? Math.min(principal, bal) : bal;
    bal -= principal;
    rows.push({ no: i, date: ymd(d), principal, interest, payment: principal + interest, balance: bal });
    if (l.repay_method === '직접 입력' && principal === 0 && i > 1) break; // 원금이 줄지 않으면 예정표를 끝없이 만들지 않아요
  }
  return rows;
}

export const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const ym = (d) => ymd(d).slice(0, 7);
// 그달 마지막 날 ('2026-11' → '2026-11-30')
export const monthEnd = (ymStr) => { const [y, m] = ymStr.split('-').map(Number); return `${ymStr}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`; };
