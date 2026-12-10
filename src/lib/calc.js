// 예산 계산은 모두 여기서 해요. 화면과 분리해 두면 테스트하기 쉬워요.
export const amount = (i) => (Number(i.unit_price) || 0) * (Number(i.quantity) || 1);
export const sum = (list) => list.reduce((s, i) => s + amount(i), 0);

/**
 * @param items       예산 항목 목록
 * @param categories  분야 목록 (discount_amount, budget_amount 포함)
 * @param totalBudget 총 예산
 */
export function summarize(items, categories, totalBudget) {
  const byCat = categories.map((c) => {
    const list = items.filter((i) => i.category_id === c.id);
    const gross = sum(list);
    const discount = Math.min(Number(c.discount_amount) || 0, gross); // 할인은 그 분야 금액보다 클 수 없어요
    const net = gross - discount;
    const purchasedGross = sum(list.filter((i) => i.status === 'purchased'));
    // 구매 완료 금액에도 할인을 같은 비율로 나눠 반영해요
    const purchased = gross ? Math.round(purchasedGross - discount * (purchasedGross / gross)) : 0;
    const budget = c.budget_amount == null ? null : Number(c.budget_amount);
    return {
      category: c, count: list.length, gross, discount, net, purchased, budget,
      rate: budget ? net / budget : null,             // 예상 기준 소진율
      purchasedRate: budget ? purchased / budget : null // 구매 완료 기준 소진율
    };
  });
  const gross = byCat.reduce((s, c) => s + c.gross, 0);
  const discount = byCat.reduce((s, c) => s + c.discount, 0);
  const net = gross - discount;
  const purchased = byCat.reduce((s, c) => s + c.purchased, 0);
  const budget = Number(totalBudget) || 0;
  return {
    byCat, gross, discount, net, purchased, budget,
    remaining: budget - net,
    over: net > budget && budget > 0,
    rate: budget ? net / budget : null,
    purchasedRate: budget ? purchased / budget : null
  };
}

// 4차: 프로젝트 하나에 속한 분야·항목만 골라요 (항목은 분야를 따라 프로젝트에 속해요)
export function projectScope(budget, projectId) {
  const categories = budget.categories.filter((c) => c.project_id === projectId);
  const ids = new Set(categories.map((c) => c.id));
  return { categories, items: budget.items.filter((i) => ids.has(i.category_id)) };
}
