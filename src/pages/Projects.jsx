// 예산 프로젝트: 신혼집 · 이사 · 결혼 준비 … 를 한눈에 보고, 누르면 그 프로젝트의 예산 관리로 들어가요.
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp, LEGACY_PROJECT } from '../lib/store.jsx';
import { summarize, projectScope } from '../lib/calc.js';
import { parseWon, won } from '../lib/format.js';
import { supabase } from '../lib/supabase.js';
import { Icon, Money, Sheet, Bar, pct } from '../components/ui.jsx';

export const KINDS = {
  home: { label: '신혼집', hint: '가구 · 가전 · 생활용품 · 시공' },
  move: { label: '이사', hint: '이사 업체 · 입주 청소 · 가구·가전 · 수리·시공' },
  wedding: { label: '결혼 준비', hint: '예식장 · 스드메 · 예물·예단 · 신혼여행' },
  custom: { label: '직접 만들기', hint: '분야는 만든 뒤에 추가해요' }
};

export const dday = (d) => {
  if (!d) return '';
  const t = new Date(); t.setHours(0, 0, 0, 0);
  const n = Math.round((new Date(d + 'T00:00:00') - t) / 864e5);
  return n === 0 ? 'D-day' : n > 0 ? `D-${n}` : `D+${-n}`;
};
const md = (d) => { const [y, m, dd] = d.split('-').map(Number); return `${y}년 ${m}월 ${dd}일`; };

export function projectSummary(budget, p) {
  const { categories, items } = projectScope(budget, p.id);
  return { s: summarize(items, categories, p.total_budget), categories, items };
}

export default function Projects() {
  const { budget } = useApp();
  const [creating, setCreating] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const rows = useMemo(() => budget.projects.map((p) => ({ p, ...projectSummary(budget, p) })), [budget]);
  if (!budget.loaded) return <div className="page"><p className="empty">예산을 불러오는 중이에요…</p></div>;
  const active = rows.filter((r) => !r.p.archived);
  const archived = rows.filter((r) => r.p.archived);
  const tot = active.reduce((a, r) => ({ budget: a.budget + r.s.budget, net: a.net + r.s.net, purchased: a.purchased + r.s.purchased }), { budget: 0, net: 0, purchased: 0 });
  const remaining = tot.budget - tot.net;
  const base = Math.max(tot.budget, tot.net) || 1;

  return (
    <div className="page budget projects">
      <div className="toolbar">
        <div><h2 className="page-title">예산 프로젝트</h2><p className="muted small">이사, 결혼 준비처럼 큰 일마다 예산을 따로 모아 봐요.</p></div>
        <button type="button" className="btn primary" onClick={() => setCreating(true)} disabled={budget.needs4} title={budget.needs4 ? '4차 데이터베이스 설정 뒤에 만들 수 있어요' : ''}>
          <Icon name="plus" size={18} />새 프로젝트
        </button>
      </div>

      {active.length > 1 && (
        <section className="summary" aria-label="전체 프로젝트 요약">
          <div className="stats">
            <div className="stat"><span className="eyebrow">진행 중 프로젝트 예산 합계</span><span className="v"><Money value={tot.budget} /></span></div>
            <div className="stat"><span className="eyebrow">예상 합계</span><span className="v"><Money value={tot.net} /></span></div>
            <div className="stat"><span className="eyebrow">구매 완료</span><span className="v"><Money value={tot.purchased} /></span></div>
            <div className="stat"><span className="eyebrow">남은 예산</span><span className="v"><Money value={Math.abs(remaining)} sign={remaining < 0 ? '-' : ''} className={remaining < 0 ? 'over' : 'accent'} /></span></div>
          </div>
          <Bar label={`전체 예산 ${won(tot.budget)}원 중 예상 ${won(tot.net)}원`} parts={[{ pct: (tot.purchased / base) * 100, color: 'var(--accent)' }, { pct: ((tot.net - tot.purchased) / base) * 100, color: 'var(--accent-mid)' }]} />
        </section>
      )}

      <div className="project-cards">
        {active.map((r) => <ProjectCard key={r.p.id} r={r} />)}
      </div>

      {archived.length > 0 && (
        <section className="archived">
          <button type="button" className="link small" onClick={() => setShowArchived(!showArchived)}>{showArchived ? '보관한 프로젝트 접기' : `보관한 프로젝트 ${archived.length}개 보기`}</button>
          {showArchived && <div className="project-cards">{archived.map((r) => <ProjectCard key={r.p.id} r={r} />)}</div>}
        </section>
      )}

      {creating && <NewProjectSheet onClose={() => setCreating(false)} />}
    </div>
  );
}

function ProjectCard({ r }) {
  const { p, s, categories, items } = r;
  const base = Math.max(s.budget, s.net) || 1;
  return (
    <Link to={`/budget/p/${p.id}`} className={`card project-card ${p.archived ? 'archived' : ''}`}>
      <div className="card-head">
        <h3><Icon name="folder" size={18} />{p.name}</h3>
        <span className="pc-tags">{p.target_date && <em className="tag">{dday(p.target_date)}</em>}<Icon name="chevron" size={18} /></span>
      </div>
      <div className="big"><Money value={s.net} /> <span className="muted small">/ <Money value={s.budget} /></span></div>
      <Bar label={`${p.name} 예산 ${won(s.budget)}원 중 ${pct(s.rate)}`} parts={[{ pct: (s.purchased / base) * 100, color: 'var(--accent)' }, { pct: ((s.net - s.purchased) / base) * 100, color: s.over ? 'var(--danger)' : 'var(--accent-mid)' }]} />
      <dl className="kv">
        <div><dt>남은 예산</dt><dd><Money value={Math.abs(s.remaining)} sign={s.remaining < 0 ? '-' : ''} className={s.remaining < 0 ? 'over' : ''} /></dd></div>
        <div><dt>분야 · 항목</dt><dd className="num">{categories.length} · {items.length}개</dd></div>
        {p.target_date && <div><dt>목표일</dt><dd>{md(p.target_date)}</dd></div>}
      </dl>
    </Link>
  );
}

function NewProjectSheet({ onClose }) {
  const { actions } = useApp();
  const navigate = useNavigate();
  const [f, setF] = useState({ name: KINDS.move.label, kind: 'move', total: '', target_date: '' });
  const [busy, setBusy] = useState(false);
  // 이름을 직접 고치지 않았으면 종류에 맞춰 이름도 바꿔요
  const pickKind = (kind) => setF({ ...f, kind, name: !f.name || Object.values(KINDS).some((k) => k.label === f.name) ? (kind === 'custom' ? '' : KINDS[kind].label) : f.name });
  async function submit(e) {
    e.preventDefault();
    if (!f.name.trim()) return;
    setBusy(true);
    try {
      const id = await actions.createProject({ name: f.name.trim(), kind: f.kind, total: parseWon(f.total), target_date: f.target_date || null });
      onClose(); navigate(`/budget/p/${id}`);
    } catch { /* 토스트 */ }
    setBusy(false);
  }
  return (
    <Sheet open title="새 예산 프로젝트" onClose={onClose}>
      <form onSubmit={submit} className="form-grid">
        <fieldset className="field span2"><legend>종류 (기본 분야를 만들어 드려요)</legend>
          <div className="kind-picks">
            {Object.entries(KINDS).map(([k, v]) => (
              <button key={k} type="button" className="kind-pick" aria-pressed={f.kind === k} onClick={() => pickKind(k)}>
                <b>{v.label}</b><small>{v.hint}</small>
              </button>
            ))}
          </div>
        </fieldset>
        <label className="field span2">프로젝트 이름<input id="proj-name" required maxLength={40} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="예: 2027 봄 이사" /></label>
        <label className="field">총 예산 (원, 선택)<input id="proj-total" inputMode="numeric" className="num" value={f.total} placeholder="0"
          onChange={(e) => { const v = parseWon(e.target.value); setF({ ...f, total: v ? won(v) : '' }); }} /></label>
        <label className="field">목표일 (선택)<input id="proj-date" type="date" value={f.target_date} onChange={(e) => setF({ ...f, target_date: e.target.value })} /></label>
        <div className="form-actions span2">
          <span className="grow" />
          <button type="button" className="btn ghost" onClick={onClose}>취소</button>
          <button className="btn primary" disabled={busy}>{busy ? '만드는 중…' : '만들기'}</button>
        </div>
      </form>
    </Sheet>
  );
}

// 프로젝트 설정: 이름 · 총 예산 · 목표일 · 분야 관리 · 보관 · 삭제
export function ProjectSheet({ project, onClose }) {
  const { actions, budget, notify } = useApp();
  const navigate = useNavigate();
  const legacy = project.id === LEGACY_PROJECT;
  const { categories, items } = projectScope(budget, project.id);
  const [f, setF] = useState({ name: project.name, total: project.total_budget ? won(project.total_budget) : '', target_date: project.target_date || '' });
  const [newCat, setNewCat] = useState('');
  const [confirmDel, setConfirmDel] = useState(false);
  const others = budget.projects.filter((p) => p.id !== project.id).length;

  const saveBasics = async (e) => {
    e.preventDefault();
    const patch = legacy ? { total_budget: parseWon(f.total) }
      : { name: f.name.trim().slice(0, 40) || project.name, total_budget: parseWon(f.total), target_date: f.target_date || null };
    try { await actions.saveProject({ id: project.id, ...patch }); notify('저장했어요'); } catch { /* 토스트 */ }
  };
  return (
    <Sheet open title={`${project.name} 설정`} onClose={onClose}>
      <div className="stack project-settings">
        <form onSubmit={saveBasics} className="form-grid">
          {!legacy && <label className="field span2">프로젝트 이름<input id="ps-name" maxLength={40} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>}
          <label className="field">총 예산 (원)<input id="total-budget" inputMode="numeric" className="num" value={f.total}
            onChange={(e) => { const v = parseWon(e.target.value); setF({ ...f, total: v ? won(v) : '' }); }} /></label>
          {!legacy && <label className="field">목표일 (선택)<input id="ps-date" type="date" value={f.target_date} onChange={(e) => setF({ ...f, target_date: e.target.value })} /></label>}
          <div className="form-actions span2"><span className="grow" /><button className="btn primary">저장</button></div>
        </form>
        <BudgetHistory projectId={project.id} />

        <h3>분야 관리</h3>
        <p className="muted small">분야별 예산은 비워 두면 전체 대비 비중으로 보여요. 항목이 남은 분야는 삭제할 수 없어요.</p>
        <ul className="cats">
          {categories.map((c) => <CatRow key={c.id} c={c} count={items.filter((i) => i.category_id === c.id).length} />)}
        </ul>
        <form className="inline-form" onSubmit={(e) => { e.preventDefault(); if (!newCat.trim()) return; actions.saveCategory({ name: newCat.trim().slice(0, 20), project_id: project.id }).then(() => setNewCat('')).catch(() => {}); }}>
          <label className="field">새 분야<input id="new-cat" maxLength={20} value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder="예: 침구, 예복" /></label>
          <button className="btn ghost">추가</button>
        </form>

        {!legacy && (
          <div className="danger-zone">
            <h3>보관 · 삭제</h3>
            <p className="muted small">끝난 프로젝트는 보관하면 목록 아래로 내려가고 합계에서 빠져요. 항목은 그대로 남아요.</p>
            <div className="row-btns">
              <button type="button" className="btn ghost" onClick={() => actions.saveProject({ id: project.id, archived: !project.archived }).then(() => notify(project.archived ? '다시 진행 중으로 옮겼어요' : '보관했어요')).catch(() => {})}>
                {project.archived ? '보관 풀기' : '프로젝트 보관'}
              </button>
              {confirmDel
                ? <span className="row-btns"><button type="button" className="btn danger" onClick={() => actions.deleteProject(project.id).then(() => { onClose(); navigate('/budget'); }).catch(() => setConfirmDel(false))}>정말 삭제</button><button type="button" className="text-btn" onClick={() => setConfirmDel(false)}>취소</button></span>
                : <button type="button" className="text-btn danger-quiet" disabled={items.length > 0 || !others} title={items.length ? '항목이 있는 프로젝트는 삭제 대신 보관해 주세요' : !others ? '마지막 프로젝트는 지울 수 없어요' : ''} onClick={() => setConfirmDel(true)}>프로젝트 삭제</button>}
            </div>
          </div>
        )}
      </div>
    </Sheet>
  );
}

function CatRow({ c, count }) {
  const { actions } = useApp();
  const [name, setName] = useState(c.name);
  const [bud, setBud] = useState(c.budget_amount == null ? '' : won(c.budget_amount));
  const [confirm, setConfirm] = useState(false);
  const save = () => {
    const budget_amount = bud === '' ? null : parseWon(bud);
    if (name.trim() === c.name && budget_amount === (c.budget_amount == null ? null : Number(c.budget_amount))) return;
    if (!name.trim()) { setName(c.name); return; }
    actions.saveCategory({ id: c.id, name: name.trim().slice(0, 20), budget_amount }).catch(() => setName(c.name));
  };
  return (
    <li className="cat-row">
      <input id={`cat-name-${c.id}`} aria-label="분야 이름" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} onBlur={save} />
      <input id={`cat-budget-${c.id}`} aria-label={`${c.name} 분야 예산(원)`} inputMode="numeric" className="num" placeholder="분야 예산 (선택)"
        value={bud} onChange={(e) => { const v = parseWon(e.target.value); setBud(e.target.value.trim() === '' ? '' : won(v)); }} onBlur={save} />
      <span className="muted small">{count}개</span>
      {confirm
        ? <span className="row-btns"><button type="button" className="text-btn danger" onClick={() => actions.deleteCategory(c.id).catch(() => setConfirm(false))}>삭제</button><button type="button" className="text-btn" onClick={() => setConfirm(false)}>취소</button></span>
        : <button type="button" className="text-btn" disabled={count > 0} title={count > 0 ? '항목이 있는 분야는 삭제할 수 없어요' : ''} onClick={() => setConfirm(true)}>삭제</button>}
    </li>
  );
}

// 총 예산을 바꾼 기록 (자동으로 남아요)
function BudgetHistory({ projectId }) {
  const { wsId, budget, memberName } = useApp();
  const [rows, setRows] = useState(null);
  const [open, setOpen] = useState(false);
  const total = budget.projects.find((p) => p.id === projectId)?.total_budget;
  useEffect(() => {
    if (!wsId || !open) return;
    let q = supabase.from('budget_adjustments').select('*').eq('workspace_id', wsId);
    if (projectId !== LEGACY_PROJECT) q = q.eq('project_id', projectId);
    q.order('changed_at', { ascending: false }).limit(20).then(({ data, error }) => setRows(error ? [] : data));
  }, [wsId, open, projectId, total]);
  return (
    <div className="budget-history">
      <button type="button" className="link small" onClick={() => setOpen(!open)}>{open ? '예산 변경 이력 접기' : '예산 변경 이력 보기'}</button>
      {open && (rows == null ? <p className="muted small">불러오는 중…</p> : !rows.length ? <p className="muted small">아직 바꾼 기록이 없어요.</p> : (
        <ul className="adj-list">
          {rows.map((r) => {
            const d = Number(r.new_total) - Number(r.old_total);
            const t = new Date(r.changed_at);
            return <li key={r.id}><span className="muted small">{t.getMonth() + 1}/{t.getDate()} {memberName(r.changed_by) || ''}</span><span className="num">{won(r.old_total)} → {won(r.new_total)}원</span><b className={`num ${d < 0 ? 'over' : 'pos'}`}>{d > 0 ? '+' : ''}{won(d)}</b></li>;
          })}
        </ul>
      ))}
    </div>
  );
}
