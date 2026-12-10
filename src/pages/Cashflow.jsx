// 수입·지출: 월별 요약 → 빠른 입력 → 날짜별 내역
import { useMemo, useState } from 'react';
import { useApp } from '../lib/store.jsx';
import { won } from '../lib/format.js';
import { TX_TYPES, MAIN_TYPES, monthSummary, expenseByCategory, monthEnd, ym as toYm } from '../lib/finance.js';
import { Icon, Money, Sheet, Bar } from '../components/ui.jsx';
import { WhoFilter, OwnerPicker, MonthNav, WonInput, useTransactions, useWho, today, fmtDay } from '../components/fin.jsx';


export default function Cashflow() {
  const { fin } = useApp();
  const { me, label } = useWho();
  const [ym, setYm] = useState(() => toYm(new Date()));
  const [who, setWho] = useState('all');
  const [editing, setEditing] = useState(null);
  const rows = useTransactions(`${ym}-01`, monthEnd(ym));
  const recent = useTransactions(null, null, { limit: 40 });
  const s = useMemo(() => monthSummary(rows || [], ym, who, me), [rows, ym, who, me]);
  const cats = useMemo(() => expenseByCategory(s.list, fin.txCats).slice(0, 5), [s.list, fin.txCats]);

  const byDate = useMemo(() => {
    const m = new Map();
    s.list.forEach((t) => { if (!m.has(t.occurred_on)) m.set(t.occurred_on, []); m.get(t.occurred_on).push(t); });
    return [...m.entries()];
  }, [s.list]);

  return (
    <div className="page cashflow">
      <MonthNav ym={ym} onChange={setYm} />
      <WhoFilter value={who} onChange={setWho} />

      <section className="summary" aria-label="이번 달 요약">
        <div className="stats">
          <Stat label="수입"><Money value={s.income} className="pos" /></Stat>
          <Stat label="지출"><Money value={s.expense} /></Stat>
          <Stat label="수입 − 지출"><Money value={Math.abs(s.diff)} sign={s.diff < 0 ? '-' : '+'} className={s.diff < 0 ? 'over' : 'accent'} /></Stat>
          <Stat label="저축·투자 납입"><Money value={s.savingInvest} /></Stat>
        </div>
        {s.loanPrincipal > 0 && <p className="muted small">대출 원금 상환 <Money value={s.loanPrincipal} /> 은 지출이 아니라 빚을 줄인 금액이라 따로 보여요.</p>}
        {cats.length > 0 && (
          <ul className="cat-bars" aria-label="카테고리별 지출">
            {cats.map((c) => (
              <li key={c.id}><span>{c.name}</span><Bar label={`${c.name} ${won(c.value)}원`} parts={[{ pct: (c.value / cats[0].value) * 100, color: 'var(--accent-mid)' }]} /><Money value={c.value} /></li>
            ))}
          </ul>
        )}
      </section>

      <QuickAdd recent={recent || []} onMore={(p) => setEditing(p)} />

      {rows == null ? <p className="empty">불러오는 중이에요…</p>
        : !s.list.length ? <p className="empty">이 달에 기록한 내역이 없어요. 위 칸에 금액을 넣어 첫 기록을 남겨 보세요.</p>
        : (
          <div className="groups">
            {byDate.map(([d, list]) => (
              <section key={d} className="room" aria-label={fmtDay(d)}>
                <div className="room-head"><h3>{fmtDay(d)}</h3></div>
                {list.map((t) => <TxRow key={t.id} t={t} label={label} onEdit={() => setEditing(t)} />)}
              </section>
            ))}
          </div>
        )}

      <TxSheet tx={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

const Stat = ({ label, children }) => <div className="stat"><span className="eyebrow">{label}</span><span className="v">{children}</span></div>;

// 금액 표시 부호: 수입·환불은 +, 지출·이자는 −, 이동은 기호 없이
function signOf(type, amount) {
  if (['income', 'refund'].includes(type)) return '+';
  if (['expense', 'interest'].includes(type)) return '−';
  if (type === 'valuation') return amount < 0 ? '−' : '+';
  return '';
}

function TxRow({ t, label, onEdit }) {
  const { fin } = useApp();
  const cat = fin.txCats.find((c) => c.id === t.category_id);
  const asset = (id) => fin.assets.find((a) => a.id === id)?.name;
  const liab = fin.liabilities.find((l) => l.id === t.liability_id)?.name;
  const flow = t.from_asset_id && t.to_asset_id ? `${asset(t.from_asset_id)} → ${asset(t.to_asset_id)}`
    : asset(t.from_asset_id) || asset(t.to_asset_id) || liab || '';
  const meta = [TX_TYPES[t.type].label === '지출' || TX_TYPES[t.type].label === '수입' ? cat?.name || '미분류' : TX_TYPES[t.type].label, flow, label(t.actor_id)].filter(Boolean).join(' · ');
  const sign = signOf(t.type, t.amount);
  return (
    <div className={`item tx ${t.type}`}>
      <button type="button" className="item-open" onClick={onEdit} aria-label={`${t.title} 수정`}>
        <span className={`tx-dot ${t.type}`} aria-hidden="true" />
        <span className="item-text">
          <b className="item-name">{t.title}</b>
          <span className="item-sub">{meta}{t.memo ? ` · ${t.memo}` : ''}</span>
        </span>
      </button>
      <div className="item-side"><Money value={Math.abs(t.amount)} sign={sign} className={`item-price amt-${sign === '+' ? 'in' : sign === '−' ? 'out' : 'move'}`} /></div>
    </div>
  );
}

// 빠른 입력: 금액 + 카테고리만 넣고 저장. 최근 거래를 눌러 그대로 복사할 수 있어요.
function QuickAdd({ recent, onMore }) {
  const { fin, actions } = useApp();
  const { me } = useWho();
  const [type, setType] = useState('expense');
  const [amount, setAmount] = useState('');
  const [cat, setCat] = useState('');
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const cats = fin.txCats.filter((c) => c.kind === (type === 'income' ? 'income' : 'expense'));
  const copies = useMemo(() => {
    const seen = new Set(); const out = [];
    for (const t of recent) {
      if (!['expense', 'income'].includes(t.type) || t.repayment_id) continue;
      const k = `${t.type}|${t.title}`;
      if (seen.has(k)) continue; seen.add(k); out.push(t);
      if (out.length >= 6) break;
    }
    return out;
  }, [recent]);

  async function submit(e) {
    e.preventDefault();
    if (!amount) return;
    const catObj = fin.txCats.find((c) => c.id === cat);
    setBusy(true);
    try {
      await actions.saveTx({ type, title: title.trim() || catObj?.name || TX_TYPES[type].label, amount, occurred_on: today(), category_id: cat || null, actor_id: me });
      setAmount(''); setTitle('');
    } catch { /* 토스트 */ }
    setBusy(false);
  }
  const copy = (t) => onMore({ type: t.type, title: t.title, amount: t.amount, category_id: t.category_id, actor_id: t.actor_id,
    from_asset_id: t.from_asset_id, to_asset_id: t.to_asset_id, payment_method: t.payment_method, memo: t.memo, occurred_on: today() });

  return (
    <section className="quick" aria-label="빠른 입력">
      <form onSubmit={submit} className="quick-form">
        <div className="seg compact" role="group" aria-label="유형">
          <button type="button" aria-pressed={type === 'expense'} onClick={() => { setType('expense'); setCat(''); }}>지출</button>
          <button type="button" aria-pressed={type === 'income'} onClick={() => { setType('income'); setCat(''); }}>수입</button>
        </div>
        <WonInput id="quick-amount" value={amount} onChange={setAmount} placeholder="금액" aria-label="금액(원)" />
        <select id="quick-cat" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="카테고리">
          <option value="">카테고리</option>
          {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <input id="quick-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="내용 (선택)" maxLength={100} aria-label="내용" />
        <button className="btn primary" disabled={busy || !amount}>기록</button>
      </form>
      <div className="quick-foot">
        {copies.length > 0 && <span className="muted small">최근 거래 복사</span>}
        {copies.map((t) => <button key={t.id} type="button" className="chip small-chip" onClick={() => copy(t)}>{t.title} <span className="num">{won(t.amount)}</span></button>)}
        <button type="button" className="link more-link" onClick={() => onMore({ occurred_on: today() })}><Icon name="plus" size={16} />이체·저축·투자 등 자세히 기록</button>
      </div>
    </section>
  );
}

function TxSheet({ tx, onClose }) {
  if (!tx) return null;
  return <TxForm key={tx.id || 'new' + JSON.stringify(tx)} tx={tx} onClose={onClose} />;
}

function TxForm({ tx, onClose }) {
  const { fin, actions, budget } = useApp();
  const { me } = useWho();
  const isNew = !tx.id;
  const locked = !!tx.repayment_id;
  const [f, setF] = useState(() => ({
    type: tx.type || 'expense', title: tx.title || '', amount: tx.amount != null ? Math.abs(tx.amount) : '', negative: tx.amount < 0,
    occurred_on: tx.occurred_on || today(), category_id: tx.category_id || '', actor_id: tx.id || 'actor_id' in tx ? tx.actor_id ?? null : me,
    from_asset_id: tx.from_asset_id || '', to_asset_id: tx.to_asset_id || '', liability_id: tx.liability_id || '',
    budget_item_id: tx.budget_item_id || '', refund_of: tx.refund_of || '', payment_method: tx.payment_method || '', memo: tx.memo || ''
  }));
  const [busy, setBusy] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const T = TX_TYPES[f.type];
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const assets = fin.assets.filter((a) => !a.archived || a.id === f.from_asset_id || a.id === f.to_asset_id);
  const cats = T.kind ? fin.txCats.filter((c) => c.kind === T.kind) : [];
  const fromLabel = { expense: '출금 계좌·결제수단', interest: '출금 계좌', loan_principal: '출금 계좌' }[f.type] || '출금 계좌';
  const toLabel = { income: '입금 계좌', refund: '환불받은 계좌', valuation: '평가액을 바꿀 자산', loan_draw: '대출금이 들어온 계좌' }[f.type] || '입금 계좌';
  const freeItems = budget.items.filter((i) => i.id === f.budget_item_id || i.status !== 'purchased');
  // 프로젝트가 둘 이상이면 어느 프로젝트 항목인지 앞에 붙여요
  const projOf = (i) => { if (budget.projects.length < 2) return ''; const c = budget.categories.find((x) => x.id === i.category_id); return budget.projects.find((p) => p.id === c?.project_id)?.name || ''; };

  async function submit(e) {
    e.preventDefault();
    if (locked) return onClose();
    setBusy(true);
    try {
      await actions.saveTx({
        ...(isNew ? {} : { id: tx.id }), type: f.type,
        title: f.title.trim() || (cats.find((c) => c.id === f.category_id)?.name) || T.label,
        amount: f.type === 'valuation' && f.negative ? -Number(f.amount) : Number(f.amount),
        occurred_on: f.occurred_on, category_id: T.kind ? f.category_id || null : null, actor_id: f.actor_id,
        from_asset_id: T.from ? f.from_asset_id || null : null, to_asset_id: T.to ? f.to_asset_id || null : null,
        liability_id: T.liability ? f.liability_id || null : null,
        budget_item_id: f.type === 'expense' ? f.budget_item_id || null : null,
        refund_of: f.type === 'refund' ? f.refund_of || null : null,
        payment_method: f.payment_method.trim(), memo: f.memo.trim()
      });
      onClose();
    } catch { /* 토스트 */ }
    setBusy(false);
  }

  // 컴포넌트가 아니라 함수로 그려야 고를 때 선택 칸이 다시 만들어지지 않아요
  const assetSelect = ({ id, label: l, value, k, required }) => (
    <label className="field">{l}{!required && <small className="muted"> (선택)</small>}
      <select id={id} value={value} required={required} onChange={set(k)}>
        <option value="">{required ? '골라 주세요' : '연결 안 함'}</option>
        {assets.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.type}</option>)}
      </select>
    </label>
  );

  return (
    <Sheet open title={isNew ? '내역 기록' : '내역 수정'} onClose={onClose}>
      {locked && <p className="note ok">대출 상환으로 만든 기록이에요. 고치거나 지우려면 자산 관리 › 부채 › 상환 기록에서 해 주세요.</p>}
      <form onSubmit={submit} className="form-grid">
        <fieldset className="field span2" disabled={locked}><legend>유형</legend>
          <div className="seg">
            {MAIN_TYPES.map((k) => <button key={k} type="button" aria-pressed={f.type === k} onClick={() => setF({ ...f, type: k, category_id: '' })}>{TX_TYPES[k].label}</button>)}
          </div>
          <select id="tx-type-more" value={MAIN_TYPES.includes(f.type) ? '' : f.type} onChange={(e) => e.target.value && setF({ ...f, type: e.target.value, category_id: '' })} aria-label="다른 거래 유형">
            <option value="">다른 유형: 저축, 투자, 대출, 환불, 평가액 조정…</option>
            {Object.entries(TX_TYPES).filter(([k]) => !MAIN_TYPES.includes(k)).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </fieldset>
        <fieldset className="span2 tx-fields" disabled={locked}>
          <div className="form-grid">
            <label className="field span2">내용<input id="tx-title" maxLength={100} value={f.title} onChange={set('title')} placeholder={T.label === '지출' ? '예: 마트 장보기' : '예: 11월 월급'} /></label>
            <label className="field">금액 (원)<WonInput id="tx-amount" value={f.amount} onChange={(v) => setF({ ...f, amount: v })} required /></label>
            <label className="field">날짜<input id="tx-date" type="date" required value={f.occurred_on} onChange={set('occurred_on')} /></label>
            {f.type === 'valuation' && (
              <fieldset className="field span2"><legend>방향</legend>
                <div className="seg"><button type="button" aria-pressed={!f.negative} onClick={() => setF({ ...f, negative: false })}>평가액 올림 (+)</button><button type="button" aria-pressed={f.negative} onClick={() => setF({ ...f, negative: true })}>평가액 내림 (−)</button></div>
              </fieldset>
            )}
            {T.kind && (
              <label className="field">카테고리<select id="tx-cat" value={f.category_id} onChange={set('category_id')}>
                <option value="">미분류</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select></label>
            )}
            {T.from && assetSelect({ id: 'tx-from', label: fromLabel, value: f.from_asset_id, k: 'from_asset_id', required: T.needBoth })}
            {T.to && assetSelect({ id: 'tx-to', label: toLabel, value: f.to_asset_id, k: 'to_asset_id', required: T.needBoth || T.needTo })}
            {T.liability && (
              <label className="field">대출{!T.needLiability && <small className="muted"> (선택)</small>}
                <select id="tx-liab" value={f.liability_id} required={T.needLiability} onChange={set('liability_id')}>
                  <option value="">{T.needLiability ? '골라 주세요' : '연결 안 함'}</option>
                  {fin.liabilities.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select></label>
            )}
            {f.type === 'expense' && (
              <label className="field span2">신혼집 예산 항목 연결 <small className="muted">(선택 · 연결하면 그 항목이 구매 완료가 돼요)</small>
                <select id="tx-item" value={f.budget_item_id} onChange={set('budget_item_id')}>
                  <option value="">연결 안 함</option>
                  {freeItems.map((i) => <option key={i.id} value={i.id}>{projOf(i) ? `[${projOf(i)}] ` : ''}{i.name.slice(0, 40)} · {won(i.unit_price * i.quantity)}원</option>)}
                </select></label>
            )}
            {['transfer', 'saving', 'invest_buy', 'invest_sell', 'loan_draw', 'loan_principal', 'valuation'].includes(f.type) && (
              <p className="note ok span2">{{
                transfer: '계좌 간 이체는 수입·지출에 넣지 않아요.', saving: '저축은 자산끼리 옮긴 거라 지출이 아니에요. ‘저축·투자 납입’에 보여요.',
                invest_buy: '투자 매수는 자산끼리 옮긴 거라 지출이 아니에요. 투자 원금이 늘어요.', invest_sell: '투자 매도 금액은 수입이 아니에요. 원금은 판 비율만큼 줄어요.',
                loan_draw: '대출로 받은 돈은 수입이 아니에요. 부채가 그만큼 늘어요.', loan_principal: '원금 상환은 지출이 아니에요. 부채가 줄어요. 이자는 ‘이자 납부’로 따로 기록해 주세요.',
                valuation: '평가액 조정은 실제 현금 수입·지출이 아니에요.'
              }[f.type]}</p>
            )}
            <OwnerPicker value={f.actor_id} onChange={(v) => setF({ ...f, actor_id: v })} legend="거래자" />
            <label className="field">결제수단 (선택)<input id="tx-pay" maxLength={30} value={f.payment_method} onChange={set('payment_method')} placeholder="예: 신용카드, 계좌이체" /></label>
            <label className="field">메모 (선택)<input id="tx-memo" maxLength={500} value={f.memo} onChange={set('memo')} /></label>
          </div>
        </fieldset>
        <div className="form-actions span2">
          {!isNew && !locked && (confirmDel
            ? <span className="del-confirm"><button type="button" className="btn danger" onClick={() => actions.deleteTx(tx.id).then(onClose).catch(() => {})}>정말 삭제</button><button type="button" className="text-btn" onClick={() => setConfirmDel(false)}>취소</button></span>
            : <button type="button" className="text-btn danger-quiet" onClick={() => setConfirmDel(true)}>삭제</button>)}
          <span className="grow" />
          <button type="button" className="btn ghost" onClick={onClose}>{locked ? '닫기' : '취소'}</button>
          {!locked && <button className="btn primary" disabled={busy || !f.amount}>{busy ? '저장 중…' : isNew ? '기록' : '저장'}</button>}
        </div>
      </form>
    </Sheet>
  );
}
