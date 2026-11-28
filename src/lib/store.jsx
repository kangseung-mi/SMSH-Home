// 앱 전체가 함께 쓰는 데이터(로그인, 우리집 공간, 예산)를 관리해요.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { supabase, errorText } from './supabase.js';
import { buildSnapshot, needsAutoSnapshot } from './analytics.js';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

function useLocalFlag(key, initial) {
  const [v, setV] = useState(() => {
    try { const s = localStorage.getItem(key); return s == null ? initial : s === '1'; } catch { return initial; }
  });
  const set = (nv) => { setV(nv); try { localStorage.setItem(key, nv ? '1' : '0'); } catch { /* 저장 못 해도 괜찮아요 */ } };
  return [v, set];
}

export function AppProvider({ children }) {
  const [session, setSession] = useState(undefined); // undefined = 확인 중
  const [recovery, setRecovery] = useState(false);   // 비밀번호 재설정 링크로 들어온 경우
  const [membership, setMembership] = useState(undefined);
  const [members, setMembers] = useState([]);
  const [workspace, setWorkspace] = useState(null);
  const [budget, setBudget] = useState({ loaded: false, total: 0, categories: [], items: [] });
  const [thumbs, setThumbs] = useState({});
  // 2차: 자산·부채·카테고리 (양이 적어서 한 번에), 거래·일정은 화면에서 기간별로 불러와요
  const [fin, setFin] = useState({ loaded: false, assets: [], holdings: [], liabilities: [], repayments: [], txCats: [], eventCats: [], snapshots: [], goals: [], allocations: [] });
  const [txVersion, setTxVersion] = useState(0);   // 거래·일정이 바뀌면 1씩 늘어요 → 화면이 다시 불러와요
  const [toast, setToast] = useState(null);
  const [hidden, setHidden] = useLocalFlag('woorijip.hideAmounts', false);
  const toastTimer = useRef();

  const notify = useCallback((text, kind = 'ok') => {
    setToast({ text, kind });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3200);
  }, []);
  const fail = useCallback((e) => { notify(errorText(e), 'err'); }, [notify]);

  // 로그인 상태
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const userId = session?.user?.id;

  // 내가 속한 우리집 공간
  const loadMembership = useCallback(async () => {
    if (!userId) { setMembership(null); return; }
    const { data, error } = await supabase.from('workspace_members').select('*').eq('user_id', userId).maybeSingle();
    if (error) { fail(error); setMembership(null); return; }
    setMembership(data);
  }, [userId, fail]);
  useEffect(() => { setMembership(undefined); loadMembership(); }, [loadMembership]);

  const wsId = membership?.workspace_id;

  const loadWorkspace = useCallback(async () => {
    if (!wsId) return;
    const [w, m] = await Promise.all([
      supabase.from('workspaces').select('*').eq('id', wsId).single(),
      supabase.from('workspace_members').select('*').eq('workspace_id', wsId).order('joined_at')
    ]);
    if (w.error || m.error) return fail(w.error || m.error);
    setWorkspace(w.data); setMembers(m.data);
  }, [wsId, fail]);

  const loadBudget = useCallback(async () => {
    if (!wsId) return;
    const [s, c, i] = await Promise.all([
      supabase.from('budget_settings').select('*').eq('workspace_id', wsId).maybeSingle(),
      supabase.from('budget_categories').select('*').eq('workspace_id', wsId).order('sort_order').order('created_at'),
      supabase.from('budget_items').select('*').eq('workspace_id', wsId).order('created_at')
    ]);
    if (s.error || c.error || i.error) return fail(s.error || c.error || i.error);
    setBudget({ loaded: true, total: Number(s.data?.total_budget) || 0, categories: c.data, items: i.data });
  }, [wsId, fail]);

  const loadFin = useCallback(async () => {
    if (!wsId) return;
    const r = await Promise.all([
      supabase.from('assets').select('*').eq('workspace_id', wsId).order('created_at'),
      supabase.from('asset_holdings').select('*').eq('workspace_id', wsId).order('created_at'),
      supabase.from('liabilities').select('*').eq('workspace_id', wsId).order('created_at'),
      supabase.from('loan_repayments').select('*').eq('workspace_id', wsId).order('paid_on', { ascending: false }),
      supabase.from('transaction_categories').select('*').eq('workspace_id', wsId).order('sort_order').order('created_at'),
      supabase.from('event_categories').select('*').eq('workspace_id', wsId).order('sort_order').order('created_at')
    ]);
    // 3차: 표가 아직 없으면(3차 SQL 실행 전) 빈 목록으로 두고 안내만 보여요
    const r3 = await Promise.all([
      supabase.from('asset_snapshots').select('*').eq('workspace_id', wsId).order('snapshot_on'),
      supabase.from('savings_goals').select('*').eq('workspace_id', wsId).order('sort_order').order('created_at'),
      supabase.from('goal_allocations').select('*').eq('workspace_id', wsId)
    ]);
    const missing3 = r3.some((x) => x.error && /PGRST205|42P01|does not exist|Could not find the table/i.test(`${x.error.code} ${x.error.message}`));
    const err3 = r3.find((x) => x.error && !missing3);
    if (err3) return fail(err3.error);
    const [sn, gl, al] = r3.map((x) => x.data || []);
    const err = r.find((x) => x.error);
    if (err) {
      // 2차 SQL을 아직 실행하지 않았으면 표가 없어요 → 오류 대신 안내를 보여 줘요
      if (/PGRST205|42P01|does not exist|Could not find the table/i.test(`${err.error.code} ${err.error.message}`)) {
        setFin((f) => ({ ...f, loaded: true, needsSetup: true })); return;
      }
      return fail(err.error);
    }
    const [a, h, l, rp, tc, ec] = r.map((x) => x.data);
    setFin({ loaded: true, assets: a, holdings: h, liabilities: l, repayments: rp, txCats: tc, eventCats: ec, snapshots: sn, goals: gl, allocations: al, needs3: missing3 });
  }, [wsId, fail]);

  // 처음 한 번 불러오고, 이후에는 실시간 알림이 올 때만 다시 불러와요 (반복 조회 없음)
  useEffect(() => {
    if (!wsId) return;
    loadWorkspace(); loadBudget(); loadFin();
    const timers = new Map();
    const reload = (fn) => () => { clearTimeout(timers.get(fn)); timers.set(fn, setTimeout(fn, 250)); };
    const bumpTx = () => setTxVersion((v) => v + 1);
    const finTables = ['assets', 'asset_holdings', 'liabilities', 'loan_repayments', 'transaction_categories', 'event_categories', 'asset_snapshots', 'savings_goals', 'goal_allocations'];
    const ch = supabase.channel(`ws-${wsId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'budget_items', filter: `workspace_id=eq.${wsId}` }, reload(loadBudget))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'budget_categories', filter: `workspace_id=eq.${wsId}` }, reload(loadBudget))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'budget_settings', filter: `workspace_id=eq.${wsId}` }, reload(loadBudget))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'workspace_members', filter: `workspace_id=eq.${wsId}` }, reload(loadWorkspace))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'workspaces', filter: `id=eq.${wsId}` }, reload(loadWorkspace))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'transactions', filter: `workspace_id=eq.${wsId}` }, reload(bumpTx))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'calendar_events', filter: `workspace_id=eq.${wsId}` }, reload(bumpTx));
    finTables.forEach((tb) => ch.on('postgres_changes', { event: '*', schema: 'public', table: tb, filter: `workspace_id=eq.${wsId}` }, reload(loadFin)));
    ch.subscribe();
    // 다른 앱을 보다가 돌아오면 한 번 새로 불러와요 (끊겼던 동안의 변경 반영)
    const onVis = () => { if (document.visibilityState === 'visible') { loadBudget(); loadFin(); bumpTx(); } };
    document.addEventListener('visibilitychange', onVis);
    return () => { timers.forEach((t) => clearTimeout(t)); supabase.removeChannel(ch); document.removeEventListener('visibilitychange', onVis); };
  }, [wsId, loadWorkspace, loadBudget, loadFin]);

  // 썸네일: 비공개 저장소라 잠깐 쓸 수 있는 주소를 받아 와요
  useEffect(() => {
    const paths = budget.items.map((i) => i.thumb_path).filter((p) => p && !thumbs[p]);
    if (!paths.length) return;
    supabase.storage.from('thumbnails').createSignedUrls(paths, 60 * 60 * 12).then(({ data }) => {
      if (!data) return;
      setThumbs((prev) => { const n = { ...prev }; data.forEach((d) => { if (d.signedUrl) n[d.path] = d.signedUrl; }); return n; });
    });
  }, [budget.items]); // eslint-disable-line react-hooks/exhaustive-deps

  // 자산 자동 기록: 이번 달 기록이 없고 기록일(말일 또는 정한 날)이 지났으면 앱을 열 때 한 번 남겨요
  const autoTried = useRef(false);
  useEffect(() => {
    if (!wsId || !fin.loaded || fin.needsSetup || fin.needs3 || !workspace || autoTried.current) return;
    if (!fin.assets.length && !fin.liabilities.length) return;
    if (!needsAutoSnapshot(fin.snapshots, workspace.snapshot_day)) return;
    autoTried.current = true;
    const row = { ...buildSnapshot(fin, members.map((m) => m.user_id)), workspace_id: wsId, source: 'auto' };
    supabase.from('asset_snapshots').upsert(row, { onConflict: 'workspace_id,snapshot_on', ignoreDuplicates: true })
      .then(({ error }) => { if (!error) { notify('이번 달 자산을 기록했어요'); loadFin(); } });
  }, [wsId, fin, workspace, members, notify, loadFin]);

  // ----- 동작 -----
  const run = useCallback(async (p, okText) => {
    const { data, error } = await p;
    if (error) { fail(error); throw error; }
    if (okText) notify(okText);
    return data;
  }, [fail, notify]);

  const actions = useMemo(() => ({
    async createWorkspace(name, displayName) {
      await run(supabase.rpc('create_workspace', { p_name: name, p_display_name: displayName }));
      await loadMembership();
    },
    async joinWorkspace(code, displayName) {
      await run(supabase.rpc('join_workspace', { p_code: code, p_display_name: displayName }), '우리집에 참여했어요');
      await loadMembership();
    },
    async createInvite() { return run(supabase.rpc('create_invite', { p_ws: wsId })); },
    async renameWorkspace(name) {
      await run(supabase.from('workspaces').update({ name }).eq('id', wsId), '이름을 바꿨어요'); loadWorkspace();
    },
    async setMyName(display_name) {
      await run(supabase.from('workspace_members').update({ display_name }).eq('workspace_id', wsId).eq('user_id', userId), '이름을 바꿨어요');
      loadWorkspace(); loadMembership();
    },
    async setTotalBudget(total) {
      setBudget((b) => ({ ...b, total }));
      await run(supabase.from('budget_settings').upsert({ workspace_id: wsId, total_budget: total }));
    },
    async saveItem(item) {
      const { id, ...rest } = item;
      if (id) {
        setBudget((b) => ({ ...b, items: b.items.map((x) => (x.id === id ? { ...x, ...rest } : x)) }));
        await run(supabase.from('budget_items').update(rest).eq('id', id));
      } else {
        const row = await run(supabase.from('budget_items').insert({ ...rest, workspace_id: wsId }).select().single(), '추가했어요');
        setBudget((b) => ({ ...b, items: [...b.items, row] }));
        return row;
      }
    },
    async deleteItem(item) {
      setBudget((b) => ({ ...b, items: b.items.filter((x) => x.id !== item.id) }));
      await run(supabase.from('budget_items').delete().eq('id', item.id), '삭제했어요');
      if (item.thumb_path) supabase.storage.from('thumbnails').remove([item.thumb_path]);
    },
    async uploadThumb(item, blob) {
      const path = `${wsId}/${item.id}-${Date.now()}.jpg`;
      await run(supabase.storage.from('thumbnails').upload(path, blob, { contentType: 'image/jpeg', upsert: false }));
      await run(supabase.from('budget_items').update({ thumb_path: path }).eq('id', item.id), '사진을 올렸어요');
      if (item.thumb_path) supabase.storage.from('thumbnails').remove([item.thumb_path]);
      setBudget((b) => ({ ...b, items: b.items.map((x) => (x.id === item.id ? { ...x, thumb_path: path } : x)) }));
    },
    async saveCategory(cat) {
      const { id, ...rest } = cat;
      if (id) {
        setBudget((b) => ({ ...b, categories: b.categories.map((c) => (c.id === id ? { ...c, ...rest } : c)) }));
        await run(supabase.from('budget_categories').update(rest).eq('id', id));
      } else {
        const sort_order = Math.max(0, ...budget.categories.map((c) => c.sort_order)) + 1;
        await run(supabase.from('budget_categories').insert({ ...rest, sort_order, workspace_id: wsId }), '분야를 추가했어요');
      }
      loadBudget();
    },
    async deleteCategory(id) {
      await run(supabase.rpc('delete_category', { p_category: id }), '분야를 삭제했어요'); loadBudget();
    },
    async restore(data) {
      const r = await run(supabase.rpc('restore_budget', { p_ws: wsId, p_data: data }));
      notify(`복원했어요: 분야 ${r.categories}개, 항목 ${r.items}개`);
      loadBudget();
    },
    // ----- 2차: 자산·부채 -----
    async saveRow(table, row, okText) {
      const { id, ...rest } = row;
      const res = id
        ? await run(supabase.from(table).update(rest).eq('id', id).select().single(), okText)
        : await run(supabase.from(table).insert({ ...rest, workspace_id: wsId }).select().single(), okText);
      await loadFin(); return res;
    },
    async deleteRow(table, id, okText) {
      const { error } = await supabase.from(table).delete().eq('id', id);
      if (error) {
        if (/foreign key|violates/i.test(error.message)) { notify('거래나 상환 기록이 있어서 삭제할 수 없어요. 대신 ‘보관’해 주세요.', 'err'); throw error; }
        fail(error); throw error;
      }
      notify(okText || '삭제했어요'); await loadFin();
    },
    async recordPayment(p) {
      await run(supabase.rpc('record_loan_payment', p), '상환을 기록했어요');
      await loadFin(); setTxVersion((v) => v + 1);
    },
    async deletePayment(id) {
      await run(supabase.rpc('delete_loan_payment', { p_id: id }), '상환 기록을 지웠어요');
      await loadFin(); setTxVersion((v) => v + 1);
    },
    // ----- 2차: 거래 -----
    async saveTx(p) {
      const id = await run(supabase.rpc('save_transaction', { p_ws: wsId, p }), p.id ? '저장했어요' : '기록했어요');
      await Promise.all([loadFin(), p.budget_item_id ? loadBudget() : null]); setTxVersion((v) => v + 1);
      return id;
    },
    async deleteTx(id) {
      await run(supabase.rpc('delete_transaction', { p_id: id }), '삭제했어요');
      await loadFin(); setTxVersion((v) => v + 1);
    },
    // ----- 3차: 자산 기록 · 목표 -----
    async recordSnapshot() {
      const row = { ...buildSnapshot(fin, members.map((m) => m.user_id)), workspace_id: wsId, source: 'manual' };
      await run(supabase.from('asset_snapshots').upsert(row, { onConflict: 'workspace_id,snapshot_on' }), '오늘 자산을 기록했어요');
      await loadFin();
    },
    async setSnapshotDay(day) {
      setWorkspace((w) => ({ ...w, snapshot_day: day }));
      await run(supabase.from('workspaces').update({ snapshot_day: day }).eq('id', wsId), '자동 기록일을 바꿨어요');
    },
    async saveGoal(goal, allocs) {
      const saved = await actions.saveRow('savings_goals', goal, goal.id ? '목표를 저장했어요' : '목표를 추가했어요');
      // 연결한 자산은 통째로 바꿔요 (지운 것은 빼고, 새로 고른 것은 넣고)
      await run(supabase.from('goal_allocations').delete().eq('goal_id', saved.id));
      if (allocs.length) await run(supabase.from('goal_allocations').insert(allocs.map((x) => ({ workspace_id: wsId, goal_id: saved.id, asset_id: x.asset_id, amount: x.amount }))));
      await loadFin();
    },
    // ----- 2차: 일정 -----
    async saveEvent(ev) {
      const { id, ...rest } = ev;
      if (id) await run(supabase.from('calendar_events').update(rest).eq('id', id), '저장했어요');
      else await run(supabase.from('calendar_events').insert({ ...rest, workspace_id: wsId }), '일정을 추가했어요');
      setTxVersion((v) => v + 1);
    },
    async deleteEvent(id) {
      await run(supabase.from('calendar_events').delete().eq('id', id), '일정을 지웠어요'); setTxVersion((v) => v + 1);
    },
    async setCalendarSync(sync) {
      setWorkspace((w) => ({ ...w, calendar_sync: sync }));
      await run(supabase.from('workspaces').update({ calendar_sync: sync }).eq('id', wsId));
    },
    async signOut() { await supabase.auth.signOut(); setWorkspace(null); setBudget({ loaded: false, total: 0, categories: [], items: [] }); }
  }), [run, notify, fail, wsId, userId, loadMembership, loadWorkspace, loadBudget, loadFin, budget.categories, fin, members]);

  const memberName = useCallback((uid) => {
    const m = members.find((x) => x.user_id === uid);
    if (!m) return '';
    return m.display_name || (m.user_id === userId ? '나' : '배우자');
  }, [members, userId]);

  const value = {
    session, userId, email: session?.user?.email, recovery, setRecovery,
    membership, workspace, members, memberName,
    budget, thumbs, actions, hidden, setHidden, toast, notify, fail,
    fin, txVersion, wsId
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
