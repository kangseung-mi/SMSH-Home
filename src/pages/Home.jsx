// 통합 홈: 1차에서는 신혼집 예산 카드만 실제 데이터로 보여 줘요.
// 자산·수입·일정 카드는 아직 데이터가 없으니 숫자를 지어내지 않고 '준비 중'으로 보여 줘요.
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/store.jsx';
import { summarize } from '../lib/calc.js';
import { won } from '../lib/format.js';
import { Money, Bar, Icon, pct } from '../components/ui.jsx';

const SOON = [
  { to: '/assets', title: '부부 전체 자산 · 부채 · 순자산', desc: '총자산, 총부채, 순자산, 전월 대비 증감', phase: '2차' },
  { to: '/cashflow', title: '이번 달 수입 · 지출', desc: '총수입, 총지출, 차이, 저축·투자 납입액', phase: '2차' },
  { to: '/calendar', title: '다가오는 일정', desc: '배송·설치일, 월급날, 납입·상환일', phase: '2차' },
  { to: '/assets', title: '자산 구성 · 순자산 추이', desc: '자산 유형별 비율, 월별 순자산 변화', phase: '3차' },
  { to: '/assets', title: '저축 목표 달성률', desc: '비상금, 여행 자금 등 목표별 진행 상황', phase: '3차' }
];

export default function Home() {
  const { budget, memberName, userId, members } = useApp();
  const s = useMemo(() => summarize(budget.items, budget.categories, budget.total), [budget]);
  const base = Math.max(s.budget, s.net) || 1;
  const partner = members.find((m) => m.user_id !== userId);

  return (
    <div className="page">
      <p className="greet">{memberName(userId) || '안녕하세요'}님{partner ? `, ${memberName(partner.user_id)}님과 함께 쓰고 있어요.` : '. 설정에서 배우자를 초대할 수 있어요.'}</p>
      <div className="dash">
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
                <div className="rate-top"><span>{c.category.name}</span>
                  {c.budget != null ? <span className="num">{pct(c.rate)}</span> : <Money value={c.net} />}</div>
                {c.budget != null
                  ? <Bar label={`${c.category.name} ${pct(c.rate)}`} parts={[{ pct: c.rate * 100, color: c.rate > 1 ? 'var(--danger)' : 'var(--accent)' }]} />
                  : <Bar label={`${c.category.name} 전체의 ${pct(s.net ? c.net / s.net : 0)}`} parts={[{ pct: s.net ? (c.net / s.net) * 100 : 0, color: 'var(--accent-mid)' }]} />}
              </li>
            ))}
          </ul>
          {s.byCat.some((c) => c.budget == null) && <p className="muted small">분야 예산을 정하지 않은 분야는 전체 대비 비중으로 보여요. 설정 › 분야 관리에서 정할 수 있어요.</p>}
        </Link>

        {SOON.map((c) => (
          <Link key={c.title} to={c.to} className="card soon">
            <div className="card-head"><h2>{c.title}</h2><span className="badge">{c.phase} 예정</span></div>
            <p className="muted small">{c.desc}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
