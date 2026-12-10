// 예산 계산 테스트: npm run test:calc
import { summarize, projectScope } from '../src/lib/calc.js';
import { notifText, notifLink, whenText, shareText, checklistText } from '../src/lib/notifText.js';
import { autoEvents } from '../src/lib/autoEvents.js';
import { buildSnapshot, needsAutoSnapshot, snapshotSeries, monthOverMonth, cashflowSeries, goalProgress, overAllocated } from '../src/lib/analytics.js';
import { monthEnd, assetValue, netWorth, monthSummary, loanSchedule, holdingValue, isStale, expenseByCategory } from '../src/lib/finance.js';
import { readFileSync } from 'node:fs';
let bad = 0;
const eq = (name, a, b) => { const ok = a === b; if (!ok) bad++; console.log(ok ? '  ✓' : '  ✗', name, ok ? '' : `(${a} ≠ ${b})`); };

const cats = [{ id: 'f', discount_amount: 0 }, { id: 'a', discount_amount: 100, budget_amount: 1000 }];
const items = [
  { category_id: 'f', unit_price: 500, quantity: 2, status: 'considering' },
  { category_id: 'a', unit_price: 300, quantity: 1, status: 'purchased' },
  { category_id: 'a', unit_price: 100, quantity: 1, status: 'decided' }
];
const s = summarize(items, cats, 2000);
eq('정가 합계', s.gross, 1400);
eq('할인 합계', s.discount, 100);
eq('할인 적용 합계', s.net, 1300);
eq('남은 예산', s.remaining, 700);
eq('가전 구매 완료(할인 비율 반영)', s.byCat[1].purchased, 225);
eq('가전 소진율', s.byCat[1].rate, 0.3);
eq('분야 예산 없으면 소진율 없음', s.byCat[0].rate, null);
eq('할인이 금액보다 크면 금액까지만', summarize([{ category_id: 'a', unit_price: 50, quantity: 1 }], cats, 0).net, 0);
eq('예산 0이면 초과 아님', summarize(items, cats, 0).over, false);

// 실제 옮겨 올 데이터로 확인
const d = JSON.parse(readFileSync(new URL('../data/migration-from-claude.json', import.meta.url)));
const dc = d.categories.map((c) => ({ ...c, id: c.name }));
const di = d.items.map((i) => ({ ...i, category_id: i.category }));
const r = summarize(di, dc, d.budget.total);
eq('기존 데이터 정가 합계 16,815,372원', r.gross, 16815372);
eq('기존 데이터 최종 합계 15,965,372원', r.net, 15965372);
eq('기존 데이터 남은 예산 13,034,628원', r.remaining, 13034628);

console.log('\n[2차 계산]');
const ME = 'me', YOU = 'you';
const assets = [
  { id: 'bank', type: '입출금통장', current_value: 5000000, owner_id: ME },
  { id: 'isa', type: 'ISA', current_value: 100000, principal: 0, owner_id: YOU },
  { id: 'gold', type: '금', quantity: 10, unit: 'g', unit_price: 100000, principal: 900000, current_value: 0, owner_id: null },
  { id: 'home', type: '부동산', current_value: 500000000, share_pct: 50, owner_id: null },
  { id: 'old', type: '현금', current_value: 999, archived: true }
];
const holdings = [{ asset_id: 'isa', quantity: 10, avg_price: 10000, current_price: 12000, fx_rate: 1 },
                  { asset_id: 'isa', quantity: 2, avg_price: 100, current_price: 150, fx_rate: 1300 }];
eq('해외 종목은 환율 반영 (2주 × 150달러 × 1,300원)', holdingValue(holdings[1]).value, 390000);
eq('ISA = 예수금 + 종목 평가액', assetValue(assets[1], holdings).value, 100000 + 120000 + 390000);
eq('ISA 평가손익 = 평가액 − (예수금 + 매입 원금)', assetValue(assets[1], holdings).gain, 610000 - (100000 + 100000 + 260000));
eq('금 = 10g × 100,000원', assetValue(assets[2]).value, 1000000);
eq('금 평가손익 = 1,000,000 − 매입 900,000', assetValue(assets[2]).gain, 100000);
eq('지분 50% 부동산은 절반만 합산', assetValue(assets[3]).share, 250000000);
const liabs = [{ remaining_principal: 100000000, owner_id: null }, { remaining_principal: 5000000, owner_id: ME }];
const nw = netWorth(assets, holdings, liabs);
eq('총자산 (보관한 자산 제외, 공동 자산은 한 번만)', nw.totalAssets, 5000000 + 610000 + 1000000 + 250000000);
eq('총부채', nw.totalDebt, 105000000);
eq('순자산 = 총자산 − 총부채', nw.net, nw.totalAssets - 105000000);
eq('본인 필터', netWorth(assets, holdings, liabs, 'me', ME).totalAssets, 5000000);
eq('배우자 필터', netWorth(assets, holdings, liabs, 'partner', ME).totalAssets, 610000);
eq('공동 필터', netWorth(assets, holdings, liabs, 'joint', ME).totalAssets, 251000000);

const txs = [
  { type: 'income', amount: 3000000, occurred_on: '2026-11-25', actor_id: ME },
  { type: 'expense', amount: 500000, occurred_on: '2026-11-03', actor_id: YOU, category_id: 'food' },
  { type: 'refund', amount: 100000, occurred_on: '2026-11-04', category_id: 'food' },
  { type: 'interest', amount: 200000, occurred_on: '2026-11-10', category_id: 'loan' },
  { type: 'transfer', amount: 1000000, occurred_on: '2026-11-11' },
  { type: 'saving', amount: 500000, occurred_on: '2026-11-11' },
  { type: 'invest_buy', amount: 300000, occurred_on: '2026-11-12' },
  { type: 'invest_sell', amount: 800000, occurred_on: '2026-11-12' },
  { type: 'loan_draw', amount: 10000000, occurred_on: '2026-11-13' },
  { type: 'loan_principal', amount: 400000, occurred_on: '2026-11-13' },
  { type: 'valuation', amount: 700000, occurred_on: '2026-11-14' },
  { type: 'income', amount: 999, occurred_on: '2026-10-31' }
];
const m = monthSummary(txs, '2026-11');
eq('수입: 대출 실행·이체·매도·평가 조정은 빼요', m.income, 3000000);
eq('지출: 지출 + 이자 − 환불', m.expense, 500000 + 200000 - 100000);
eq('차이 = 수입 − 지출', m.diff, 3000000 - 600000);
eq('저축·투자 납입 = 저축 + 투자 매수', m.savingInvest, 800000);
eq('대출 원금 상환은 따로', m.loanPrincipal, 400000);
eq('배우자 거래만', monthSummary(txs, '2026-11', 'partner', ME).expense, 500000);
eq('카테고리별 지출에서 환불 차감', expenseByCategory(m.list, [{ id: 'food', name: '식비' }])[0].value, 400000);

const sched = loanSchedule({ remaining_principal: 12000000, rate: 6, repay_method: '원리금균등', matures_on: '2099-01-01', pay_day: 25 }, 12);
eq('원리금균등: 12회 예정', sched.length, 12);
eq('원리금균등: 매달 낼 돈이 같아요', Math.abs(sched[0].payment - sched[5].payment) <= 1, true);
const eqp = loanSchedule({ remaining_principal: 12000000, rate: 6, repay_method: '원금균등', matures_on: (() => { const d = new Date(); d.setMonth(d.getMonth() + 12); return d.toISOString().slice(0, 10); })() });
eq('원금균등: 매달 원금 1,000,000', eqp[0].principal, 1000000);
eq('원금균등: 마지막 잔액 0', eqp[eqp.length - 1].balance, 0);
const bullet = loanSchedule({ remaining_principal: 1000000, rate: 12, repay_method: '만기일시상환', matures_on: (() => { const d = new Date(); d.setMonth(d.getMonth() + 3); return d.toISOString().slice(0, 10); })() });
eq('만기일시상환: 마지막 달에만 원금', bullet.map((r) => r.principal).join(), '0,0,1000000');
eq('만기일시상환: 이자는 매달 10,000', bullet[0].interest, 10000);
eq('평가 기준일 31일 지나면 오래된 정보', isStale('2026-10-01', new Date('2026-11-28')), true);
eq('평가 기준일 10일 전은 괜찮음', isStale('2026-11-18', new Date('2026-11-28')), false);

eq('11월 마지막 날은 30일', monthEnd('2026-11'), '2026-11-30');
eq('2028년 2월 마지막 날은 29일', monthEnd('2028-02'), '2028-02-29');
console.log('\n[캘린더 자동 표시]');
const sync = { purchase: true, delivery: true, payment: false, saving: true, maturity: true, loan: true };
const ev = autoEvents({ sync,
  budgetItems: [{ id: 'i1', name: '냉장고', delivery_on: '2026-12-05', payment_due_on: '2026-12-01', purchase_on: '2027-01-01' }],
  assets: [{ id: 's1', name: '적금', payment_day: 31, matures_on: '2027-01-15' }, { id: 'x', name: '보관', payment_day: 1, archived: true }],
  liabilities: [{ id: 'l1', name: '전세대출', pay_day: 25, remaining_principal: 1000 }, { id: 'l2', name: '다 갚음', pay_day: 25, remaining_principal: 0 }]
}, '2026-11-01', '2027-02-28');
const keys = ev.map((e) => e.key);
eq('배송 예정일 표시', keys.includes('budget:i1:delivery'), true);
eq('꺼 둔 결제 예정일은 안 보여요', keys.includes('budget:i1:payment'), false);
eq('적금 납입일 31일 → 짧은 달은 말일 (11/30)', ev.some((e) => e.key === 'asset:s1:pay:2026-11-30'), true);
eq('적금 납입은 만기일까지만 (2월 없음)', ev.some((e) => e.key.startsWith('asset:s1:pay:2027-02')), false);
eq('적금 만기일 표시', keys.includes('asset:s1:maturity'), true);
eq('대출 상환일 매달 (4번)', ev.filter((e) => e.source === 'loan').length, 4);
eq('다 갚은 대출·보관한 자산은 안 보여요', ev.some((e) => ['l2', 'x'].includes(e.sourceId)), false);
eq('연결 ID가 겹치지 않아요', new Set(keys).size, keys.length);

console.log('\n[3차-1 분석·목표]');
const snap = buildSnapshot({ assets, holdings, liabilities: liabs }, [ME, YOU], new Date('2026-11-30T12:00:00'));
eq('기록: 순자산 = 총자산 − 총부채', snap.net_worth, snap.total_assets - snap.total_debt);
eq('기록: 본인 자산 (통장 5,000,000)', snap.by_owner[ME].assets, 5000000);
eq('기록: 공동 부채 100,000,000', snap.by_owner.joint.debt, 100000000);
eq('기록: 유형별 금 1,000,000', snap.by_type['금'], 1000000);
eq('기록: 종목 2개', snap.by_holding.length, 2);
eq('기록일: 11월 말일(30일) 전에는 자동 기록 안 함', needsAutoSnapshot([], null, new Date('2026-11-29T10:00:00')), false);
eq('기록일: 말일이면 자동 기록', needsAutoSnapshot([], null, new Date('2026-11-30T10:00:00')), true);
eq('기록일: 이번 달 기록이 있으면 안 함', needsAutoSnapshot([{ snapshot_on: '2026-11-05' }], null, new Date('2026-11-30T10:00:00')), false);
eq('기록일 25일: 25일부터 자동 기록', needsAutoSnapshot([], 25, new Date('2026-11-25T10:00:00')), true);
const snaps = [
  { snapshot_on: '2026-08-31', total_assets: 100, total_debt: 50, net_worth: 50, by_owner: { me: { assets: 60, debt: 0 }, you: { assets: 40, debt: 0 }, joint: { assets: 0, debt: 50 } }, by_type: { 금: 10 } },
  { snapshot_on: '2026-10-15', total_assets: 150, total_debt: 45, net_worth: 105, by_owner: {}, by_type: {} },
  { snapshot_on: '2026-10-31', total_assets: 160, total_debt: 40, net_worth: 120, by_owner: { me: { assets: 100, debt: 0 }, you: { assets: 60, debt: 0 }, joint: { assets: 0, debt: 40 } }, by_type: { 금: 12 } }
];
const s1y = snapshotSeries(snaps, { period: '1y', today: new Date('2026-11-28') });
eq('1년: 달마다 마지막 기록 하나 (8월·10월 → 2점, 9월은 빈 칸)', s1y.map((x) => x.label).join(), '8월,10월');
eq('10월은 31일 기록 사용 (순자산 120)', s1y[1].net, 120);
eq('3개월: 같은 달이어도 기록마다 한 점 (8/31, 10/15, 10/31)', snapshotSeries(snaps, { period: '3m', today: new Date('2026-11-28') }).length, 3);
eq('1개월: 최근 한 달 기록만 (10/31 하나)', snapshotSeries(snaps, { period: '1m', today: new Date('2026-11-28') }).length, 1);
eq('배우자 필터: 자산 60', snapshotSeries(snaps, { who: 'partner', me: 'me', today: new Date('2026-11-28') })[1].assets, 60);
eq('공동 필터: 부채 40', snapshotSeries(snaps, { who: 'joint', me: 'me', today: new Date('2026-11-28') })[1].debt, 40);
eq('자산 유형 필터: 금 12, 부채는 표시 안 함', JSON.stringify([snapshotSeries(snaps, { type: '금', today: new Date('2026-11-28') })[1].assets, snapshotSeries(snaps, { type: '금', today: new Date('2026-11-28') })[1].debt]), '[12,null]');
eq('전월 대비: 10월 말 120 − 8월 말 50 = +70', monthOverMonth(snaps).diff, 70);
eq('기록이 한 달뿐이면 전월 대비 없음', monthOverMonth([snaps[0]]), null);
const cf = cashflowSeries(txs, { period: '6m', today: new Date('2026-11-28') });
eq('월별 수입·지출: 첫 거래 달(10월)부터만', cf.map((x) => x.label).join(), '10월,11월');
eq('11월 지출 600,000 (환불 차감)', cf[1].expense, 600000);
const g = { id: 'g1', target_amount: 10000000, manual_amount: 1000000, monthly_target: 500000, target_date: '2027-12-31' };
const alloc = [{ goal_id: 'g1', asset_id: 'bank', amount: 2000000 }, { goal_id: 'g1', asset_id: 'gold', amount: null }];
const gp = goalProgress(g, alloc, assets, holdings, new Date('2026-11-28'));
eq('목표 현재 = 직접 1,000,000 + 통장 2,000,000 + 금 전액 1,000,000', gp.current, 4000000);
eq('목표 달성률 40%', gp.rate, 0.4);
eq('남은 금액 6,000,000', gp.remaining, 6000000);
eq('예상 달성: 매달 500,000 → 12개월 뒤 (2027-11)', gp.eta, '2027-11');
eq('목표일(2027-12) 안에 달성 가능', gp.onTrack, true);
eq('목표일까지 매달 필요한 금액 (13개월 → 461,539)', gp.needMonthly, 461539);
eq('목표 금액은 총자산에 더하지 않아요 (총자산 그대로)', netWorth(assets, holdings, liabs).totalAssets, nw.totalAssets);
eq('같은 자산을 자산보다 많이 잡으면 알려 줘요', overAllocated([{ goal_id: 'g1', asset_id: 'bank', amount: 4000000 }, { goal_id: 'g2', asset_id: 'bank', amount: 2000000 }], assets, holdings).length, 1);
eq('넘치지 않으면 경고 없음', overAllocated(alloc, assets, holdings).length, 0);

console.log('\n[4차] 프로젝트 · 알림 문구');
{
  const b = { categories: [{ id: 'c1', project_id: 'home' }, { id: 'c2', project_id: 'move' }], items: [{ id: 'i1', category_id: 'c1' }, { id: 'i2', category_id: 'c2' }, { id: 'i3', category_id: 'c2' }] };
  const sc = projectScope(b, 'move');
  eq('프로젝트 범위: 이사 분야 1개', sc.categories.length, 1);
  eq('프로젝트 범위: 이사 항목 2개 (분야를 따라가요)', sc.items.map((i) => i.id).join(), 'i2,i3');
  process.env.TZ = 'Asia/Seoul';
  const names = { A: '승미', B: '현수' };
  const nameOf = (id) => names[id] || '';
  // 종일 일정은 한국 시간 자정으로 저장돼요 (UTC 전날 15시)
  const allDay = { title: '냉장고 배송', starts_at: '2026-12-23T15:00:00Z', ends_at: '2026-12-23T15:00:00Z', all_day: true, attendee: 'together', attendee_id: null, location: '새집', checklist: [{ text: '공간 비우기', done: true }, { text: '콘센트', done: false }] };
  eq('종일 일정 날짜는 받는 사람 시간대로', whenText(allDay), '12월 24일 (목)');
  eq('시간 일정', whenText({ starts_at: '2026-12-20T05:00:00Z', ends_at: '2026-12-20T06:30:00Z', all_day: false }), '12월 20일 (일) 14:00–15:30');
  eq('여러 날 일정', whenText({ ...allDay, ends_at: '2026-12-25T15:00:00Z' }), '12월 24일 (목) – 12월 26일 (토)');
  eq('체크리스트 진행률', checklistText(allDay.checklist), '체크리스트 1/2');
  const t1 = notifText({ kind: 'event_created', actor_id: 'B', payload: { ...allDay, attendee: 'owner', attendee_id: 'B', checklist: [] } }, nameOf);
  eq('추가 알림 제목', t1.title, '현수님이 일정을 추가했어요');
  eq('추가 알림 내용: 개인 일정 표시', t1.body, '냉장고 배송 · 12월 24일 (목) · 새집 · 현수 개인 일정');
  const t2 = notifText({ kind: 'event_shared', actor_id: 'A', message: '오후에 온대', payload: allDay }, nameOf);
  eq('공유 알림 제목', t2.title, '승미님이 일정을 공유했어요');
  eq('공유 알림 내용: 한마디 + 체크리스트', t2.body, '“오후에 온대” 냉장고 배송 · 12월 24일 (목) · 새집 · 함께 · 체크리스트 1/2');
  eq('모르는 사람은 "배우자"로', notifText({ kind: 'event_created', actor_id: 'X', payload: allDay }, nameOf).title, '배우자님이 일정을 추가했어요');
  eq('알림을 누르면 그 날짜·일정으로', notifLink({ event_id: 'e1', payload: allDay }), '/calendar?date=2026-12-24&event=e1');
  eq('일정이 지워졌으면 날짜만', notifLink({ event_id: null, payload: allDay }), '/calendar?date=2026-12-24');
  eq('다른 앱으로 보낼 글', shareText(allDay, nameOf, allDay.checklist, ''), '📅 냉장고 배송\n12월 24일 (목)\n📍 새집\n☑ 공간 비우기\n☐ 콘센트');
}
console.log(bad ? `\n${bad}개 실패` : '\n계산 테스트 모두 통과');
process.exit(bad ? 1 : 0);
