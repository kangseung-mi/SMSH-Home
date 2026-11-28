// 자산 관리 › 분석: 기록(스냅샷)으로 그린 추이 + 지금 기준 구성·수익률
import { useMemo, useState } from 'react';
import { useApp } from '../lib/store.jsx';
import { ASSET_TYPES, netWorth } from '../lib/finance.js';
import { snapshotSeries, cashflowSeries, monthOverMonth, ownerBreakdown, investReturns, nextSnapshotDate } from '../lib/analytics.js';
import { Money } from '../components/ui.jsx';
import { LineChart, BarChart, HBarList } from '../components/charts.jsx';
import { WhoFilter, useTransactions, useWho, fmtMD } from '../components/fin.jsx';

const PERIODS = [['1m', '1개월'], ['3m', '3개월'], ['6m', '6개월'], ['1y', '1년'], ['all', '전체']];
const GROUP_COLORS = ['var(--accent)', '#8B7CF6', '#F59E0B', '#94A3B8'];
const OWNER_COLORS = ['var(--accent)', '#F472B6', '#94A3B8'];

export default function Analysis() {
  const { fin, workspace, members, actions } = useApp();
  const { me, label } = useWho();
  const [period, setPeriod] = useState('1y');
  const [who, setWho] = useState('all');
  const [type, setType] = useState('');
  const [busy, setBusy] = useState(false);
  const txFrom = useMemo(() => { const d = new Date(); d.setMonth(d.getMonth() - ({ '1m': 1, '3m': 3, '6m': 6, '1y': 12 }[period] || 120)); d.setDate(1); return d.toISOString().slice(0, 10); }, [period]);
  const txs = useTransactions(txFrom, null);

  const series = useMemo(() => snapshotSeries(fin.snapshots, { period, who, me, type: type || null }), [fin.snapshots, period, who, me, type]);
  const flow = useMemo(() => cashflowSeries(txs || [], { period, who, me }), [txs, period, who, me]);
  const mom = useMemo(() => monthOverMonth(fin.snapshots), [fin.snapshots]);
  const nw = useMemo(() => netWorth(fin.assets, fin.holdings, fin.liabilities, who, me), [fin, who, me]);
  const owners = useMemo(() => ownerBreakdown(fin, members, label), [fin, members, label]);
  const returns = useMemo(() => investReturns(fin), [fin]);
  const last = fin.snapshots[fin.snapshots.length - 1];
  const typesInUse = ASSET_TYPES.map((g) => ({ ...g, types: g.types.filter((t) => fin.assets.some((a) => a.type === t)) })).filter((g) => g.types.length);

  if (fin.needs3) {
    return <p className="note warn">분석과 목표를 쓰려면 Supabase에서 <code>20261128000004_phase3_analysis_goals.sql</code>을 한 번 실행해 주세요.</p>;
  }
  const record = async () => { setBusy(true); try { await actions.recordSnapshot(); } catch { /* 토스트 */ } setBusy(false); };

  return (
    <div className="analysis">
      <section className="snap-bar" aria-label="자산 기록">
        <div>
          <b>자산 기록 {fin.snapshots.length}개</b>
          <span className="muted small">{last ? `마지막 기록 ${fmtMD(last.snapshot_on)}` : '아직 기록이 없어요'} · 다음 자동 기록 {fmtMD(nextSnapshotDate(fin.snapshots, workspace?.snapshot_day))}</span>
        </div>
        <div className="snap-actions">
          <label className="field compact-field">자동 기록일
            <select id="snapshot-day" value={workspace?.snapshot_day ?? ''} onChange={(e) => actions.setSnapshotDay(e.target.value ? Number(e.target.value) : null).catch(() => {})}>
              <option value="">매월 말일</option>
              {Array.from({ length: 28 }, (_, i) => <option key={i + 1} value={i + 1}>매월 {i + 1}일</option>)}
            </select>
          </label>
          <button type="button" className="btn ghost" onClick={record} disabled={busy}>{busy ? '기록 중…' : '지금 기록'}</button>
        </div>
        <p className="muted small span-all">기록이 없는 달은 차트에서 선이 끊겨 보여요. 기록은 그날의 자산 상태를 그대로 남겨요. 앱을 연 날이 기록일 이후이고 그달 기록이 없으면 자동으로 한 번 남겨요.</p>
      </section>

      <div className="filters">
        <WhoFilter value={who} onChange={setWho} />
        <div className="seg compact" role="group" aria-label="기간">
          {PERIODS.map(([k, l]) => <button key={k} type="button" aria-pressed={period === k} onClick={() => setPeriod(k)}>{l}</button>)}
        </div>
        <select id="type-filter" className="type-filter" value={type} onChange={(e) => setType(e.target.value)} aria-label="자산 유형 필터">
          <option value="">모든 자산 유형</option>
          {typesInUse.map((g) => <optgroup key={g.group} label={g.group}>{g.types.map((t) => <option key={t}>{t}</option>)}</optgroup>)}
        </select>
      </div>

      <div className="chart-grid">
        <section className="chart-card wide" aria-labelledby="ch-net">
          <div className="cc-head">
            <h3 id="ch-net">{type ? `${type} 평가액 추이` : '월별 총자산 · 순자산'}</h3>
            {mom && !type && who === 'all' && <span className="small">전월 대비 <Money value={Math.abs(mom.diff)} sign={mom.diff < 0 ? '-' : '+'} className={mom.diff < 0 ? 'over' : 'pos'} /></span>}
          </div>
          {series.length < 2
            ? <Empty n={series.length} />
            : <LineChart data={series} gapDays={period === '1m' || period === '3m' ? 9999 : 45} ariaLabel="총자산과 순자산 추이"
                series={type ? [{ key: 'assets', name: type, color: 'var(--accent)' }] : [{ key: 'assets', name: '총자산', color: 'var(--accent)' }, { key: 'net', name: '순자산', color: '#8B7CF6' }]} />}
        </section>

        {!type && (
          <section className="chart-card" aria-labelledby="ch-debt">
            <div className="cc-head"><h3 id="ch-debt">월별 부채 추이</h3></div>
            {series.length < 2 ? <Empty n={series.length} /> : <LineChart data={series} gapDays={period === '1m' || period === '3m' ? 9999 : 45} ariaLabel="부채 추이" series={[{ key: 'debt', name: '총부채', color: '#F59E0B' }]} />}
          </section>
        )}

        <section className="chart-card" aria-labelledby="ch-flow">
          <div className="cc-head"><h3 id="ch-flow">월별 수입 · 지출</h3></div>
          {txs == null ? <p className="muted small">불러오는 중…</p> : !flow.length
            ? <p className="muted small">수입·지출을 기록하면 달마다 비교해서 보여 줘요.</p>
            : <BarChart data={flow} ariaLabel="월별 수입과 지출" series={[{ key: 'income', name: '수입', color: 'var(--accent)' }, { key: 'expense', name: '지출', color: 'var(--danger)' }]} />}
        </section>

        <section className="chart-card" aria-labelledby="ch-type">
          <div className="cc-head"><h3 id="ch-type">자산 유형별 비율</h3><span className="muted small">지금 기준</span></div>
          {!nw.totalAssets ? <p className="muted small">자산을 등록하면 비율이 보여요.</p>
            : <HBarList ariaLabel="자산 유형별 비율" rows={nw.byGroup.filter((g) => g.value > 0).map((g) => ({ name: g.group, value: g.value, color: GROUP_COLORS[nw.byGroup.indexOf(g)] }))} />}
        </section>

        <section className="chart-card" aria-labelledby="ch-owner">
          <div className="cc-head"><h3 id="ch-owner">소유자별 자산 구성</h3><span className="muted small">지금 기준</span></div>
          {!owners.some((o) => o.value > 0) ? <p className="muted small">자산을 등록하면 보여요.</p>
            : <HBarList ariaLabel="소유자별 자산" rows={owners.filter((o) => o.value > 0).map((o, i) => ({ key: o.key, name: o.name, value: o.value, color: OWNER_COLORS[i] }))} />}
        </section>

        <section className="chart-card" aria-labelledby="ch-ret">
          <div className="cc-head"><h3 id="ch-ret">투자 자산별 평가수익률</h3><span className="muted small">지금 기준</span></div>
          {!returns.length ? <p className="muted small">투자 계좌에 종목을 넣거나 금을 등록하면 수익률이 보여요.</p>
            : <HBarList format="rate" ariaLabel="투자 수익률" rows={returns.map((r) => ({ name: r.name, sub: r.sub, rate: r.rate, value: r.value }))} />}
        </section>
      </div>

      {fin.snapshots.length > 0 && <SnapshotList />}
    </div>
  );
}

function Empty({ n }) {
  return <p className="muted small chart-empty">{n === 0 ? '아직 자산 기록이 없어요. 위의 ‘지금 기록’을 누르면 첫 기록이 생겨요.' : '기록이 2개 이상 쌓이면 추이가 그려져요. 다음 달에 다시 확인해 보세요.'}</p>;
}

function SnapshotList() {
  const { fin, actions } = useApp();
  const [open, setOpen] = useState(false);
  const [del, setDel] = useState(null);
  const list = [...fin.snapshots].reverse();
  return (
    <section className="room snap-list" aria-label="자산 기록 목록">
      <button type="button" className="link" onClick={() => setOpen(!open)}>{open ? '기록 목록 접기' : `기록 목록 보기 (${list.length})`}</button>
      {open && list.map((s) => (
        <div key={s.id} className="item">
          <span className="item-open static"><span className="item-text"><b className="item-name">{fmtMD(s.snapshot_on)} <small className="muted">{s.snapshot_on.slice(0, 4)} · {s.source === 'auto' ? '자동' : '직접'}</small></b>
            <span className="item-sub">총자산 <Money value={s.total_assets} /> · 총부채 <Money value={s.total_debt} /></span></span></span>
          <div className="item-side"><Money value={s.net_worth} className="item-price" />
            {del === s.id
              ? <span className="del-confirm"><button type="button" className="text-btn danger" onClick={() => actions.deleteRow('asset_snapshots', s.id, '기록을 지웠어요').finally(() => setDel(null))}>정말 삭제</button><button type="button" className="text-btn" onClick={() => setDel(null)}>취소</button></span>
              : <button type="button" className="text-btn" onClick={() => setDel(s.id)}>삭제</button>}
          </div>
        </div>
      ))}
    </section>
  );
}
