// 화면 테스트 전용 가짜 Supabase (배포되는 앱에는 들어가지 않아요).
// `npm run dev:mock` 으로 켜면 로그인 없이 기존 데이터로 화면을 확인할 수 있어요.
import seed from '../../data/migration-from-claude.json';

const ME = '00000000-0000-0000-0000-00000000000a';
const WS = '00000000-0000-0000-0000-0000000000ws';
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()));
const now = () => new Date().toISOString();

const cats = seed.categories.map((c) => ({ id: uid(), workspace_id: WS, ...c }));
const db = {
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
const listeners = new Set();
const fire = () => listeners.forEach((f) => setTimeout(f, 50));

class Q {
  constructor(t) { this.t = t; this.f = []; this.o = []; this.op = 'select'; this.one = null; this.ret = false; }
  select() { if (this.op !== 'select') this.ret = true; return this; }
  eq(k, v) { this.f.push((r) => r[k] === v); return this; }
  order(k) { this.o.push(k); return this; }
  maybeSingle() { this.one = 'maybe'; return this; }
  single() { this.one = 'one'; return this; }
  insert(v) { this.op = 'insert'; this.v = v; return this; }
  upsert(v) { this.op = 'upsert'; this.v = v; return this; }
  update(v) { this.op = 'update'; this.v = v; return this; }
  delete() { this.op = 'delete'; return this; }
  then(res, rej) { return Promise.resolve().then(() => this.exec()).then(res, rej); }
  exec() {
    const T = db[this.t]; const m = (r) => this.f.every((f) => f(r));
    let rows;
    if (this.op === 'select') rows = T.filter(m);
    else if (this.op === 'insert') { const r = { id: uid(), created_at: now(), added_by: ME, ...this.v }; T.push(r); rows = [r]; fire(); }
    else if (this.op === 'upsert') { const k = 'workspace_id'; const e = T.find((r) => r[k] === this.v[k]); if (e) Object.assign(e, this.v); else T.push({ ...this.v }); rows = [this.v]; fire(); }
    else if (this.op === 'update') { rows = T.filter(m); rows.forEach((r) => Object.assign(r, this.v)); fire(); }
    else { rows = T.filter(m); db[this.t] = T.filter((r) => !m(r)); fire(); }
    rows = rows.map((r) => ({ ...r }));
    for (const k of this.o.slice().reverse()) rows.sort((a, b) => String(a[k] ?? '').localeCompare(String(b[k] ?? ''), undefined, { numeric: true }));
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
    if (name === 'create_invite') return { data: 'K7MQ2P', error: null };
    if (name === 'delete_category') {
      if (db.budget_items.some((i) => i.category_id === a.p_category)) return { error: { message: '이 분야에 항목이 남아 있어요' } };
      db.budget_categories = db.budget_categories.filter((c) => c.id !== a.p_category); fire(); return { data: null, error: null };
    }
    if (name === 'restore_budget') return { data: { categories: a.p_data.categories.length, items: a.p_data.items.length }, error: null };
    return { data: null, error: null };
  },
  storage: { from: () => ({ createSignedUrls: async () => ({ data: [] }), upload: async () => ({ error: null }), remove: async () => ({}) }) },
  channel: () => { const ch = { on: (_a, _b, f) => { listeners.add(f); return ch; }, subscribe: () => ch }; return ch; },
  removeChannel: () => {}
};
export { errorText } from '../../src/lib/supabase-errors.js';
