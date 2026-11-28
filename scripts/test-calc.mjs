// 예산 계산 테스트: npm run test:calc
import { summarize } from '../src/lib/calc.js';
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
console.log(bad ? `\n${bad}개 실패` : '\n계산 테스트 모두 통과');
process.exit(bad ? 1 : 0);
