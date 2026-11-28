// 통합 홈: 카드를 누르면 관련 화면으로 가요.
// 3차 기능(순자산 추이, 저축 목표, 전월 대비)은 숫자를 지어내지 않고 '준비 중'으로 보여 줘요.
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/store.jsx';
import { summarize } from '../lib/calc.js';
import { netWorth, monthSummary, monthEnd, ym as toYm } from '../lib/finance.js';
import { autoEvents } from '../lib/autoEvents.js';
import { won } from '../lib/format.js';
import { Money, Bar, Icon, pct } from '../components/ui.jsx';
import { useTransactions, useEvents, today, fmtDay } from '../components/fin.jsx';

const GROUP_COLORS = ['var(--accent)', '#8B7CF6', '#F59E0B', '#94A3B8'];
const SOON = [
  { to: '/assets', title: '월별 순자산 추이 · 전월 대비', desc: '매달 자산 기록(스냅샷)을 남기면 변화가 보여요' },
  { to: '/assets', title: '저축 목표 달성률', desc: '비상금, 여행 자금 등 목표별 진행 상황' }
];
const addDays = (s, n) => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export default function Home() {
  const { budget, fin, memberName, userId, members, workspace } = useApp();
  const s = useMemo(() => summarize(budget.items, budget.categories, budget.total), [budget]);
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
  const base = Math.max(s.budget, s.net) || 1;
  const partner = members.find((x) => x.user_id !== userId);

  return (
    <div className="page">
      <p className="greet">{memberName(userId) || '안녕하세요'}님{partner ? `, ${memberName(partner.user_id)}님과 함께 쓰고 있어요.` : '. 설정에서 배우자를 초대할 수 있어요.'}</p>
      <div className="dash">
        <Link to="/assets" className="card">
          <div className="card-head"><h2>부부 전체 자산</h2><Icon name="chevron" size={18} /></div>
          {!fin.loaded ? <p className="muted">불러오는 중…</p> : !fin.assets.length && !fin.liabilities.length
            ? <p className="muted small">자산 관리에서 통장·적금·대출을 등록하면 순자산이 보여요.</p> : <>
              <div className="big"><Money value={Math.abs(nw.net)} sign={nw.net < 0 ? '-' : ''} /> <span className="muted small">순자산</span></div>
              <dl className="kv">
                <div><dt>총자산</dt><dd><Money value={nw.totalAssets} /></dd></div>
                <div><dt>총부채</dt><dd><Money value={nw.totalDebt} /></dd></div>
                <div><dt>전월 대비</dt><dd className="muted small">3차에서 열려요</dd></div>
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
          <div className="card-head"><h2>신혼집 예산</h2><Icon name="chevron" size={18} /></div>
          {!budget.loaded ? <p className="muted">불러오는 중…</p> : <>
            <div className="big"><Money value={s.net} /> <span className="muted small">/ <Money value={s.budget} /></span></div>
            <Bar label={`예산 ${won(s.budget)}원 중 ${pct(s.rate)} 사용 예정`} parts={[{ pct: (s.purchased / base) * 100, color: 'var(--accent)' }, { pct: ((s.net - s.purchased) / base) * 100, color: 'var(--accent-mid)' }]} />
            <dl className="kv">
              <div><dt>구매 완료</dt><dd><Money value={s.purchased} /></dd></div>
              <div><dt>남은 예산</dt><dd><Money value={Math.abs(s.remaining)} sign={s.remaining < 0 ? '-' : ''} className={s.remaining < 0 ? 'over' : ''} /></dd></div>
              <div><dt>할인</dt><dd><Money value={s.discount} sign={s.discount ? '−' : ''} /></dd></div>
            </dl>
          </>}
        </Link>

        <Link to="/budget" className="card">
          <div className="card-head"><h2>분야별 예산 소진율</h2><Icon name="chevron" size={18} /></div>
          <ul className="rates">
            {s.byCat.map((c) => (
              <li key={c.category.id}>
                <div className="rate-top"><span>{c.category.name}</span>{c.budget != null ? <span className="num">{pct(c.rate)}</span> : <Money value={c.net} />}</div>
                {c.budget != null
                  ? <Bar label={`${c.category.name} ${pct(c.rate)}`} parts={[{ pct: c.rate * 100, color: c.rate > 1 ? 'var(--danger)' : 'var(--accent)' }]} />
                  : <Bar label={`${c.category.name} 전체의 ${pct(s.net ? c.net / s.net : 0)}`} parts={[{ pct: s.net ? (c.net / s.net) * 100 : 0, color: 'var(--accent-mid)' }]} />}
              </li>
            ))}
          </ul>
        </Link>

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

        {SOON.map((c) => (
          <Link key={c.title} to={c.to} className="card soon">
            <div className="card-head"><h2>{c.title}</h2><span className="badge">3차 예정</span></div>
            <p className="muted small">{c.desc}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}

const dayOf = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
