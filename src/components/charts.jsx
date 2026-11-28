// 가벼운 SVG 차트 (외부 라이브러리 없이). 점을 누르거나 마우스를 올리면 그 달 값이 아래에 보여요.
import { useEffect, useRef, useState } from 'react';
import { useApp } from '../lib/store.jsx';
import { won } from '../lib/format.js';

const H = 200, PAD = { l: 16, r: 16, t: 16, b: 26 };

// 차트를 화면에 보이는 실제 너비로 그려요 (휴대폰에서 글자가 찌그러지지 않게)
function useWidth() {
  const ref = useRef(null);
  const [w, setW] = useState(640);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

// 억·만 단위 짧은 표기 (축 눈금용)
export function short(v) {
  const a = Math.abs(v), s = v < 0 ? '-' : '';
  if (a >= 1e8) return `${s}${(a / 1e8).toFixed(a >= 1e9 ? 0 : 1).replace(/\.0$/, '')}억`;
  if (a >= 1e4) return `${s}${Math.round(a / 1e4).toLocaleString('ko-KR')}만`;
  return `${s}${a.toLocaleString('ko-KR')}`;
}

// 라벨이 겹치면 건너뛰어요 (마지막 라벨은 항상 보여요)
const skip = (len, i, W) => { const every = Math.ceil((len * 34) / W); return every > 1 && i !== len - 1 && i % every !== 0; };

function niceScale(min, max, ticks = 4) {
  if (min === max) { max = max + (Math.abs(max) || 1); min = Math.min(0, min); }
  const span = max - min;
  const step0 = span / ticks;
  const mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= ticks) || 10 * mag;
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
  const out = []; for (let v = lo; v <= hi + step / 2; v += step) out.push(v);
  return { lo, hi, ticks: out };
}

/**
 * 꺾은선 차트
 * @param data   [{label, ...값}]
 * @param series [{key, name, color}]
 */
export function LineChart({ data, series, ariaLabel, gapDays = 45 }) {
  const { hidden } = useApp();
  const [ref, W] = useWidth();
  const [sel, setSel] = useState(data.length - 1);
  const vals = data.flatMap((d) => series.map((s) => d[s.key]).filter((v) => v != null));
  if (!vals.length) return null;
  const { lo, hi, ticks } = niceScale(Math.min(...vals, 0), Math.max(...vals));
  // 날짜가 있으면 실제 날짜 간격대로 놓아요 (기록이 없는 달은 빈 칸으로 보여요)
  const t = data.map((d) => (d.date ? new Date(d.date + 'T00:00:00').getTime() : null));
  const byDate = t.every((v) => v != null) && data.length > 1;
  const t0 = byDate ? t[0] : 0, t1 = byDate ? t[t.length - 1] : 1;
  const x = (i) => PAD.l + (data.length === 1 ? (W - PAD.l - PAD.r) / 2
    : byDate ? ((t[i] - t0) / (t1 - t0 || 1)) * (W - PAD.l - PAD.r) : (i * (W - PAD.l - PAD.r)) / (data.length - 1));
  const gapAfter = (i) => byDate && i + 1 < t.length && (t[i + 1] - t[i]) / 864e5 > gapDays;
  const y = (v) => PAD.t + (1 - (v - lo) / (hi - lo || 1)) * (H - PAD.t - PAD.b);
  const si = Math.max(0, Math.min(sel, data.length - 1)); // 기간을 바꿔 점 수가 줄어도 안전하게
  const cur = data[si];
  return (
    <figure className="chart" ref={ref}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ariaLabel} width={W} height={H}>
        {ticks.map((t) => (
          <g key={t}><line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} className={t === 0 ? 'grid zero' : 'grid'} />
            {!hidden && <text x={PAD.l + 2} y={y(t) - 4} className="tick">{short(t)}</text>}</g>
        ))}
        {data.map((d, i) => <text key={i} x={Math.min(Math.max(x(i), 14), W - 14)} y={H - 6} className="tick xt" textAnchor="middle">{skip(data.length, i, W) ? '' : d.label}</text>)}
        {series.map((s) => {
          const pts = data.map((d, i) => (d[s.key] == null ? null : [x(i), y(d[s.key]), i])).filter(Boolean);
          // 기록이 빈 달이 있으면 선을 끊어요 (없는 값을 이어 그리지 않아요)
          const path = pts.map((p, k) => `${k && !gapAfter(pts[k - 1][2]) ? 'L' : 'M'}${p[0]},${p[1]}`).join('');
          return (
            <g key={s.key}>
              {pts.length > 1 && <path d={path} fill="none" stroke={s.color} strokeWidth="2.5" strokeLinejoin="round" />}
              {pts.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r={i === pts.length - 1 ? 4.5 : 3} fill={i === pts.length - 1 ? s.color : 'var(--bg)'} stroke={s.color} strokeWidth="2" />)}
            </g>
          );
        })}
        <line x1={x(si)} x2={x(si)} y1={PAD.t} y2={H - PAD.b} className="cursor" />
        {data.map((d, i) => {
          const l = i ? (x(i - 1) + x(i)) / 2 : 0, r = i < data.length - 1 ? (x(i) + x(i + 1)) / 2 : W;
          return <rect key={i} x={l} y={0} width={Math.max(1, r - l)} height={H} fill="transparent" onMouseEnter={() => setSel(i)} onClick={() => setSel(i)} />;
        })}
      </svg>
      <figcaption className="chart-read">
        <span className="muted">{cur.date ? `${Number(cur.date.slice(5, 7))}월 ${Number(cur.date.slice(8, 10))}일 기록` : cur.label}</span>
        {series.map((s) => cur[s.key] != null && <span key={s.key}><i style={{ background: s.color }} />{s.name} <b className="num">{hidden ? '●●●●' : won(cur[s.key])}원</b></span>)}
      </figcaption>
    </figure>
  );
}

/** 묶음 막대 차트 (월별 수입·지출) */
export function BarChart({ data, series, ariaLabel }) {
  const { hidden } = useApp();
  const [ref, W] = useWidth();
  const [sel, setSel] = useState(data.length - 1);
  const vals = data.flatMap((d) => series.map((s) => d[s.key]));
  if (!data.length) return null;
  const { lo, hi, ticks } = niceScale(0, Math.max(...vals, 1));
  const band = (W - PAD.l - PAD.r) / data.length;
  const bw = Math.min(28, (band * 0.7) / series.length);
  const y = (v) => PAD.t + (1 - (v - lo) / (hi - lo || 1)) * (H - PAD.t - PAD.b);
  const cur = data[Math.min(sel, data.length - 1)];
  return (
    <figure className="chart" ref={ref}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ariaLabel} width={W} height={H}>
        {ticks.map((t) => (
          <g key={t}><line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} className={t === 0 ? 'grid zero' : 'grid'} />
            {!hidden && <text x={PAD.l + 2} y={y(t) - 4} className="tick">{short(t)}</text>}</g>
        ))}
        {data.map((d, i) => {
          const cx = PAD.l + band * (i + 0.5);
          return (
            <g key={i} onMouseEnter={() => setSel(i)} onClick={() => setSel(i)} className={i === sel ? 'bar-sel' : ''}>
              <rect x={cx - band / 2} y={0} width={band} height={H} fill="transparent" />
              {series.map((s, k) => {
                const v = d[s.key] || 0;
                const bx = cx - (bw * series.length) / 2 + k * bw;
                return <rect key={s.key} x={bx + 1} y={y(v)} width={bw - 2} height={Math.max(0, y(0) - y(v))} rx="2" fill={s.color} opacity={i === sel ? 1 : 0.75} />;
              })}
              <text x={cx} y={H - 6} className="tick xt" textAnchor="middle">{skip(data.length, i, W) ? '' : d.label}</text>
            </g>
          );
        })}
      </svg>
      <figcaption className="chart-read">
        <span className="muted">{cur.label}</span>
        {series.map((s) => <span key={s.key}><i style={{ background: s.color }} />{s.name} <b className="num">{hidden ? '●●●●' : won(cur[s.key] || 0)}원</b></span>)}
      </figcaption>
    </figure>
  );
}

/** 가로 막대 목록 (구성 비율, 수익률) */
export function HBarList({ rows, format = 'share', ariaLabel }) {
  const { hidden } = useApp();
  if (!rows.length) return null;
  const total = rows.reduce((s, r) => s + Math.max(0, r.value), 0) || 1;
  const maxAbs = Math.max(...rows.map((r) => Math.abs(format === 'rate' ? r.rate : r.value)), 0.0001);
  return (
    <ul className="hbars" aria-label={ariaLabel}>
      {rows.map((r) => {
        const v = format === 'rate' ? r.rate : r.value;
        const pctW = (Math.abs(v) / maxAbs) * 100;
        return (
          <li key={r.key || r.name}>
            <span className="hb-name">{r.color && <i className="dot" style={{ background: r.color }} />}<span>{r.name}{r.sub && <small className="muted"> {r.sub}</small>}</span></span>
            <span className={`hb-track ${format === 'rate' ? 'signed' : ''}`}>
              <span className={`hb-fill ${v < 0 ? 'neg' : ''}`} style={{ width: `${format === 'rate' ? pctW / 2 : pctW}%`, background: format === 'rate' ? undefined : r.color || 'var(--accent)' }} />
            </span>
            <span className="hb-val num">
              {format === 'rate'
                ? <span className={v < 0 ? 'over' : 'pos'}>{v > 0 ? '+' : ''}{(v * 100).toFixed(1)}%</span>
                : <>{Math.round((r.value / total) * 100)}% <small className="muted">{hidden ? '●●●●' : short(r.value)}</small></>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
