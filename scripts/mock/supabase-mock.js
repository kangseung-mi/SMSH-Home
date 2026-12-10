// 화면 테스트 전용 가짜 Supabase (배포되는 앱에는 들어가지 않아요).
// `npm run dev:mock` 으로 켜면 로그인 없이 기존 데이터로 화면을 확인할 수 있어요.
import seed from '../../data/migration-from-claude.json';

const ME = '00000000-0000-0000-0000-00000000000a';
const WS = '00000000-0000-0000-0000-0000000000ws';
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()));
const now = () => new Date().toISOString();

const P1 = uid();
const cats = seed.categories.map((c) => ({ id: uid(), workspace_id: WS, project_id: P1, ...c }));
const db = {
  // 4차: 예산 프로젝트 (기존 데이터는 '신혼집' 하나)
  budget_projects: [{ id: P1, workspace_id: WS, name: '신혼집', kind: 'home', total_budget: seed.budget.total, target_date: null, archived: false, sort_order: 1, created_at: now() }],
  workspaces: [{ id: WS, name: '우리집', created_by: ME }],
  workspace_members: [{ workspace_id: WS, user_id: ME, role: 'owner', display_name: '승미', joined_at: now() }],
  budget_settings: [{ workspace_id: WS, total_budget: seed.budget.total }],
  budget_categories: cats,
  budget_items: seed.items.map((i) => ({
    id: uid(), workspace_id: WS, category_id: cats.find((c) => c.name === i.category).id, room: i.room, name: i.name,
    unit_price: i.unit_price, quantity: i.quantity, status: i.status, memo: i.memo, link: i.link, thumb_path: null,
    added_by: ME, created_at: i.created_at, updated_at: i.created_at
  }))
};
db.workspaces[0].calendar_sync = { purchase: true, delivery: true, payment: true, saving: true, maturity: true, loan: true };
db.budget_items.find((i) => i.name.includes('화장대')).delivery_on = isoDay(5);

// ---- 2차 예시 데이터 (날짜는 오늘 기준) ----
function isoDay(off = 0) { const d = new Date(); d.setDate(d.getDate() + off); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
const ym0 = isoDay(0).slice(0, 7);
const tc = (kind, names) => names.map((n, i) => ({ id: uid(), workspace_id: WS, kind, name: n, sort_order: i }));
db.transaction_categories = [...tc('income', ['월급', '상여금', '부수입', '이자 수익', '배당금', '기타 수입']),
  ...tc('expense', ['식비', '생활비', '주거비', '관리비', '교통비', '통신비', '보험료', '의료비', '경조사', '여행', '개인 용돈', '대출 이자', '신혼집 구매', '기타'])];
const ecNames = ['이사', '인테리어', '가전·가구 배송', '설치 및 시공', '가족 행사', '기념일', '여행', '데이트', '개인 일정', '월급날', '적금 납입', '예적금 만기', '대출 상환', '카드 결제', '기타'];
const ecColors = ['#35C5F0', '#8B7CF6', '#F59E0B', '#EA8A3B', '#EC4899', '#F43F5E', '#10B981', '#F472B6', '#64748B', '#22C55E', '#0EA5E9', '#06B6D4', '#EF4444', '#A855F7', '#94A3B8'];
db.event_categories = ecNames.map((n, i) => ({ id: uid(), workspace_id: WS, name: n, color: ecColors[i], sort_order: i }));
const A = (o) => ({ id: uid(), workspace_id: WS, institution: '', owner_id: null, share_pct: 100, initial_amount: 0, principal: 0, current_value: 0, valued_on: isoDay(0), archived: false, memo: '', created_at: now(), ...o });
db.liabilities = [{ id: uid(), workspace_id: WS, name: '버팀목 전세대출', type: '전세자금대출', lender: '우리은행', owner_id: null, original_amount: 150000000, remaining_principal: 148500000, rate: 2.5, rate_type: '고정', repay_method: '원리금균등', term_months: 120, start_on: '2026-09-01', matures_on: '2036-09-01', pay_day: 25, monthly_payment: null, memo: '', archived: false, created_at: now() }];
db.assets = [
  A({ name: '생활비 통장', type: '입출금통장', institution: '국민은행', owner_id: ME, current_value: 4200000 }),
  A({ name: '청년도약계좌', type: '적금', institution: '신한은행', current_value: 3600000, monthly_payment: 700000, payment_day: 10, matures_on: '2028-06-10' }),
  A({ name: 'ISA 계좌', type: 'ISA', institution: '미래에셋', owner_id: ME, current_value: 150000, principal: 0, valued_on: '2026-09-01' }),
  A({ name: '금 10돈', type: '금', quantity: 10, unit: '돈', unit_price: 520000, principal: 4300000 }),
  A({ name: '전세 보증금', type: '임차보증금', current_value: 300000000, matures_on: '2028-09-30', liability_id: null })
];
db.asset_holdings = [{ id: uid(), workspace_id: WS, asset_id: db.assets[2].id, name: 'KODEX 200', code: '069500', quantity: 50, avg_price: 34000, current_price: 37150, currency: 'KRW', fx_rate: 1, valued_on: '2026-09-01' },
  { id: uid(), workspace_id: WS, asset_id: db.assets[2].id, name: 'Apple', code: 'AAPL', quantity: 5, avg_price: 190, current_price: 228, currency: 'USD', fx_rate: 1390, valued_on: isoDay(-2) }];
db.loan_repayments = [];
const cid = (k, n) => db.transaction_categories.find((c) => c.kind === k && c.name === n).id;
const T = (o) => ({ id: uid(), workspace_id: WS, actor_id: null, category_id: null, from_asset_id: null, to_asset_id: null, liability_id: null, budget_item_id: null, refund_of: null, repayment_id: null, payment_method: '', memo: '', source: 'manual', created_at: now(), ...o });
db.transactions = [
  T({ type: 'income', title: '월급', amount: 3800000, occurred_on: `${ym0}-01`, category_id: cid('income', '월급'), actor_id: ME, to_asset_id: db.assets[0].id }),
  T({ type: 'expense', title: '마트 장보기', amount: 86400, occurred_on: isoDay(0), category_id: cid('expense', '식비'), actor_id: ME, from_asset_id: db.assets[0].id, payment_method: '체크카드' }),
  T({ type: 'expense', title: '관리비', amount: 182000, occurred_on: `${ym0}-02`, category_id: cid('expense', '관리비'), from_asset_id: db.assets[0].id }),
  T({ type: 'saving', title: '청년도약계좌 납입', amount: 700000, occurred_on: `${ym0}-02`, from_asset_id: db.assets[0].id, to_asset_id: db.assets[1].id }),
  T({ type: 'transfer', title: '생활비 옮기기', amount: 500000, occurred_on: `${ym0}-02`, from_asset_id: db.assets[0].id, to_asset_id: db.assets[2].id }),
  T({ type: 'refund', title: '반품 환불', amount: 32000, occurred_on: `${ym0}-02`, category_id: cid('expense', '생활비'), to_asset_id: db.assets[0].id })
];
db.calendar_events = [
  { id: uid(), workspace_id: WS, title: '입주 청소', starts_at: new Date(isoDay(2) + 'T00:00:00').toISOString(), ends_at: new Date(isoDay(2) + 'T00:00:00').toISOString(), all_day: true, category_id: db.event_categories[0].id, color: null, location: '새집', attendee: 'together', attendee_id: null, done: false, memo: '', link_kind: null, link_id: null },
  { id: uid(), workspace_id: WS, title: '결혼 1주년', starts_at: new Date(isoDay(9) + 'T18:30:00').toISOString(), ends_at: new Date(isoDay(9) + 'T21:00:00').toISOString(), all_day: false, category_id: db.event_categories[5].id, color: null, location: '', attendee: 'together', attendee_id: null, done: false, memo: '', link_kind: null, link_id: null }
];
// ---- 3차 예시: 지난 몇 달 자산 기록, 목표 ----
db.workspaces[0].snapshot_day = null;
const mAgo = (k, day = 28) => { const d = new Date(); d.setMonth(d.getMonth() - k, day); return isoDay(Math.round((d - new Date()) / 864e5)); };
db.asset_snapshots = [[5, 280e6, 150e6], [4, 290e6, 149.8e6], [2, 300e6, 149.2e6], [1, 312e6, 148.9e6]].map(([k, a, d]) => ({
  id: uid(), workspace_id: WS, snapshot_on: mAgo(k), total_assets: a, total_debt: d, net_worth: a - d, invest_cost: 0, invest_value: 0,
  by_type: { 임차보증금: 300e6 }, by_owner: { [ME]: { assets: a * 0.1, debt: 0 }, joint: { assets: a * 0.9, debt: d } }, by_holding: [], source: 'auto', created_at: now()
}));
db.savings_goals = [{ id: uid(), workspace_id: WS, name: '비상금', target_amount: 10000000, manual_amount: 500000, target_date: '2027-12-31', monthly_target: 700000, owner_id: null, memo: '', archived: false, sort_order: 1 }];
db.goal_allocations = [{ id: uid(), workspace_id: WS, goal_id: db.savings_goals[0].id, asset_id: db.assets[1].id, amount: null }];
db.budget_adjustments = [{ id: uid(), workspace_id: WS, project_id: P1, old_total: 26000000, new_total: 29000000, changed_by: ME, changed_at: '2026-11-26T08:38:10Z' }];
// ---- 4차 예시: 체크리스트, 배우자에게서 온 알림 ----
const PARTNER = '00000000-0000-0000-0000-00000000000b';
db.event_checklist_items = [
  { id: uid(), workspace_id: WS, event_id: db.calendar_events[0].id, text: '청소 업체 예약', done: true, sort_order: 1, created_at: now() },
  { id: uid(), workspace_id: WS, event_id: db.calendar_events[0].id, text: '열쇠 받기', done: false, sort_order: 2, created_at: now() }
];
const payloadOf = (e) => ({ title: e.title, starts_at: e.starts_at, ends_at: e.ends_at, all_day: e.all_day, location: e.location, memo: e.memo, attendee: e.attendee, attendee_id: e.attendee_id,
  category: db.event_categories.find((c) => c.id === e.category_id)?.name, color: e.color || db.event_categories.find((c) => c.id === e.category_id)?.color,
  checklist: db.event_checklist_items.filter((k) => k.event_id === e.id).map((k) => ({ text: k.text, done: k.done })) });
db.notifications = [
  { id: uid(), workspace_id: WS, recipient_id: ME, actor_id: PARTNER, kind: 'event_shared', event_id: db.calendar_events[0].id, payload: payloadOf(db.calendar_events[0]), message: '열쇠는 내가 받을게', read_at: null, created_at: new Date(Date.now() - 5 * 60e3).toISOString() },
  { id: uid(), workspace_id: WS, recipient_id: ME, actor_id: PARTNER, kind: 'event_created', event_id: db.calendar_events[1].id, payload: payloadOf(db.calendar_events[1]), message: '', read_at: new Date().toISOString(), created_at: new Date(Date.now() - 26 * 3600e3).toISOString() }
];
const listeners = new Set();
const fire = () => listeners.forEach((f) => setTimeout(f, 50));

// 실제 DB처럼 없는 날짜(예: 11월 31일)는 거절해요
const bad = (v) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v); if (!m) return false; const d = new Date(+m[1], +m[2] - 1, +m[3]); return d.getDate() !== +m[3] ? v : false; };
class Q {
  constructor(t) { this.t = t; this.f = []; this.o = []; this.op = 'select'; this.one = null; this.ret = false; }
  select(cols) { if (this.op !== 'select') this.ret = true; else this.cols = cols; return this; }
  eq(k, v) { this.f.push((r) => r[k] === v); return this; }
  in(k, vs) { this.f.push((r) => vs.includes(r[k])); return this; }
  gte(k, v) { this.badDate ||= bad(v); this.f.push((r) => String(r[k]) >= v); return this; }
  lte(k, v) { this.badDate ||= bad(v); this.f.push((r) => String(r[k]) <= v); return this; }
  lt(k, v) { this.f.push((r) => String(r[k]) < v); return this; }
  limit(n) { this.lim = n; return this; }
  is(k, v) { this.f.push((r) => (r[k] ?? null) === v); return this; }
  gt(k, v) { this.f.push((r) => String(r[k]) > v); return this; }
  range(a, b) { this.rng = [a, b]; return this; }
  order(k, o) { this.o.push([k, o?.ascending !== false]); return this; }
  maybeSingle() { this.one = 'maybe'; return this; }
  single() { this.one = 'one'; return this; }
  insert(v) { this.op = 'insert'; this.v = v; return this; }
  upsert(v, o) { this.op = 'upsert'; this.v = v; this.oc = o?.onConflict ? o.onConflict.split(',') : ['workspace_id']; this.ign = o?.ignoreDuplicates; return this; }
  update(v) { this.op = 'update'; this.v = v; return this; }
  delete() { this.op = 'delete'; return this; }
  then(res, rej) { return Promise.resolve().then(() => this.exec()).then(res, rej); }
  exec() {
    if (this.badDate) return { data: null, error: { message: `date/time field value out of range: "${this.badDate}"` } };
    // 2차 SQL 실행 전 상태 흉내: 주소에 ?nophase2 를 붙이면 2차 표가 없는 것처럼 굴어요
    if (typeof location !== 'undefined' && location.search.includes('nophase2') && ['assets','asset_holdings','liabilities','loan_repayments','transaction_categories','event_categories','transactions','calendar_events'].includes(this.t)) {
      return { data: null, error: { code: 'PGRST205', message: "Could not find the table 'public." + this.t + "'" } };
    }
    const T = db[this.t] || (db[this.t] = []); const m = (r) => this.f.every((f) => f(r));
    let rows;
    if (this.op === 'select') rows = T.filter(m);
    else if (this.op === 'insert' && this.t === 'budget_categories' && T.some((r) => r.project_id === this.v.project_id && r.name === this.v.name)) {
      return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint "budget_categories_project_name_uq"' } };
    }
    else if (this.op === 'insert') { const r = { id: uid(), created_at: now(), added_by: ME, ...this.v }; T.push(r); rows = [r]; fire(); }
    else if (this.op === 'upsert') { const e = T.find((r) => this.oc.every((k) => r[k] === this.v[k])); if (e) { if (!this.ign) Object.assign(e, this.v); } else T.push({ id: uid(), created_at: now(), ...this.v }); rows = [this.v]; fire(); }
    else if (this.op === 'update') { rows = T.filter(m); rows.forEach((r) => Object.assign(r, this.v)); fire(); }
    else if (this.op === 'delete' && this.t === 'assets' && db.transactions.some((t) => this.f.length && T.filter(m).some((a) => a.id === t.from_asset_id || a.id === t.to_asset_id))) {
      return { data: null, error: { message: 'violates foreign key constraint' } };
    }
    else { rows = T.filter(m); db[this.t] = T.filter((r) => !m(r)); fire(); }
    rows = rows.map((r) => ({ ...r }));
    // 일정 + 체크리스트 함께 불러오기 흉내 (select('*, checklist:event_checklist_items(*)'))
    if (this.t === 'calendar_events' && this.cols?.includes('checklist:')) rows = rows.map((r) => ({ ...r, checklist: db.event_checklist_items.filter((k) => k.event_id === r.id).map((k) => ({ ...k })) }));
    for (const [k, asc] of this.o.slice().reverse()) rows.sort((a, b) => (asc ? 1 : -1) * String(a[k] ?? '').localeCompare(String(b[k] ?? ''), undefined, { numeric: true }));
    if (this.rng) rows = rows.slice(this.rng[0], this.rng[1] + 1);
    if (this.lim) rows = rows.slice(0, this.lim);
    if (this.one) return { data: rows[0] ?? null, error: this.one === 'one' && !rows[0] ? { message: 'not found' } : null };
    return { data: rows, error: null };
  }
}

let session = { user: { id: ME, email: 'seungmi@example.com' } };
const authCbs = new Set();
export const isConfigured = true;
export const supabase = {
  auth: {
    getSession: async () => ({ data: { session } }),
    onAuthStateChange: (cb) => { authCbs.add(cb); return { data: { subscription: { unsubscribe: () => authCbs.delete(cb) } } }; },
    signInWithPassword: async ({ email }) => { session = { user: { id: ME, email } }; authCbs.forEach((c) => c('SIGNED_IN', session)); return { error: null }; },
    signUp: async () => ({ data: { session: null }, error: null }),
    resetPasswordForEmail: async () => ({ error: null }),
    updateUser: async () => ({ error: null }),
    signOut: async () => { session = null; authCbs.forEach((c) => c('SIGNED_OUT', null)); return { error: null }; }
  },
  from: (t) => new Q(t),
  rpc: async (name, a) => {
    if (name === 'create_invite') { db.workspace_invites = [{ code: 'K7MQ2P', workspace_id: WS, created_at: now(), expires_at: new Date(Date.now() + 7 * 864e5).toISOString(), used_at: null }]; return { data: 'K7MQ2P', error: null }; }
    if (name === 'delete_category') {
      if (db.budget_items.some((i) => i.category_id === a.p_category)) return { error: { message: '이 분야에 항목이 남아 있어요' } };
      db.budget_categories = db.budget_categories.filter((c) => c.id !== a.p_category); fire(); return { data: null, error: null };
    }
    if (name === 'save_transaction') {
      const p = a.p; const bal = (id, d) => { const x = db.assets.find((y) => y.id === id); if (x) x.current_value = Number(x.current_value) + d; };
      const unpost = (t) => { if (['expense', 'interest', 'transfer', 'saving', 'invest_buy', 'invest_sell'].includes(t.type)) bal(t.from_asset_id, Number(t.amount)); if (['income', 'refund', 'transfer', 'saving', 'invest_buy', 'invest_sell', 'valuation'].includes(t.type)) bal(t.to_asset_id, -Number(t.amount)); };
      const post = (t) => { if (['expense', 'interest', 'transfer', 'saving', 'invest_buy', 'invest_sell'].includes(t.type)) bal(t.from_asset_id, -Number(t.amount)); if (['income', 'refund', 'transfer', 'saving', 'invest_buy', 'invest_sell', 'valuation'].includes(t.type)) bal(t.to_asset_id, Number(t.amount)); };
      if (['transfer', 'saving', 'invest_buy', 'invest_sell'].includes(p.type) && (!p.from_asset_id || !p.to_asset_id)) return { error: { message: '출금 계좌와 입금 계좌를 모두 골라 주세요' } };
      let t;
      if (p.id) { t = db.transactions.find((x) => x.id === p.id); unpost(t); Object.assign(t, p); }
      else { t = { id: uid(), workspace_id: WS, created_at: now(), repayment_id: null, ...p }; db.transactions.push(t); }
      post(t);
      if (p.budget_item_id) db.budget_items.find((i) => i.id === p.budget_item_id).status = 'purchased';
      fire(); return { data: t.id, error: null };
    }
    if (name === 'delete_transaction') {
      const t = db.transactions.find((x) => x.id === a.p_id);
      if (['expense', 'interest', 'transfer', 'saving', 'invest_buy', 'invest_sell'].includes(t.type)) { const x = db.assets.find((y) => y.id === t.from_asset_id); if (x) x.current_value += Number(t.amount); }
      if (['income', 'refund', 'transfer', 'saving', 'invest_buy', 'invest_sell', 'valuation'].includes(t.type)) { const x = db.assets.find((y) => y.id === t.to_asset_id); if (x) x.current_value -= Number(t.amount); }
      db.transactions = db.transactions.filter((x) => x.id !== a.p_id); fire(); return { data: null, error: null };
    }
    if (name === 'record_loan_payment') {
      const l = db.liabilities.find((x) => x.id === a.p_liability);
      if (a.p_principal > l.remaining_principal) return { error: { message: '남은 원금보다 많이 갚을 수 없어요' } };
      const r = { id: uid(), workspace_id: WS, liability_id: l.id, paid_on: a.p_paid_on, principal: a.p_principal, interest: a.p_interest, memo: a.p_memo, created_by: ME, created_at: now() };
      db.loan_repayments.unshift(r); l.remaining_principal -= a.p_principal;
      if (a.p_principal) db.transactions.push(T({ type: 'loan_principal', title: `${l.name} 원금 상환`, amount: a.p_principal, occurred_on: a.p_paid_on, liability_id: l.id, repayment_id: r.id, from_asset_id: a.p_from_asset }));
      if (a.p_interest) db.transactions.push(T({ type: 'interest', title: `${l.name} 이자`, amount: a.p_interest, occurred_on: a.p_paid_on, liability_id: l.id, repayment_id: r.id, category_id: cid('expense', '대출 이자'), from_asset_id: a.p_from_asset }));
      fire(); return { data: r.id, error: null };
    }
    if (name === 'delete_loan_payment') {
      const r = db.loan_repayments.find((x) => x.id === a.p_id); const l = db.liabilities.find((x) => x.id === r.liability_id);
      l.remaining_principal += Number(r.principal); db.loan_repayments = db.loan_repayments.filter((x) => x !== r);
      db.transactions = db.transactions.filter((t) => t.repayment_id !== r.id); fire(); return { data: null, error: null };
    }
    if (name === 'create_project') {
      if (db.budget_projects.some((p) => p.name === a.p_name.trim())) return { data: null, error: { message: '같은 이름의 프로젝트가 있어요' } };
      const id = uid();
      db.budget_projects.push({ id, workspace_id: WS, name: a.p_name.trim(), kind: a.p_kind, total_budget: a.p_total || 0, target_date: a.p_target_date, archived: false, sort_order: db.budget_projects.length + 1, created_at: now() });
      const names = { home: ['가구', '가전', '생활용품', '시공'], move: ['이사 업체', '입주 청소', '가구·가전', '수리·시공', '기타'], wedding: ['예식장', '스드메', '예물·예단', '신혼여행', '기타'] }[a.p_kind] || ['기타'];
      names.forEach((n, i) => db.budget_categories.push({ id: uid(), workspace_id: WS, project_id: id, name: n, sort_order: i + 1, budget_amount: null, discount_amount: 0, discount_label: '', created_at: now() }));
      fire(); return { data: id, error: null };
    }
    if (name === 'delete_project') {
      const catIds = db.budget_categories.filter((c) => c.project_id === a.p_project).map((c) => c.id);
      if (db.budget_items.some((i) => catIds.includes(i.category_id))) return { error: { message: '이 프로젝트에 항목이 남아 있어요' } };
      db.budget_categories = db.budget_categories.filter((c) => c.project_id !== a.p_project);
      db.budget_projects = db.budget_projects.filter((p) => p.id !== a.p_project); fire(); return { data: null, error: null };
    }
    if (name === 'share_event') return { data: null, error: { message: '아직 함께 쓰는 사람이 없어요. 설정에서 배우자를 초대해 주세요' } };
    if (name === 'restore_project') return { data: { categories: a.p_data.categories.length, items: a.p_data.items.length }, error: null };
    if (name === 'restore_budget') return { data: { categories: a.p_data.categories.length, items: a.p_data.items.length }, error: null };
    return { data: null, error: null };
  },
  storage: { from: () => ({ createSignedUrls: async () => ({ data: [] }), upload: async () => ({ error: null }), remove: async () => ({}) }) },
  channel: () => { const ch = { on: (_a, _b, f) => { listeners.add(f); return ch; }, subscribe: () => ch }; return ch; },
  removeChannel: () => {}
};
export { errorText } from '../../src/lib/supabase-errors.js';
