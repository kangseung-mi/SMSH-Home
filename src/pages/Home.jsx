// 통합 홈: 카드를 누르면 관련 화면으로 가요.
// 3차 기능(순자산 추이, 저축 목표, 전월 대비)은 숫자를 지어내지 않고 '준비 중'으로 보여 줘요.
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/store.jsx';
import { projectSummary, dday } from './Projects.jsx';
import { netWorth, monthSummary, monthEnd, ym as toYm } from '../lib/finance.js';
import { autoEvents } from '../lib/autoEvents.js';
import { monthOverMonth, snapshotSeries, goalProgress } from '../lib/analytics.js';
import { LineChart } from '../components/charts.jsx';
import { won } from '../lib/format.js';
import { Money, Bar, Icon, pct } from '../components/ui.jsx';
import { useTransactions, useEvents, today, fmtDay } from '../components/fin.jsx';

const GROUP_COLORS = ['var(--accent)', '#8B7CF6', '#F59E0B', '#94A3B8'];
const addDays = (s, n) => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export default function Home() {
  const { budget, fin, memberName, userId, members, workspace } = useApp();
  // 진행 중인 예산 프로젝트 (첫 번째가 대표: 분야별 소진율 카드에 보여요)
  // 진행 중인 프로젝트 전부, 목표일이 가까운 순서 (목표일 없는 건 뒤로, 그다음 만든 순서)
  const projects = useMemo(() => budget.projects.filter((p) => !p.archived)
    .slice().sort((a, b) => (a.target_date ? 0 : 1) - (b.target_date ? 0 : 1) || String(a.target_date || '').localeCompare(String(b.target_date || '')) || (a.sort_order ?? 0) - (b.sort_order ?? 0))
    .map((p) => ({ p, ...projectSummary(budget, p) })), [budget]);
  const main = projects[0];
  const s = main?.s;
  const nw = useMemo(() => netWorth(fin.assets, fin.holdings, fin.liabilities), [fin]);
  const ym = toYm(new Date());
  const tx = useTransactions(`${ym}-01`, monthEnd(ym));
  const m = useMemo(() => monthSummary(tx || [], ym), [tx, ym]);
  const t = today();
  const until = addDays(t, 30);
  const evs = useEvents(new Date(t + 'T00:00:00').toISOString(), new Date(until + 'T00:00:00').toISOString());
  const upcoming = useMemo(() => {
    const manual = (evs || []).filter((e) => !e.done).map((e) => ({ key: e.id, date: new Date(e.starts_at) < new Date(t + 'T00:00:00') ? t : dayOf(e.starts_at), title: e.title, color: e.color || fin.eventCats.find((c) => c.id === e.category_id)?.color }));
    const autos = autoEvents({ sync: workspace?.calendar_sync || {}, budgetItems: budget.items, assets: fin.assets, liabilities: fin.liabilities }, t, until)
      .map((a) => ({ key: a.key, date: a.date, title: a.title, color: fin.eventCats.find((c) => c.name === a.cat)?.color, auto: true }));
    return [...manual, ...autos].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 5);
  }, [evs, budget.items, fin, workspace?.calendar_sync, t, until]);
  const mom = useMemo(() => monthOverMonth(fin.snapshots), [fin.snapshots]);
  const trend = useMemo(() => snapshotSeries(fin.snapshots, { period: '1y' }), [fin.snapshots]);
  const goals = useMemo(() => fin.goals.filter((g) => !g.archived).map((g) => ({ g, p: goalProgress(g, fin.allocations, fin.assets, fin.holdings) })), [fin]);
  const partner = members.find((x) => x.user_id !== userId);

  return (
    <div className="page">
      <p className="greet">{memberName(userId) || '안녕하세요'}님{partner ? `, ${memberName(partner.user_id)}님과 함께 쓰고 있어요.` : '. 설정에서 배우자를 초대할 수 있어요.'}</p>
      <div className="dash">
        <Link to="/assets#asset" className="card">
          <div className="card-head"><h2>부부 전체 자산</h2><Icon name="chevron" size={18} /></div>
          {!fin.loaded ? <p className="muted">불러오는 중…</p> : !fin.assets.length && !fin.liabilities.length
            ? <p className="muted small">자산 관리에서 통장·적금·대출을 등록하면 순자산이 보여요.</p> : <>
              <div className="big"><Money value={Math.abs(nw.net)} sign={nw.net < 0 ? '-' : ''} /> <span className="muted small">순자산</span></div>
              <dl className="kv">
                <div><dt>총자산</dt><dd><Money value={nw.totalAssets} /></dd></div>
                <div><dt>총부채</dt><dd><Money value={nw.totalDebt} /></dd></div>
                <div><dt>전월 대비</dt><dd>{mom ? <Money value={Math.abs(mom.diff)} sign={mom.diff < 0 ? '-' : '+'} className={mom.diff < 0 ? 'over' : 'pos'} /> : <span className="muted small">기록이 두 달 쌓이면 보여요</span>}</dd></div>
              </dl>
            </>}
        </Link>

        <Link to="/cashflow" className="card">
          <div className="card-head"><h2>이번 달 수입·지출</h2><Icon name="chevron" size={18} /></div>
          {tx == null ? <p className="muted">불러오는 중…</p> : <>
            <div className="big"><Money value={Math.abs(m.diff)} sign={m.diff < 0 ? '-' : '+'} className={m.diff < 0 ? 'over' : ''} /> <span className="muted small">수입 − 지출</span></div>
            <dl className="kv">
              <div><dt>수입</dt><dd><Money value={m.income} /></dd></div>
              <div><dt>지출</dt><dd><Money value={m.expense} /></dd></div>
              <div><dt>저축·투자 납입</dt><dd><Money value={m.savingInvest} /></dd></div>
            </dl>
          </>}
        </Link>

        <Link to="/calendar" className="card">
          <div className="card-head"><h2>다가오는 일정</h2><Icon name="chevron" size={18} /></div>
          {evs == null ? <p className="muted">불러오는 중…</p> : !upcoming.length ? <p className="muted small">30일 안에 일정이 없어요.</p> : (
            <ul className="up-list">
              {upcoming.map((e) => <li key={e.key}><i className="dot" style={{ background: e.color || '#94A3B8' }} /><span className="up-date">{e.date === t ? '오늘' : fmtDay(e.date)}</span><span className="up-title">{e.title}</span></li>)}
            </ul>
          )}
        </Link>

        <Link to="/budget" className="card wide">
          <div className="card-head"><h2>예산 프로젝트</h2><Icon name="chevron" size={18} /></div>
          {!budget.loaded ? <p className="muted">불러오는 중…</p> : !projects.length ? <p className="muted small">진행 중인 프로젝트가 없어요. 예산 관리에서 이사·결혼 준비 같은 프로젝트를 만들어 보세요.</p> : (
            <ul className="proj-rows">
              {projects.map(({ p, s: ps }) => {
                const b = Math.max(ps.budget, ps.net) || 1;
                return (
                  <li key={p.id}>
                    <div className="rate-top"><b>{p.name}{p.target_date && <em className="tag">{dday(p.target_date)}</em>}</b><span className="remain">{ps.budget > 0 || ps.net > 0 ? <>{ps.remaining < 0 ? '초과 ' : '남은 '}<Money value={Math.abs(ps.remaining)} className={ps.remaining < 0 ? 'over' : 'accent'} /></> : <span className="muted small">예산 미정</span>}</span></div>
                    <Bar label={`${p.name} 예산 ${won(ps.budget)}원 중 ${pct(ps.rate)} 사용 예정`} parts={[{ pct: (ps.purchased / b) * 100, color: 'var(--accent)' }, { pct: ((ps.net - ps.purchased) / b) * 100, color: ps.over ? 'var(--danger)' : 'var(--accent-mid)' }]} />
                    <span className="muted small">예상 <Money value={ps.net} /> / 예산 <Money value={ps.budget} /> · 구매 완료 <Money value={ps.purchased} />{ps.discount > 0 && <> · 할인 <Money value={ps.discount} sign="−" /></>}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </Link>

        {main && <Link to={`/budget/p/${main.p.id}`} className="card">
          <div className="card-head"><h2>{main.p.name} 분야별 소진율</h2><Icon name="chevron" size={18} /></div>
          <ul className="rates">
            {s.byCat.map((c) => (
              <li key={c.category.id}>
                <div className="rate-top"><span>{c.category.name}</span>{c.budget != null
                  ? <span>{c.budget - c.net < 0 ? '초과 ' : '남은 '}<Money value={Math.abs(c.budget - c.net)} className={c.budget - c.net < 0 ? 'over' : ''} /> <span className="muted small num">{pct(c.rate)}</span></span>
                  : <span><Money value={c.net} /> <span className="muted small">분야 예산 미정</span></span>}</div>
                {c.budget != null
                  ? <Bar label={`${c.category.name} ${pct(c.rate)}`} parts={[{ pct: c.rate * 100, color: c.rate > 1 ? 'var(--danger)' : 'var(--accent)' }]} />
                  : <Bar label={`${c.category.name} 전체의 ${pct(s.net ? c.net / s.net : 0)}`} parts={[{ pct: s.net ? (c.net / s.net) * 100 : 0, color: 'var(--accent-mid)' }]} />}
              </li>
            ))}
          </ul>
        </Link>}

        <Link to="/assets" className="card">
          <div className="card-head"><h2>자산 구성 비율</h2><Icon name="chevron" size={18} /></div>
          {!nw.totalAssets ? <p className="muted small">자산을 등록하면 구성 비율이 보여요.</p> : <>
            <Bar label="자산 구성" parts={nw.byGroup.map((g, i) => ({ pct: (g.value / nw.totalAssets) * 100, color: GROUP_COLORS[i] }))} />
            <ul className="rates">
              {nw.byGroup.filter((g) => g.value > 0).map((g) => (
                <li key={g.group}><div className="rate-top"><span><i className="dot" style={{ background: GROUP_COLORS[nw.byGroup.indexOf(g)] }} />{g.group}</span><span className="num">{pct(g.value / nw.totalAssets)}</span></div></li>
              ))}
            </ul>
          </>}
        </Link>

        <div className="card">
          <Link to="/assets#analysis" className="card-head card-link"><h2>월별 순자산 추이</h2><Icon name="chevron" size={18} /></Link>
          {trend.length < 2
            ? <p className="muted small">자산 기록이 2개 이상 쌓이면 추이가 그려져요. 기록은 매월 자동으로 남거나, 자산 관리 › 분석에서 바로 남길 수 있어요.</p>
            : <LineChart data={trend} ariaLabel="월별 순자산 추이" series={[{ key: 'net', name: '순자산', color: '#8B7CF6' }]} />}
        </div>

        <Link to="/assets#goals" className="card">
          <div className="card-head"><h2>저축 목표 달성률</h2><Icon name="chevron" size={18} /></div>
          {!goals.length ? <p className="muted small">비상금, 여행 자금 같은 목표를 자산 관리 › 목표에서 만들어 보세요.</p> : (
            <ul className="rates">
              {goals.slice(0, 4).map(({ g, p }) => (
                <li key={g.id}>
                  <div className="rate-top"><span>{g.name}</span><span className="num">{pct(p.rate)}</span></div>
                  <Bar label={`${g.name} ${pct(p.rate)}`} parts={[{ pct: p.rate * 100, color: p.rate >= 1 ? 'var(--ok)' : 'var(--accent)' }]} />
                </li>
              ))}
            </ul>
          )}
        </Link>
      </div>
    </div>
  );
}

const dayOf = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
