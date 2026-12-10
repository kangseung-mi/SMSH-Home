// 2차 화면(수입·지출 / 자산 / 캘린더)에서 같이 쓰는 부품
import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { useApp, isMissing } from '../lib/store.jsx';
import { won, parseWon } from '../lib/format.js';
import { Icon } from './ui.jsx';

// 소유자·거래자: 나 / 배우자 / 공동  (DB에는 사람 id, 공동이면 null)
export function useWho() {
  const { userId, members, memberName } = useApp();
  const partner = members.find((m) => m.user_id !== userId);
  const label = (id) => (id == null ? '공동' : id === userId ? (memberName(userId) || '나') : (memberName(id) || '배우자'));
  const options = [
    { value: userId, label: memberName(userId) || '나' },
    ...(partner ? [{ value: partner.user_id, label: memberName(partner.user_id) || '배우자' }] : []),
    { value: null, label: '공동' }
  ];
  return { me: userId, partner, label, options };
}

export function WhoFilter({ value, onChange, jointLabel = '공동' }) {
  const { partner, options } = useWho();
  const list = [
    { v: 'all', l: '전체' }, { v: 'me', l: options[0].label },
    ...(partner ? [{ v: 'partner', l: options[1].label }] : []), { v: 'joint', l: jointLabel }
  ];
  return (
    <div className="chips" role="group" aria-label="사람 필터">
      {list.map((o) => <button key={o.v} type="button" className="chip" aria-pressed={value === o.v} onClick={() => onChange(o.v)}>{o.l}</button>)}
    </div>
  );
}

export function OwnerPicker({ value, onChange, legend = '소유자', jointLabel = '공동' }) {
  const { options } = useWho();
  return (
    <fieldset className="field span2"><legend>{legend}</legend>
      <div className="seg">
        {options.map((o) => (
          <button key={String(o.value)} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
            {o.value == null ? jointLabel : o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function MonthNav({ ym, onChange, children }) {
  const [y, m] = ym.split('-').map(Number);
  const move = (d) => { const t = new Date(y, m - 1 + d, 1); onChange(`${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}`); };
  return (
    <div className="month-nav">
      <button type="button" className="icon-btn" onClick={() => move(-1)} aria-label="이전 달"><span className="chev-l"><Icon name="chevron" size={20} /></span></button>
      <h2>{y}년 {m}월</h2>
      <button type="button" className="icon-btn" onClick={() => move(1)} aria-label="다음 달"><Icon name="chevron" size={20} /></button>
      {children}
    </div>
  );
}

// 금액 입력: 숫자만 받고 쉼표를 자동으로 붙여요. value 는 숫자 또는 ''
export function WonInput({ id, value, onChange, required, placeholder = '0', ...rest }) {
  return (
    <input id={id} inputMode="numeric" className="num" required={required} placeholder={placeholder} {...rest}
      value={value === '' || value == null ? '' : won(value)}
      onChange={(e) => { const v = parseWon(e.target.value); onChange(e.target.value.trim() === '' ? '' : v); }} />
  );
}

// 기간 안의 거래를 불러와요. 거래가 바뀌면(txVersion) 다시 불러와요.
export function useTransactions(from, to, extra) {
  const { wsId, txVersion, fail, fin } = useApp();
  const [rows, setRows] = useState(null);
  const off = !fin.loaded || fin.needsSetup;
  useEffect(() => {
    if (!wsId || off) { if (fin.needsSetup) setRows([]); return; }
    let alive = true;
    let q = supabase.from('transactions').select('*').eq('workspace_id', wsId);
    if (from) q = q.gte('occurred_on', from);
    if (to) q = q.lte('occurred_on', to);
    q = q.order('occurred_on', { ascending: false }).order('created_at', { ascending: false }).limit(extra?.limit || 2000);
    q.then(({ data, error }) => { if (!alive) return; if (error) fail(error); else setRows(data); });
    return () => { alive = false; };
  }, [wsId, from, to, txVersion, extra?.limit, fail, off, fin.needsSetup]);
  return rows;
}

// 기간과 겹치는 일정을 불러와요
export function useEvents(from, to) {
  const { wsId, txVersion, fail, fin } = useApp();
  const [rows, setRows] = useState(null);
  const off = !fin.loaded || fin.needsSetup;
  useEffect(() => {
    if (!wsId || off) { if (fin.needsSetup) setRows([]); return; }
    let alive = true;
    // 체크리스트도 함께 (4차 SQL 전이면 일정만)
    const q = (cols) => supabase.from('calendar_events').select(cols).eq('workspace_id', wsId)
      .lt('starts_at', to).gte('ends_at', from).order('starts_at').limit(2000);
    const sortList = (r) => r.map((e) => ({ ...e, checklist: (e.checklist || []).slice().sort((a, b) => a.sort_order - b.sort_order || String(a.created_at).localeCompare(String(b.created_at))) }));
    q('*, checklist:event_checklist_items(*)').then(async ({ data, error }) => {
      if (error && isMissing(error)) ({ data, error } = await q('*'));
      if (!alive) return;
      if (error) fail(error); else setRows(sortList(data));
    });
    return () => { alive = false; };
  }, [wsId, from, to, txVersion, fail, off, fin.needsSetup]);
  return rows;
}

export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const fmtMD = (s) => { const [, m, d] = s.split('-').map(Number); return `${m}월 ${d}일`; };
export const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
export const fmtDay = (s) => { const d = new Date(s + 'T00:00:00'); return `${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEK[d.getDay()]})`; };
