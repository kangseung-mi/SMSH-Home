// 자산 관리 › 목표: 저축·재정 목표. 연결한 자산은 '어디에 쓸 돈인지 표시'만 하고 총자산에 다시 더하지 않아요.
import { useMemo, useState } from 'react';
import { useApp } from '../lib/store.jsx';
import { won } from '../lib/format.js';
import { assetValue } from '../lib/finance.js';
import { goalProgress, overAllocated } from '../lib/analytics.js';
import { Icon, Money, Sheet, Bar, pct } from '../components/ui.jsx';
import { OwnerPicker, WonInput, useWho } from '../components/fin.jsx';

const TEMPLATES = ['비상금', '여행 자금', '자동차 구매', '인테리어 자금', '주택 마련', '대출 조기 상환', '노후 준비'];
const ymLabel = (ym) => { const [y, m] = ym.split('-').map(Number); return `${y}년 ${m}월`; };

export default function Goals() {
  const { fin } = useApp();
  const { label } = useWho();
  const [edit, setEdit] = useState(null);
  const [showArchived, setShowArchived] = useState(false);
  const goals = fin.goals.filter((g) => showArchived || !g.archived);
  const over = useMemo(() => overAllocated(fin.allocations, fin.assets, fin.holdings), [fin]);

  if (fin.needs3) return <p className="note warn">목표를 쓰려면 Supabase에서 <code>20261128000004_phase3_analysis_goals.sql</code>을 한 번 실행해 주세요.</p>;
  return (
    <div className="goals">
      <div className="toolbar">
        <p className="muted small grow-text">목표에 자산을 연결해도 총자산에는 한 번만 더해요. 목표는 ‘이 돈은 어디에 쓸 돈’이라는 표시예요.</p>
        <button type="button" className="btn primary" onClick={() => setEdit({})}><Icon name="plus" size={18} />목표 추가</button>
      </div>
      {over.length > 0 && (
        <p className="note warn" role="status">{over.map((o) => `${o.asset.name}: 목표에 ${won(o.used)}원이 잡혀 있는데 자산은 ${won(o.full)}원이에요`).join(' / ')}. 연결 금액을 줄여 주세요.</p>
      )}
      {!goals.length ? (
        <div className="empty">아직 목표가 없어요.<br />비상금, 여행 자금처럼 모으고 싶은 돈을 <b>목표 추가</b>로 적어 보세요.</div>
      ) : (
        <div className="goal-grid">
          {goals.map((g) => <GoalCard key={g.id} g={g} label={label} onEdit={() => setEdit(g)} />)}
        </div>
      )}
      {fin.goals.some((g) => g.archived) && <button type="button" className="link" onClick={() => setShowArchived(!showArchived)}>{showArchived ? '보관한 목표 숨기기' : '보관한 목표 보기'}</button>}
      {edit && <GoalForm key={edit.id || 'new'} goal={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function GoalCard({ g, label, onEdit }) {
  const { fin } = useApp();
  const p = goalProgress(g, fin.allocations, fin.assets, fin.holdings);
  const status = p.eta === 'done' ? { t: '달성!', c: 'ok' }
    : p.onTrack === true ? { t: '목표일 안에 가능', c: 'ok' }
    : p.onTrack === false ? { t: '목표일보다 늦어요', c: 'warn' } : null;
  return (
    <button type="button" className={`goal-card ${g.archived ? 'archived' : ''}`} onClick={onEdit} aria-label={`${g.name} 수정`}>
      <span className="gc-top"><b>{g.name}</b>{status && <em className={`tag ${status.c === 'warn' ? 'warn-tag' : ''}`}>{status.t}</em>}</span>
      <span className="gc-amt"><Money value={p.current} className="gc-cur" /> <span className="muted small">/ <Money value={p.target} /></span></span>
      <Bar label={`${g.name} ${pct(p.rate)} 달성`} parts={[{ pct: p.rate * 100, color: p.rate >= 1 ? 'var(--ok)' : 'var(--accent)' }]} />
      <span className="gc-meta">
        <span><b>{pct(p.rate)}</b> 달성</span>
        <span>남은 금액 <Money value={p.remaining} /></span>
      </span>
      <span className="gc-meta muted small">
        {p.eta && p.eta !== 'done' ? <span>예상 달성 {ymLabel(p.eta)}</span> : p.eta === 'done' ? <span>목표 금액을 모았어요</span> : <span>월 저축 목표를 넣으면 예상 시점이 보여요</span>}
        {g.target_date && <span>목표일 {ymLabel(g.target_date.slice(0, 7))}</span>}
        {p.needMonthly != null && <span>매달 <Money value={p.needMonthly} /> 필요</span>}
        <span>{label(g.owner_id)}</span>
      </span>
      {p.linked.length > 0 && <span className="gc-links muted small">연결: {p.linked.map((l) => `${l.asset?.name || '삭제된 자산'}${l.amount == null ? '(전액)' : ''}`).join(', ')}</span>}
    </button>
  );
}

function GoalForm({ goal, onClose }) {
  const { fin, actions } = useApp();
  const isNew = !goal.id;
  const [f, setF] = useState(() => ({
    name: goal.name || '', target_amount: goal.target_amount != null ? Number(goal.target_amount) : '', manual_amount: goal.manual_amount != null ? Number(goal.manual_amount) : '',
    target_date: goal.target_date || '', monthly_target: goal.monthly_target ?? '', owner_id: isNew ? null : goal.owner_id, memo: goal.memo || '', archived: !!goal.archived
  }));
  const [links, setLinks] = useState(() => fin.allocations.filter((a) => a.goal_id === goal.id).map((a) => ({ asset_id: a.asset_id, amount: a.amount == null ? '' : Number(a.amount), full: a.amount == null })));
  const [busy, setBusy] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const assets = fin.assets.filter((a) => !a.archived);
  const preview = goalProgress({ ...goal, id: goal.id || 'tmp', ...f, target_amount: Number(f.target_amount) || 0, manual_amount: Number(f.manual_amount) || 0, monthly_target: Number(f.monthly_target) || 0 },
    links.filter((l) => l.asset_id).map((l) => ({ goal_id: goal.id || 'tmp', asset_id: l.asset_id, amount: l.full ? null : Number(l.amount) || 0 })), fin.assets, fin.holdings);

  async function submit(e) {
    e.preventDefault(); setBusy(true);
    try {
      await actions.saveGoal({
        ...(isNew ? {} : { id: goal.id }), name: f.name.trim(), target_amount: Number(f.target_amount), manual_amount: Number(f.manual_amount || 0),
        target_date: f.target_date || null, monthly_target: f.monthly_target === '' ? null : Number(f.monthly_target), owner_id: f.owner_id,
        memo: f.memo.trim(), archived: f.archived, ...(isNew ? { sort_order: fin.goals.length + 1 } : {})
      }, links.filter((l) => l.asset_id).map((l) => ({ asset_id: l.asset_id, amount: l.full ? null : Number(l.amount) || 0 })));
      onClose();
    } catch { /* 토스트 */ }
    setBusy(false);
  }

  return (
    <Sheet open title={isNew ? '목표 추가' : '목표 수정'} onClose={onClose}>
      <form onSubmit={submit} className="form-grid">
        {isNew && (
          <div className="span2 chips">{TEMPLATES.map((t) => <button key={t} type="button" className="chip small-chip" aria-pressed={f.name === t} onClick={() => setF({ ...f, name: t })}>{t}</button>)}</div>
        )}
        <label className="field">목표명<input id="goal-name" required maxLength={40} value={f.name} onChange={set('name')} placeholder="예: 신혼여행 자금" /></label>
        <label className="field">목표 금액 (원)<WonInput id="goal-target" value={f.target_amount} onChange={(v) => setF({ ...f, target_amount: v })} required /></label>
        <label className="field">목표 달성 예정일 (선택)<input id="goal-date" type="date" value={f.target_date} onChange={set('target_date')} /></label>
        <label className="field">월 저축 목표 (원, 선택)<WonInput id="goal-monthly" value={f.monthly_target} onChange={(v) => setF({ ...f, monthly_target: v })} /></label>
        <OwnerPicker value={f.owner_id} onChange={(v) => setF({ ...f, owner_id: v })} legend="누구의 목표" />

        <fieldset className="field span2"><legend>연결한 자산 (선택)</legend>
          <div className="link-list">
            {links.map((l, i) => {
              const a = fin.assets.find((x) => x.id === l.asset_id);
              const full = a ? assetValue(a, fin.holdings).share : 0;
              return (
                <div key={i} className="link-row">
                  <select aria-label="자산" value={l.asset_id} onChange={(e) => setLinks(links.map((x, k) => (k === i ? { ...x, asset_id: e.target.value } : x)))}>
                    <option value="">자산 고르기</option>
                    {assets.map((x) => <option key={x.id} value={x.id} disabled={links.some((y, k) => k !== i && y.asset_id === x.id)}>{x.name} · {won(assetValue(x, fin.holdings).share)}원</option>)}
                  </select>
                  <label className="check"><input type="checkbox" checked={l.full} onChange={(e) => setLinks(links.map((x, k) => (k === i ? { ...x, full: e.target.checked } : x)))} /> 전액</label>
                  {!l.full && <WonInput aria-label="이 목표에 쓸 금액" value={l.amount} onChange={(v) => setLinks(links.map((x, k) => (k === i ? { ...x, amount: v } : x)))} placeholder={a ? `최대 ${won(full)}` : '금액'} />}
                  <button type="button" className="text-btn" aria-label="연결 빼기" onClick={() => setLinks(links.filter((_, k) => k !== i))}>×</button>
                </div>
              );
            })}
            <button type="button" className="link" onClick={() => setLinks([...links, { asset_id: '', amount: '', full: true }])}><Icon name="plus" size={16} />자산 연결</button>
          </div>
          <small className="muted">적금 통장처럼 이 목표를 위해 모으는 자산을 연결하면 그 금액이 자동으로 반영돼요. ‘전액’을 끄면 일부만 잡을 수 있어요.</small>
        </fieldset>
        <label className="field span2">자산으로 등록하지 않은 모은 돈 (원, 선택)<WonInput id="goal-manual" value={f.manual_amount} onChange={(v) => setF({ ...f, manual_amount: v })} /></label>
        <label className="field span2">메모 (선택)<input id="goal-memo" maxLength={500} value={f.memo} onChange={set('memo')} /></label>
        {!isNew && <label className="check span2"><input type="checkbox" checked={f.archived} onChange={(e) => setF({ ...f, archived: e.target.checked })} /> 보관하기</label>}

        {Number(f.target_amount) > 0 && (
          <div className="span2 goal-preview" aria-live="polite">
            지금 <b className="num">{won(preview.current)}원</b> 모았어요 · <b>{pct(preview.rate)}</b> · 남은 금액 <b className="num">{won(preview.remaining)}원</b>
            {preview.eta && preview.eta !== 'done' && <> · 예상 달성 {ymLabel(preview.eta)}</>}
            {preview.needMonthly != null && <> · 목표일까지 매달 <b className="num">{won(preview.needMonthly)}원</b> 필요</>}
          </div>
        )}
        <div className="form-actions span2">
          {!isNew && (confirmDel
            ? <span className="del-confirm"><button type="button" className="btn danger" onClick={() => actions.deleteRow('savings_goals', goal.id, '목표를 지웠어요').then(onClose).catch(() => {})}>정말 삭제</button><button type="button" className="text-btn" onClick={() => setConfirmDel(false)}>취소</button></span>
            : <button type="button" className="text-btn danger-quiet" onClick={() => setConfirmDel(true)}>삭제</button>)}
          <span className="grow" />
          <button type="button" className="btn ghost" onClick={onClose}>취소</button>
          <button className="btn primary" disabled={busy || !f.name.trim() || !Number(f.target_amount)}>{busy ? '저장 중…' : isNew ? '추가' : '저장'}</button>
        </div>
      </form>
    </Sheet>
  );
}

