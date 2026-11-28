// 앱 전체가 함께 쓰는 데이터(로그인, 우리집 공간, 예산)를 관리해요.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { supabase, errorText } from './supabase.js';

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

  // 처음 한 번 불러오고, 이후에는 실시간 알림이 올 때만 다시 불러와요 (반복 조회 없음)
  useEffect(() => {
    if (!wsId) return;
    loadWorkspace(); loadBudget();
    let t;
    const reload = (fn) => () => { clearTimeout(t); t = setTimeout(fn, 250); };
    const ch = supabase.channel(`ws-${wsId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'budget_items', filter: `workspace_id=eq.${wsId}` }, reload(loadBudget))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'budget_categories', filter: `workspace_id=eq.${wsId}` }, reload(loadBudget))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'budget_settings', filter: `workspace_id=eq.${wsId}` }, reload(loadBudget))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'workspace_members', filter: `workspace_id=eq.${wsId}` }, reload(loadWorkspace))
      .subscribe();
    // 다른 앱을 보다가 돌아오면 한 번 새로 불러와요 (끊겼던 동안의 변경 반영)
    const onVis = () => { if (document.visibilityState === 'visible') { loadBudget(); } };
    document.addEventListener('visibilitychange', onVis);
    return () => { clearTimeout(t); supabase.removeChannel(ch); document.removeEventListener('visibilitychange', onVis); };
  }, [wsId, loadWorkspace, loadBudget]);

  // 썸네일: 비공개 저장소라 잠깐 쓸 수 있는 주소를 받아 와요
  useEffect(() => {
    const paths = budget.items.map((i) => i.thumb_path).filter((p) => p && !thumbs[p]);
    if (!paths.length) return;
    supabase.storage.from('thumbnails').createSignedUrls(paths, 60 * 60 * 12).then(({ data }) => {
      if (!data) return;
      setThumbs((prev) => { const n = { ...prev }; data.forEach((d) => { if (d.signedUrl) n[d.path] = d.signedUrl; }); return n; });
    });
  }, [budget.items]); // eslint-disable-line react-hooks/exhaustive-deps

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
    async signOut() { await supabase.auth.signOut(); setWorkspace(null); setBudget({ loaded: false, total: 0, categories: [], items: [] }); }
  }), [run, notify, wsId, userId, loadMembership, loadWorkspace, loadBudget, budget.categories]);

  const memberName = useCallback((uid) => {
    const m = members.find((x) => x.user_id === uid);
    if (!m) return '';
    return m.display_name || (m.user_id === userId ? '나' : '배우자');
  }, [members, userId]);

  const value = {
    session, userId, email: session?.user?.email, recovery, setRecovery,
    membership, workspace, members, memberName,
    budget, thumbs, actions, hidden, setHidden, toast, notify, fail
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
