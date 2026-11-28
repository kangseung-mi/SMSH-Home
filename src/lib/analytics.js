// 3차 계산: 자산 기록(스냅샷), 추이, 저축 목표
import { netWorth, assetValue, holdingValue, monthSummary, ownedBy, INVEST_TYPES, ymd } from './finance.js';

const n = (v) => Number(v) || 0;

/** 지금 자산 상태로 기록 한 건을 만들어요 */
export function buildSnapshot({ assets, holdings, liabilities }, memberIds, date = new Date()) {
  const all = netWorth(assets, holdings, liabilities);
  const by_type = {};
  for (const r of all.rows) by_type[r.asset.type] = (by_type[r.asset.type] || 0) + r.share;
  const by_owner = {};
  for (const key of [...memberIds, 'joint']) {
    const who = key === 'joint' ? 'joint' : 'me';
    const me = key === 'joint' ? null : key;
    const nw = netWorth(assets, holdings, liabilities, who, me);
    by_owner[key] = { assets: nw.totalAssets, debt: nw.totalDebt };
  }
  const by_holding = [];
  let investCost = 0, investValue = 0;
  for (const a of assets.filter((x) => !x.archived)) {
    const hs = holdings.filter((h) => h.asset_id === a.id);
    if (INVEST_TYPES.includes(a.type) && hs.length) {
      for (const h of hs) { const v = holdingValue(h); by_holding.push({ name: h.name, asset: a.name, value: v.value, cost: v.cost }); }
    }
    const v = assetValue(a, holdings);
    if (v.gain != null) { investCost += v.cost; investValue += v.value; }
  }
  return {
    snapshot_on: ymd(date), total_assets: all.totalAssets, total_debt: all.totalDebt, net_worth: all.totalAssets - all.totalDebt,
    invest_cost: investCost, invest_value: investValue, by_type, by_owner, by_holding
  };
}

/** 이번 달 자동 기록을 할 때인지: 이번 달 기록이 없고, 오늘이 기록일(말일 또는 정한 날) 이후 */
export function needsAutoSnapshot(snapshots, snapshotDay, today = new Date()) {
  const ym = ymd(today).slice(0, 7);
  if (snapshots.some((s) => s.snapshot_on.startsWith(ym))) return false;
  const last = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const day = snapshotDay || last;
  return today.getDate() >= day;
}
export function nextSnapshotDate(snapshots, snapshotDay, today = new Date()) {
  const has = snapshots.some((s) => s.snapshot_on.startsWith(ymd(today).slice(0, 7)));
  const base = has ? new Date(today.getFullYear(), today.getMonth() + 1, 1) : today;
  const last = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
  return ymd(new Date(base.getFullYear(), base.getMonth(), snapshotDay || last));
}

const PERIOD_MONTHS = { '1m': 1, '3m': 3, '6m': 6, '1y': 12, all: null };

/**
 * 기록으로 만든 추이. 기록이 없는 달은 만들지 않아요(빈 칸).
 * 짧은 기간(1·3개월)은 기록마다 한 점, 긴 기간은 달마다 마지막 기록 한 점.
 * who: 'all' | 'me' | 'partner' | 'joint',  type: null 이면 전체, 아니면 그 자산 유형만(자산만 표시)
 */
export function snapshotSeries(snapshots, { period = '1y', who = 'all', me = null, type = null, today = new Date() } = {}) {
  const months = PERIOD_MONTHS[period];
  const from = months ? ymd(new Date(today.getFullYear(), today.getMonth() - months, today.getDate())) : '0000-00-00';
  let list = snapshots.filter((s) => s.snapshot_on >= from).sort((a, b) => a.snapshot_on.localeCompare(b.snapshot_on));
  if (!months || months > 3) {
    const byMonth = new Map();
    for (const s of list) byMonth.set(s.snapshot_on.slice(0, 7), s); // 같은 달이면 마지막 기록
    list = [...byMonth.values()];
  }
  return list.map((s) => {
    let assets = n(s.total_assets), debt = n(s.total_debt);
    if (who !== 'all') {
      const keys = Object.keys(s.by_owner || {});
      const pick = who === 'joint' ? ['joint'] : who === 'me' ? [me] : keys.filter((k) => k !== 'joint' && k !== me);
      assets = pick.reduce((x, k) => x + n(s.by_owner?.[k]?.assets), 0);
      debt = pick.reduce((x, k) => x + n(s.by_owner?.[k]?.debt), 0);
    }
    if (type) { assets = n(s.by_type?.[type]); debt = null; }
    return { date: s.snapshot_on, label: label(s.snapshot_on, months && months <= 3), assets, debt, net: debt == null ? null : assets - debt };
  });
}
const label = (d, withDay) => { const [, m, dd] = d.split('-').map(Number); return withDay ? `${m}/${dd}` : `${m}월`; };

/** 전월 대비: 가장 최근 기록과, 그 전 달의 마지막 기록을 비교 */
export function monthOverMonth(snapshots) {
  const list = [...snapshots].sort((a, b) => a.snapshot_on.localeCompare(b.snapshot_on));
  const last = list[list.length - 1];
  if (!last) return null;
  const prev = [...list].reverse().find((s) => s.snapshot_on.slice(0, 7) < last.snapshot_on.slice(0, 7));
  if (!prev) return null;
  return { from: prev.snapshot_on, to: last.snapshot_on, diff: n(last.net_worth) - n(prev.net_worth), base: n(prev.net_worth) };
}

/** 월별 수입·지출. 첫 거래가 있는 달부터만 (그 전은 기록이 없으니 만들지 않아요) */
export function cashflowSeries(txs, { period = '1y', who = 'all', me = null, today = new Date() } = {}) {
  if (!txs.length) return [];
  const months = PERIOD_MONTHS[period] || 120;
  const first = txs.reduce((m, t) => (t.occurred_on < m ? t.occurred_on : m), '9999').slice(0, 7);
  const out = [];
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
    const ym = ymd(d).slice(0, 7);
    if (ym < first) continue;
    const s = monthSummary(txs, ym, who, me);
    out.push({ ym, label: `${d.getMonth() + 1}월`, income: s.income, expense: s.expense });
  }
  return out;
}

/** 소유자별 지금 자산 */
export function ownerBreakdown(fin, members, label) {
  const keys = [...members.map((m) => m.user_id), null];
  return keys.map((k) => ({
    key: k ?? 'joint', name: label(k),
    value: netWorth(fin.assets, fin.holdings, fin.liabilities, k == null ? 'joint' : 'me', k).totalAssets
  }));
}

/** 투자 종목·자산별 평가수익률 */
export function investReturns(fin) {
  const out = [];
  for (const a of fin.assets.filter((x) => !x.archived)) {
    const hs = fin.holdings.filter((h) => h.asset_id === a.id);
    if (INVEST_TYPES.includes(a.type) && hs.length) {
      for (const h of hs) { const v = holdingValue(h); if (v.cost) out.push({ name: h.name, sub: a.name, value: v.value, gain: v.gain, rate: v.rate }); }
    } else {
      const v = assetValue(a, fin.holdings);
      if (v.rate != null && v.cost) out.push({ name: a.name, sub: a.type, value: v.value, gain: v.gain, rate: v.rate });
    }
  }
  return out.sort((a, b) => b.rate - a.rate);
}

/**
 * 저축 목표 진행 상황
 * 현재 모은 금액 = 직접 적은 금액 + 연결한 자산(정한 금액, 없으면 그 자산 전액)
 * 목표는 자산을 '표시'만 하므로 총자산에 더하지 않아요.
 */
export function goalProgress(goal, allocations, assets, holdings, today = new Date()) {
  const allocs = allocations.filter((x) => x.goal_id === goal.id);
  const linked = allocs.map((x) => {
    const a = assets.find((y) => y.id === x.asset_id);
    const full = a ? assetValue(a, holdings).share : 0;
    return { ...x, asset: a, value: x.amount == null ? full : Math.min(n(x.amount), full) };
  });
  const current = n(goal.manual_amount) + linked.reduce((s, x) => s + x.value, 0);
  const target = n(goal.target_amount);
  const remaining = Math.max(0, target - current);
  const rate = target ? Math.min(1, current / target) : 0;
  let eta = null;
  if (remaining === 0) eta = 'done';
  else if (n(goal.monthly_target) > 0) {
    const months = Math.ceil(remaining / n(goal.monthly_target));
    eta = ymd(new Date(today.getFullYear(), today.getMonth() + months, 1)).slice(0, 7);
  }
  const onTrack = eta === 'done' ? true : eta && goal.target_date ? eta <= goal.target_date.slice(0, 7) : null;
  // 목표 날짜까지 매달 얼마가 필요할지
  let needMonthly = null;
  if (goal.target_date && remaining > 0) {
    const [ty, tm] = goal.target_date.split('-').map(Number);
    const left = (ty - today.getFullYear()) * 12 + (tm - (today.getMonth() + 1));
    needMonthly = left > 0 ? Math.ceil(remaining / left) : remaining;
  }
  return { current, target, remaining, rate, eta, onTrack, needMonthly, linked };
}

/** 자산 하나에 여러 목표가 연결돼 자산보다 많이 잡혀 있는지 */
export function overAllocated(allocations, assets, holdings) {
  const out = [];
  for (const a of assets) {
    const al = allocations.filter((x) => x.asset_id === a.id);
    if (al.length < 2 && !al.some((x) => x.amount != null)) continue;
    const full = assetValue(a, holdings).share;
    const used = al.reduce((s, x) => s + (x.amount == null ? full : n(x.amount)), 0);
    if (used > full) out.push({ asset: a, used, full });
  }
  return out;
}

export { ownedBy };
