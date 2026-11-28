// 예산 계산 테스트: npm run test:calc
import { summarize } from '../src/lib/calc.js';
import { autoEvents } from '../src/lib/autoEvents.js';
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
console.log(bad ? `\n${bad}개 실패` : '\n계산 테스트 모두 통과');
process.exit(bad ? 1 : 0);
