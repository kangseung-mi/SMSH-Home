// 공유 캘린더: 월간 / 주간 / 목록. 날짜를 누르면 아래에 그날 일정이 보여요.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/store.jsx';
import { autoEvents, SYNC_OPTIONS } from '../lib/autoEvents.js';
import { Icon, Sheet } from '../components/ui.jsx';
import { useEvents, useWho, today, fmtDay, WEEK } from '../components/fin.jsx';

const pad = (n) => String(n).padStart(2, '0');
const dstr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (s, n) => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + n); return dstr(d); };
const localDay = (iso) => dstr(new Date(iso));
const hm = (iso) => { const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const PALETTE = ['#35C5F0', '#8B7CF6', '#F59E0B', '#10B981', '#F43F5E', '#EC4899', '#64748B', '#EF4444'];
const VIEW_KEY = 'woorijip.calView';
const readView = () => { try { return ['month', 'week', 'list'].includes(localStorage.getItem(VIEW_KEY)) ? localStorage.getItem(VIEW_KEY) : 'month'; } catch { return 'month'; } };

export default function Calendar() {
  const { fin, budget, workspace } = useApp();
  const [view, setViewState] = useState(readView);
  const [sel, setSel] = useState(today);
  const [filter, setFilter] = useState([]); // 비어 있으면 전체
  const [editing, setEditing] = useState(null);
  const [autoInfo, setAutoInfo] = useState(null);
  const [syncOpen, setSyncOpen] = useState(false);
  const setView = (v) => { setViewState(v); try { localStorage.setItem(VIEW_KEY, v); } catch { /* 괜찮아요 */ } };

  // 보여 줄 기간
  const [y, m] = sel.split('-').map(Number);
  const range = useMemo(() => {
    if (view === 'week') { const s = addDays(sel, -new Date(sel + 'T00:00:00').getDay()); return [s, addDays(s, 6)]; }
    const first = `${y}-${pad(m)}-01`;
    if (view === 'list') return [first, dstr(new Date(y, m + 1, 0))]; // 이번 달 + 다음 달
    const s = addDays(first, -new Date(first + 'T00:00:00').getDay());
    const last = dstr(new Date(y, m, 0));
    const e = addDays(last, 6 - new Date(last + 'T00:00:00').getDay());
    return [s, e];
  }, [view, sel, y, m]);

  const rows = useEvents(new Date(range[0] + 'T00:00:00').toISOString(), new Date(addDays(range[1], 1) + 'T00:00:00').toISOString());
  const catById = useMemo(() => Object.fromEntries(fin.eventCats.map((c) => [c.id, c])), [fin.eventCats]);
  const catByName = useMemo(() => Object.fromEntries(fin.eventCats.map((c) => [c.name, c])), [fin.eventCats]);

  // 하루별 일정 목록 (직접 등록 + 자동 표시)
  const byDay = useMemo(() => {
    const map = new Map();
    const push = (d, e) => { if (!map.has(d)) map.set(d, []); map.get(d).push(e); };
    const want = (catName) => !filter.length || filter.includes(catName);
    for (const e of rows || []) {
      const cat = catById[e.category_id];
      if (!want(cat?.name || '기타')) continue;
      const s = localDay(e.starts_at);
      const end = localDay(e.ends_at);
      for (let d = s < range[0] ? range[0] : s; d <= end && d <= range[1]; d = addDays(d, 1)) push(d, { ...e, color: e.color || cat?.color || '#94A3B8', catName: cat?.name });
    }
    const autos = autoEvents({ sync: workspace?.calendar_sync || {}, budgetItems: budget.items, assets: fin.assets, liabilities: fin.liabilities }, range[0], range[1]);
    for (const a of autos) if (want(a.cat)) push(a.date, { ...a, color: catByName[a.cat]?.color || '#94A3B8', catName: a.cat });
    // 직접 등록한 일정 먼저(종일 → 시간순), 자동 표시는 뒤에
    const key = (e) => `${e.auto ? 1 : 0}${e.all_day === false ? e.starts_at : ''}`;
    for (const list of map.values()) list.sort((a, b) => key(a).localeCompare(key(b)));
    return map;
  }, [rows, filter, catById, catByName, workspace?.calendar_sync, budget.items, fin.assets, fin.liabilities, range]);

  const move = (dir) => {
    if (view === 'week') setSel(addDays(sel, dir * 7));
    else { const d = new Date(y, m - 1 + dir, 1); setSel(dstr(d)); }
  };
  const openEvent = (e) => (e.auto ? setAutoInfo(e) : setEditing(e));
  const title = view === 'week' ? `${fmtDay(range[0]).replace(/ \(.\)/, '')} – ${fmtDay(range[1]).replace(/ \(.\)/, '')}` : `${y}년 ${m}월`;

  return (
    <div className="page calendar">
      <div className="cal-top">
        <div className="month-nav">
          <button type="button" className="icon-btn" onClick={() => move(-1)} aria-label={view === 'week' ? '이전 주' : '이전 달'}><span className="chev-l"><Icon name="chevron" size={20} /></span></button>
          <h2>{title}</h2>
          <button type="button" className="icon-btn" onClick={() => move(1)} aria-label={view === 'week' ? '다음 주' : '다음 달'}><Icon name="chevron" size={20} /></button>
          <button type="button" className="btn ghost small-btn" onClick={() => setSel(today())}>오늘</button>
        </div>
        <div className="cal-actions">
          <div className="seg compact" role="group" aria-label="보기">
            {[['month', '월간'], ['week', '주간'], ['list', '목록']].map(([k, l]) => <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)}>{l}</button>)}
          </div>
          <button type="button" className="btn primary" onClick={() => setEditing({ date: sel })}><Icon name="plus" size={18} />일정</button>
        </div>
      </div>

      <div className="chips cat-filter" role="group" aria-label="카테고리 필터">
        <button type="button" className="chip" aria-pressed={!filter.length} onClick={() => setFilter([])}>전체</button>
        {fin.eventCats.map((c) => (
          <button key={c.id} type="button" className="chip" aria-pressed={filter.includes(c.name)}
            onClick={() => setFilter(filter.includes(c.name) ? filter.filter((x) => x !== c.name) : [...filter, c.name])}>
            <i className="dot" style={{ background: c.color }} />{c.name}
          </button>
        ))}
        <button type="button" className="link small" onClick={() => setSyncOpen(true)}>자동 표시 설정</button>
      </div>

      {rows == null && <p className="muted small">일정을 불러오는 중이에요…</p>}
      {view === 'month' && <MonthGrid range={range} month={m} sel={sel} onSel={setSel} byDay={byDay} onOpen={openEvent} />}
      {view === 'week' && <WeekList range={range} sel={sel} onSel={setSel} byDay={byDay} onOpen={openEvent} onAdd={(d) => setEditing({ date: d })} />}
      {view === 'list' && <AgendaList range={range} byDay={byDay} onOpen={openEvent} />}

      {view === 'month' && (
        <section className="day-panel" aria-label={`${fmtDay(sel)} 일정`}>
          <div className="room-head"><h3>{fmtDay(sel)}</h3><button type="button" className="link" onClick={() => setEditing({ date: sel })}><Icon name="plus" size={16} />이 날 일정 추가</button></div>
          <DayEvents list={byDay.get(sel) || []} onOpen={openEvent} empty="일정이 없어요." />
        </section>
      )}

      {editing && <EventForm key={editing.id || 'new' + editing.date} ev={editing} onClose={() => setEditing(null)} />}
      {autoInfo && <AutoInfo e={autoInfo} onClose={() => setAutoInfo(null)} />}
      {syncOpen && <SyncSheet onClose={() => setSyncOpen(false)} />}
    </div>
  );
}

function MonthGrid({ range, month, sel, onSel, byDay, onOpen }) {
  const days = [];
  for (let d = range[0]; d <= range[1]; d = addDays(d, 1)) days.push(d);
  const t = today();
  return (
    <div className="month-grid" role="grid" aria-label="월간 캘린더">
      <div className="wk-head" role="row">{WEEK.map((w, i) => <span key={w} role="columnheader" className={i === 0 ? 'sun' : i === 6 ? 'sat' : ''}>{w}</span>)}</div>
      <div className="cells">
        {days.map((d) => {
          const list = byDay.get(d) || [];
          const dt = new Date(d + 'T00:00:00');
          const other = dt.getMonth() + 1 !== month;
          return (
            <div key={d} role="gridcell" aria-selected={d === sel} className={`cell ${other ? 'other' : ''} ${d === sel ? 'sel' : ''} ${d === t ? 'today' : ''}`}>
              <button type="button" className="cell-hit" onClick={() => onSel(d)} aria-label={`${fmtDay(d)}, 일정 ${list.length}개`}>
                <span className={`dnum ${dt.getDay() === 0 ? 'sun' : dt.getDay() === 6 ? 'sat' : ''}`}>{dt.getDate()}</span>
                <span className="dots" aria-hidden="true">{list.slice(0, 4).map((e, i) => <i key={i} style={{ background: e.color }} className={e.auto ? 'auto' : ''} />)}</span>
              </button>
              <div className="bars">
                {list.slice(0, 3).map((e) => (
                  <button key={e.id || e.key} type="button" className={`ev-bar ${e.auto ? 'auto' : ''} ${e.done ? 'done' : ''}`} style={{ '--c': e.color }} onClick={() => onOpen(e)} title={e.title}>
                    {e.title}
                  </button>
                ))}
                {list.length > 3 && <button type="button" className="ev-more" onClick={() => onSel(d)}>+{list.length - 3}</button>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function WeekList({ range, sel, onSel, byDay, onOpen, onAdd }) {
  const days = [];
  for (let d = range[0]; d <= range[1]; d = addDays(d, 1)) days.push(d);
  return (
    <div className="week-list">
      {days.map((d) => (
        <section key={d} className={`week-day ${d === today() ? 'today' : ''} ${d === sel ? 'sel' : ''}`} aria-label={fmtDay(d)}>
          <div className="room-head"><button type="button" className="day-title" onClick={() => onSel(d)}>{fmtDay(d)}</button>
            <button type="button" className="icon-btn" onClick={() => onAdd(d)} aria-label={`${fmtDay(d)} 일정 추가`}><Icon name="plus" size={18} /></button></div>
          <DayEvents list={byDay.get(d) || []} onOpen={onOpen} empty="" />
        </section>
      ))}
    </div>
  );
}

function AgendaList({ range, byDay, onOpen }) {
  const days = [...byDay.keys()].filter((d) => d >= range[0] && d <= range[1]).sort();
  if (!days.length) return <p className="empty">이 기간에 일정이 없어요.</p>;
  return (
    <div className="groups">
      {days.map((d) => (
        <section key={d} className="room" aria-label={fmtDay(d)}>
          <div className="room-head"><h3>{fmtDay(d)}{d === today() && <em className="tag">오늘</em>}</h3></div>
          <DayEvents list={byDay.get(d)} onOpen={onOpen} />
        </section>
      ))}
    </div>
  );
}

function DayEvents({ list, onOpen, empty }) {
  const { actions } = useApp();
  const { label } = useWho();
  if (!list.length) return empty ? <p className="muted small">{empty}</p> : null;
  const who = (e) => (e.attendee === 'together' ? '함께' : label(e.attendee_id));
  return list.map((e) => (
    <div key={e.id || e.key} className={`item ev-item ${e.done ? 'done' : ''} ${e.auto ? 'auto' : ''}`}>
      {!e.auto && (
        <input type="checkbox" className="ev-check" checked={e.done} aria-label={`${e.title} 완료`}
          onChange={(x) => actions.saveEvent({ id: e.id, done: x.target.checked }).catch(() => {})} />
      )}
      <button type="button" className="item-open" onClick={() => onOpen(e)}>
        <i className="ev-color" style={{ background: e.color }} aria-hidden="true" />
        <span className="item-text">
          <b className="item-name">{e.title}</b>
          <span className="item-sub">{[e.auto ? '자동 표시' : e.all_day ? '종일' : `${hm(e.starts_at)}–${hm(e.ends_at)}`, e.catName, !e.auto && who(e), e.location].filter(Boolean).join(' · ')}</span>
        </span>
      </button>
    </div>
  ));
}

function EventForm({ ev, onClose }) {
  const { fin, actions, budget } = useApp();
  const { me, partner, label } = useWho();
  const isNew = !ev.id;
  const [f, setF] = useState(() => {
    const sd = ev.starts_at ? localDay(ev.starts_at) : ev.date || today();
    return {
      title: ev.title || '', all_day: ev.all_day ?? true, start_date: sd, end_date: ev.ends_at ? localDay(ev.ends_at) : sd,
      start_time: ev.starts_at && !ev.all_day ? hm(ev.starts_at) : '10:00', end_time: ev.ends_at && !ev.all_day ? hm(ev.ends_at) : '11:00',
      category_id: ev.category_id || '', color: ev.color || '', location: ev.location || '',
      who: ev.attendee === 'together' || isNew ? 'together' : ev.attendee_id === me ? 'me' : 'partner',
      done: !!ev.done, memo: ev.memo || '', link_id: ev.link_kind === 'budget_item' ? ev.link_id : ''
    };
  });
  const [busy, setBusy] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const catColor = fin.eventCats.find((c) => c.id === f.category_id)?.color;

  async function submit(e) {
    e.preventDefault();
    const starts = f.all_day ? new Date(f.start_date + 'T00:00:00') : new Date(`${f.start_date}T${f.start_time}:00`);
    const ends = f.all_day ? new Date(f.end_date + 'T00:00:00') : new Date(`${f.end_date}T${f.end_time}:00`);
    if (ends < starts) { setErr('끝나는 날짜·시간이 시작보다 빨라요.'); return; }
    setBusy(true);
    try {
      await actions.saveEvent({
        ...(isNew ? {} : { id: ev.id }), title: f.title.trim(), all_day: f.all_day, starts_at: starts.toISOString(), ends_at: ends.toISOString(),
        category_id: f.category_id || null, color: f.color || null, location: f.location.trim(),
        attendee: f.who === 'together' ? 'together' : f.who === 'me' ? 'owner' : 'partner',
        attendee_id: f.who === 'together' ? null : f.who === 'me' ? me : partner?.user_id || null,
        done: f.done, memo: f.memo.trim(), link_kind: f.link_id ? 'budget_item' : null, link_id: f.link_id || null
      });
      onClose();
    } catch { /* 토스트 */ }
    setBusy(false);
  }

  return (
    <Sheet open title={isNew ? '일정 추가' : '일정 수정'} onClose={onClose}>
      <form onSubmit={submit} className="form-grid">
        <label className="field span2">일정 제목<input id="ev-title" required maxLength={100} value={f.title} onChange={set('title')} placeholder="예: 냉장고 배송, 결혼기념일" /></label>
        <label className="check span2"><input id="ev-allday" type="checkbox" checked={f.all_day} onChange={(e) => setF({ ...f, all_day: e.target.checked })} /> 종일</label>
        <label className="field">시작 날짜<input id="ev-sd" type="date" required value={f.start_date} onChange={(e) => setF({ ...f, start_date: e.target.value, end_date: e.target.value > f.end_date ? e.target.value : f.end_date })} /></label>
        {!f.all_day ? <label className="field">시작 시간<input id="ev-st" type="time" value={f.start_time} onChange={set('start_time')} /></label> : <span />}
        <label className="field">종료 날짜<input id="ev-ed" type="date" required value={f.end_date} min={f.start_date} onChange={set('end_date')} /></label>
        {!f.all_day ? <label className="field">종료 시간<input id="ev-et" type="time" value={f.end_time} onChange={set('end_time')} /></label> : <span />}
        <label className="field">카테고리<select id="ev-cat" value={f.category_id} onChange={set('category_id')}>
          <option value="">없음</option>{fin.eventCats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select></label>
        <label className="field">장소 (선택)<input id="ev-loc" maxLength={100} value={f.location} onChange={set('location')} /></label>
        <fieldset className="field span2"><legend>색상</legend>
          <div className="swatches">
            <button type="button" className="swatch cat" aria-pressed={!f.color} onClick={() => setF({ ...f, color: '' })} style={{ '--c': catColor || '#94A3B8' }}>카테고리 색</button>
            {PALETTE.map((c) => <button key={c} type="button" className="swatch" aria-pressed={f.color === c} aria-label={`색 ${c}`} onClick={() => setF({ ...f, color: c })} style={{ '--c': c }} />)}
          </div>
        </fieldset>
        <fieldset className="field span2"><legend>참석자</legend>
          <div className="seg">
            <button type="button" aria-pressed={f.who === 'me'} onClick={() => setF({ ...f, who: 'me' })}>{label(me)}</button>
            {partner && <button type="button" aria-pressed={f.who === 'partner'} onClick={() => setF({ ...f, who: 'partner' })}>{label(partner.user_id)}</button>}
            <button type="button" aria-pressed={f.who === 'together'} onClick={() => setF({ ...f, who: 'together' })}>함께</button>
          </div>
        </fieldset>
        <label className="field span2">연결된 예산 항목 (선택)<select id="ev-link" value={f.link_id} onChange={set('link_id')}>
          <option value="">없음</option>{budget.items.map((i) => <option key={i.id} value={i.id}>{i.name.slice(0, 50)}</option>)}
        </select></label>
        <label className="field span2">메모 (선택)<textarea id="ev-memo" rows={2} maxLength={500} value={f.memo} onChange={set('memo')} /></label>
        {!isNew && <label className="check span2"><input id="ev-done" type="checkbox" checked={f.done} onChange={(e) => setF({ ...f, done: e.target.checked })} /> 완료</label>}
        {err && <p className="note err span2">{err}</p>}
        <div className="form-actions span2">
          {!isNew && (confirmDel
            ? <span className="del-confirm"><button type="button" className="btn danger" onClick={() => actions.deleteEvent(ev.id).then(onClose).catch(() => {})}>정말 삭제</button><button type="button" className="text-btn" onClick={() => setConfirmDel(false)}>취소</button></span>
            : <button type="button" className="text-btn danger-quiet" onClick={() => setConfirmDel(true)}>삭제</button>)}
          <span className="grow" />
          <button type="button" className="btn ghost" onClick={onClose}>취소</button>
          <button className="btn primary" disabled={busy}>{busy ? '저장 중…' : isNew ? '추가' : '저장'}</button>
        </div>
      </form>
    </Sheet>
  );
}

function AutoInfo({ e, onClose }) {
  const to = { budget: '/budget', asset: '/assets', loan: '/assets' }[e.source];
  const where = { budget: '예산 관리의 항목', asset: '자산 관리의 자산', loan: '자산 관리 › 부채' }[e.source];
  return (
    <Sheet open title="자동 표시 일정" onClose={onClose}>
      <div className="stack">
        <p><b>{e.title}</b><br /><span className="muted">{fmtDay(e.date)} · {e.cat}</span></p>
        <p className="muted small">{where}에 적어 둔 날짜로 자동 표시한 일정이에요. 날짜를 바꾸려면 그곳에서 고쳐 주세요. 이 날이 와도 결제나 거래를 자동으로 완료하지 않아요.</p>
        <div className="form-actions"><span className="grow" /><Link className="btn ghost" to={to} onClick={onClose}>{where.split('의')[0].trim()}로 가기</Link><button type="button" className="btn primary" onClick={onClose}>닫기</button></div>
      </div>
    </Sheet>
  );
}

function SyncSheet({ onClose }) {
  const { workspace, actions } = useApp();
  const sync = workspace?.calendar_sync || {};
  return (
    <Sheet open title="자동 표시 설정" onClose={onClose}>
      <div className="stack">
        <p className="muted small">켜 둔 항목은 저장하지 않고 캘린더에 바로 보여 줘요. 부부가 같은 설정을 써요.</p>
        <ul className="toggle-list">
          {SYNC_OPTIONS.map(([k, l, src]) => (
            <li key={k}><label className="check"><input id={`sync-${k}`} type="checkbox" checked={!!sync[k]} onChange={(e) => actions.setCalendarSync({ ...sync, [k]: e.target.checked }).catch(() => {})} /> {l}</label><span className="muted small">{src}</span></li>
          ))}
        </ul>
        <p className="muted small">월급날 자동 표시는 3차 업데이트(정기 거래)에서 추가돼요.</p>
        <div className="form-actions"><span className="grow" /><button type="button" className="btn primary" onClick={onClose}>완료</button></div>
      </div>
    </Sheet>
  );
}
