// 자산 관리: 자산 / 부채 탭. 총자산·총부채·순자산, 자산 구성, 투자 종목, 상환 예정표와 실제 상환 기록
import { useMemo, useState } from 'react';
import { useApp } from '../lib/store.jsx';
import { won } from '../lib/format.js';
import {
  ASSET_TYPES, INVEST_TYPES, SAVING_TYPES, LIABILITY_TYPES, REPAY_METHODS, GRAMS_PER_DON,
  netWorth, assetValue, holdingValue, isStale, loanSchedule, ownedBy, groupOf
} from '../lib/finance.js';
import { Icon, Money, Sheet, Bar, pct } from '../components/ui.jsx';
import { WhoFilter, OwnerPicker, WonInput, useWho, today, fmtMD } from '../components/fin.jsx';
import Analysis from './Analysis.jsx';
import Goals from './Goals.jsx';

const GROUP_COLORS = ['var(--accent)', '#8B7CF6', '#F59E0B', '#94A3B8'];
const TAB_KEY = 'woorijip.assetsTab';
const TABS = [['asset', '자산'], ['debt', '부채'], ['analysis', '분석'], ['goals', '목표']];
const readTab = () => {
  const h = typeof location !== 'undefined' ? location.hash.slice(1) : '';
  if (TABS.some(([k]) => k === h)) return h;
  try { const v = localStorage.getItem(TAB_KEY); return TABS.some(([k]) => k === v) ? v : 'asset'; } catch { return 'asset'; }
};

export default function Assets() {
  const { fin } = useApp();
  const { me, label } = useWho();
  const [tab, setTabState] = useState(readTab);
  const [who, setWho] = useState('all');
  const [showArchived, setShowArchived] = useState(false);
  const [editAsset, setEditAsset] = useState(null);
  const [editLiab, setEditLiab] = useState(null);
  const setTab = (t) => { setTabState(t); try { localStorage.setItem(TAB_KEY, t); } catch { /* 괜찮아요 */ } try { history.replaceState(null, '', `#${t}`); } catch { /* 괜찮아요 */ } };
  const nw = useMemo(() => netWorth(fin.assets, fin.holdings, fin.liabilities, who, me), [fin, who, me]);

  if (!fin.loaded) return <div className="page"><p className="empty">자산을 불러오는 중이에요…</p></div>;
  const assets = fin.assets.filter((a) => (showArchived || !a.archived) && ownedBy(a, who, me));
  const liabs = fin.liabilities.filter((l) => (showArchived || !l.archived) && ownedBy(l, who, me));
  const archivedCount = (tab === 'asset' ? fin.assets : fin.liabilities).filter((x) => x.archived).length;

  return (
    <div className="page assets">
      <section className="summary" aria-label="자산 요약">
        <div className="stats">
          <div className="stat"><span className="eyebrow">총자산</span><span className="v"><Money value={nw.totalAssets} /></span></div>
          <div className="stat"><span className="eyebrow">총부채</span><span className="v"><Money value={nw.totalDebt} /></span></div>
          <div className="stat"><span className="eyebrow">순자산</span><span className="v"><Money value={Math.abs(nw.net)} sign={nw.net < 0 ? '-' : ''} className={nw.net < 0 ? 'over' : 'accent'} /></span></div>
          <div className="stat"><span className="eyebrow">투자 평가손익</span><span className="v">
            {nw.investRate == null ? <span className="muted small">투자 자산 없음</span>
              : <><Money value={Math.abs(nw.investGain)} sign={nw.investGain < 0 ? '-' : '+'} className={nw.investGain < 0 ? 'over' : 'pos'} /> <small className="muted">{pct(nw.investRate)}</small></>}
          </span></div>
        </div>
        {nw.totalAssets > 0 && <>
          <Bar label="자산 구성" parts={nw.byGroup.map((g, i) => ({ pct: (g.value / nw.totalAssets) * 100, color: GROUP_COLORS[i] }))} />
          <div className="legend">{nw.byGroup.filter((g) => g.value > 0).map((g) => (
            <span key={g.group}><i style={{ background: GROUP_COLORS[nw.byGroup.indexOf(g)] }} />{g.group} {pct(g.value / nw.totalAssets)}</span>
          ))}</div>
        </>}
        <p className="muted small">공동 자산은 한 번만 더하고, 지분을 정한 자산은 지분만큼만 더해요. 추이와 전월 대비는 ‘분석’ 탭에서 볼 수 있어요.</p>
      </section>

      <div className="seg tabs4" role="tablist" aria-label="자산 관리 보기">
        {TABS.map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
            {l}{k === 'asset' ? ` ${fin.assets.filter((a) => !a.archived).length}` : k === 'debt' ? ` ${fin.liabilities.filter((x) => !x.archived).length}` : k === 'goals' && fin.goals.length ? ` ${fin.goals.filter((g) => !g.archived).length}` : ''}
          </button>
        ))}
      </div>
      {tab === 'analysis' && <Analysis />}
      {tab === 'goals' && <Goals />}
      {(tab === 'asset' || tab === 'debt') && (
        <div className="toolbar">
          <WhoFilter value={who} onChange={setWho} />
          <button type="button" className="btn primary" onClick={() => (tab === 'asset' ? setEditAsset({}) : setEditLiab({}))}><Icon name="plus" size={18} />{tab === 'asset' ? '자산 추가' : '부채 추가'}</button>
        </div>
      )}

      {tab === 'asset' && (
        !assets.length ? <p className="empty">등록한 자산이 없어요. <b>자산 추가</b>로 통장, 적금, 주식 계좌 등을 등록해 보세요.</p> : (
          <div className="groups">
            {ASSET_TYPES.map((g) => {
              const list = assets.filter((a) => g.types.includes(a.type));
              if (!list.length) return null;
              const total = list.filter((a) => !a.archived).reduce((s, a) => s + assetValue(a, fin.holdings).share, 0);
              return (
                <section key={g.group} className="room" aria-label={g.group}>
                  <div className="room-head"><h3>{g.group} <small>{list.length}</small></h3><Money value={total} /></div>
                  {list.map((a) => <AssetRow key={a.id} a={a} label={label} onEdit={() => setEditAsset(a)} />)}
                </section>
              );
            })}
          </div>
        )
      )}
      {tab === 'debt' && (
        !liabs.length ? <p className="empty">등록한 부채가 없어요. 대출이 있다면 <b>부채 추가</b>로 등록하고 상환을 기록해 보세요.</p> : (
          <div className="room">
            {liabs.map((l) => <LiabRow key={l.id} l={l} label={label} onEdit={() => setEditLiab(l)} />)}
          </div>
        )
      )}
      {(tab === 'asset' || tab === 'debt') && archivedCount > 0 && <button type="button" className="link" onClick={() => setShowArchived(!showArchived)}>{showArchived ? '보관한 항목 숨기기' : `보관한 항목 ${archivedCount}개 보기`}</button>}

      {editAsset && <AssetForm key={editAsset.id || 'new'} asset={editAsset} onClose={() => setEditAsset(null)} />}
      {editLiab && <LiabForm key={editLiab.id || 'new'} liab={editLiab} onClose={() => setEditLiab(null)} />}
    </div>
  );
}

function AssetRow({ a, label, onEdit }) {
  const { fin } = useApp();
  const v = assetValue(a, fin.holdings);
  const stale = !a.archived && (INVEST_TYPES.includes(a.type) || ['금', '부동산'].includes(a.type)) && isStale(a.valued_on);
  const meta = [a.type, a.institution, label(a.owner_id), Number(a.share_pct) < 100 && `지분 ${Number(a.share_pct)}%`].filter(Boolean).join(' · ');
  return (
    <div className={`item ${a.archived ? 'archived' : ''}`}>
      <button type="button" className="item-open" onClick={onEdit} aria-label={`${a.name} 수정`}>
        <span className="item-text">
          <b className="item-name">{a.name}{a.archived && <em className="tag muted-tag">보관</em>}{stale && <em className="tag warn-tag">평가 오래됨</em>}</b>
          <span className="item-sub">{meta}</span>
        </span>
      </button>
      <div className="item-side">
        <Money value={v.share} className="item-price" />
        {v.rate != null && <span className={`num small ${v.gain < 0 ? 'over' : 'pos'}`}>{v.gain < 0 ? '' : '+'}{pct(v.rate)}</span>}
      </div>
    </div>
  );
}

function LiabRow({ l, label, onEdit }) {
  const next = loanSchedule(l, 1)[0];
  const meta = [l.type, l.lender, label(l.owner_id), `${Number(l.rate)}% ${l.rate_type}`].filter(Boolean).join(' · ');
  const paid = Number(l.original_amount) ? 1 - Number(l.remaining_principal) / Number(l.original_amount) : null;
  return (
    <div className={`item ${l.archived ? 'archived' : ''}`}>
      <button type="button" className="item-open" onClick={onEdit} aria-label={`${l.name} 열기`}>
        <span className="item-text">
          <b className="item-name">{l.name}{l.archived && <em className="tag muted-tag">보관</em>}</b>
          <span className="item-sub">{meta}</span>
          {next && <span className="item-sub">다음 예정 {fmtMD(next.date)} · <Money value={next.payment} /></span>}
          {paid != null && <span className="mini-bar"><Bar label={`${pct(paid)} 갚음`} parts={[{ pct: paid * 100, color: 'var(--accent)' }]} /><small>{pct(paid)} 갚음</small></span>}
        </span>
      </button>
      <div className="item-side"><Money value={l.remaining_principal} className="item-price" /><span className="muted small">남은 원금</span></div>
    </div>
  );
}

// ---------------- 자산 등록·수정 ----------------
function AssetForm({ asset, onClose }) {
  const { fin, actions } = useApp();
  const { me } = useWho();
  const isNew = !asset.id;
  const [f, setF] = useState(() => ({
    name: asset.name || '', type: asset.type || '입출금통장', institution: asset.institution || '', owner_id: isNew ? me : asset.owner_id,
    share_pct: asset.share_pct != null ? Number(asset.share_pct) : 100, current_value: asset.current_value != null ? Number(asset.current_value) : '',
    principal: asset.principal != null ? Number(asset.principal) : '', valued_on: asset.valued_on || today(),
    monthly_payment: asset.monthly_payment ?? '', payment_day: asset.payment_day ?? '', opened_on: asset.opened_on || '', matures_on: asset.matures_on || '',
    quantity: asset.quantity ?? '', unit: asset.unit || 'g', unit_price: asset.unit_price ?? '',
    purchase_price: asset.purchase_price ?? '', purchase_on: asset.purchase_on || '', liability_id: asset.liability_id || '',
    memo: asset.memo || '', archived: !!asset.archived
  }));
  const [busy, setBusy] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const isInvest = INVEST_TYPES.includes(f.type);
  const isGold = f.type === '금';
  const isEstate = f.type === '부동산';
  const hasMaturity = [...SAVING_TYPES, '보험 해약환급금', '임차보증금'].includes(f.type);
  const hasMonthly = ['적금', '청약통장', 'ISA', '연금저축', 'IRP'].includes(f.type);
  const goldValue = isGold && f.quantity !== '' && f.unit_price !== '' ? Math.round(Number(f.quantity) * Number(f.unit_price)) : null;
  const holdings = fin.holdings.filter((h) => h.asset_id === asset.id);
  const valueChanged = !isNew && Number(f.current_value || 0) !== Number(asset.current_value);
  const numOrNull = (v) => (v === '' || v == null ? null : Number(v));

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    const cv = isGold && goldValue != null ? goldValue : Number(f.current_value || 0);
    try {
      await actions.saveRow('assets', {
        ...(isNew ? {} : { id: asset.id }), name: f.name.trim(), type: f.type, institution: f.institution.trim(), owner_id: f.owner_id,
        share_pct: Number(f.share_pct) || 100, current_value: cv, principal: Number(f.principal || 0),
        ...(isNew ? { initial_amount: cv } : {}),
        valued_on: valueChanged || isNew || (isGold && goldValue != null) ? today() : f.valued_on,
        monthly_payment: hasMonthly ? numOrNull(f.monthly_payment) : null, payment_day: hasMonthly ? numOrNull(f.payment_day) : null,
        opened_on: f.opened_on || null, matures_on: hasMaturity ? f.matures_on || null : null,
        quantity: isGold ? numOrNull(f.quantity) : null, unit: isGold ? f.unit : null, unit_price: isGold ? numOrNull(f.unit_price) : null,
        purchase_price: isEstate ? numOrNull(f.purchase_price) : null, purchase_on: isEstate ? f.purchase_on || null : null,
        liability_id: isEstate ? f.liability_id || null : null, memo: f.memo.trim(), archived: f.archived
      }, isNew ? '자산을 추가했어요' : '저장했어요');
      onClose();
    } catch { /* 토스트 */ }
    setBusy(false);
  }

  return (
    <Sheet open title={isNew ? '자산 추가' : '자산 수정'} onClose={onClose}>
      <form onSubmit={submit} className="form-grid">
        <label className="field">자산 유형
          <select id="asset-type" value={f.type} onChange={set('type')} disabled={!isNew && holdings.length > 0}>
            {ASSET_TYPES.map((g) => <optgroup key={g.group} label={g.group}>{g.types.map((t) => <option key={t}>{t}</option>)}</optgroup>)}
          </select></label>
        <label className="field">자산명<input id="asset-name" required maxLength={60} value={f.name} onChange={set('name')} placeholder={isEstate ? '예: 우리집 아파트' : '예: 생활비 통장'} /></label>
        <label className="field">금융기관·거래처 (선택)<input id="asset-inst" maxLength={60} value={f.institution} onChange={set('institution')} placeholder="예: 국민은행" /></label>
        <label className="field">소유 지분 (%)<input id="asset-share" type="number" min="1" max="100" step="0.01" className="num" value={f.share_pct} onChange={set('share_pct')} /></label>
        <OwnerPicker value={f.owner_id} onChange={(v) => setF({ ...f, owner_id: v })} />

        {isGold ? (<>
          <label className="field">보유 중량<input id="gold-qty" type="number" min="0" step="0.001" className="num" value={f.quantity} onChange={set('quantity')} /></label>
          <label className="field">단위<select id="gold-unit" value={f.unit} onChange={set('unit')}><option value="g">g</option><option value="돈">돈 (3.75g)</option></select></label>
          <label className="field">현재 평가 단가 ({f.unit}당, 원)<WonInput id="gold-price" value={f.unit_price} onChange={(v) => setF({ ...f, unit_price: v })} /></label>
          <label className="field">매입 금액 (원)<WonInput id="gold-cost" value={f.principal} onChange={(v) => setF({ ...f, principal: v })} /></label>
          {f.quantity !== '' && <p className="muted small span2">{f.unit === '돈' ? `${f.quantity}돈 = ${(Number(f.quantity) * GRAMS_PER_DON).toFixed(2)}g` : `${f.quantity}g = ${(Number(f.quantity) / GRAMS_PER_DON).toFixed(2)}돈`}
            {goldValue != null && <> · 현재 평가액 <b className="num">{won(goldValue)}원</b>{f.principal !== '' && <> · 평가손익 <b className="num">{won(goldValue - Number(f.principal))}원</b></>}</>}</p>}
        </>) : (<>
          <label className="field">{isInvest ? '예수금·현금 (원)' : '현재 평가액·잔액 (원)'}<WonInput id="asset-value" value={f.current_value} onChange={(v) => setF({ ...f, current_value: v })} /></label>
          <label className="field">{isEstate ? '평가 기준일' : '평가 기준일'}<input id="asset-valued" type="date" value={valueChanged ? today() : f.valued_on} onChange={set('valued_on')} /></label>
          {(isInvest || isEstate || f.type === '기타 자산') && !holdings.length && (
            <label className="field">{isEstate ? '취득 원가 (원, 선택)' : '투자 원금 (원)'}<WonInput id="asset-principal" value={f.principal} onChange={(v) => setF({ ...f, principal: v })} /></label>
          )}
        </>)}
        {isInvest && <p className="muted small span2">주식·ETF·코인은 저장한 뒤 이 창에서 <b>종목</b>을 추가하면, 보유 수량 × 현재 단가로 평가액이 자동 계산돼요. 계좌 금액과 종목 금액은 겹쳐서 더하지 않아요.</p>}

        {isEstate && (<>
          <label className="field">매입 가격 (원)<WonInput id="estate-price" value={f.purchase_price} onChange={(v) => setF({ ...f, purchase_price: v })} /></label>
          <label className="field">매입일<input id="estate-date" type="date" value={f.purchase_on} onChange={set('purchase_on')} /></label>
          <label className="field span2">연결된 대출 (선택)<select id="estate-loan" value={f.liability_id} onChange={set('liability_id')}>
            <option value="">없음</option>{fin.liabilities.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select></label>
        </>)}
        {hasMonthly && (<>
          <label className="field">월 납입액 (원)<WonInput id="asset-monthly" value={f.monthly_payment} onChange={(v) => setF({ ...f, monthly_payment: v })} /></label>
          <label className="field">납입일 (매달)<input id="asset-payday" type="number" min="1" max="31" className="num" value={f.payment_day} onChange={set('payment_day')} placeholder="예: 25" /></label>
        </>)}
        {hasMaturity && (<>
          <label className="field">가입일<input id="asset-open" type="date" value={f.opened_on} onChange={set('opened_on')} /></label>
          <label className="field">만기일<input id="asset-mature" type="date" value={f.matures_on} onChange={set('matures_on')} /></label>
        </>)}
        <label className="field span2">메모 (선택)<input id="asset-memo" maxLength={500} value={f.memo} onChange={set('memo')} /></label>
        {!isNew && <label className="check span2"><input id="asset-archived" type="checkbox" checked={f.archived} onChange={(e) => setF({ ...f, archived: e.target.checked })} /> 보관하기 (합계에서 빼고 목록에서 숨겨요. 거래 기록은 남아요)</label>}

        {!isNew && isInvest && <Holdings asset={asset} holdings={holdings} />}

        <div className="form-actions span2">
          {!isNew && (confirmDel
            ? <span className="del-confirm"><button type="button" className="btn danger" onClick={() => actions.deleteRow('assets', asset.id, '자산을 삭제했어요').then(onClose).catch(() => setConfirmDel(false))}>정말 삭제</button><button type="button" className="text-btn" onClick={() => setConfirmDel(false)}>취소</button></span>
            : <button type="button" className="text-btn danger-quiet" onClick={() => setConfirmDel(true)}>삭제</button>)}
          <span className="grow" />
          <button type="button" className="btn ghost" onClick={onClose}>취소</button>
          <button className="btn primary" disabled={busy}>{busy ? '저장 중…' : isNew ? '추가' : '저장'}</button>
        </div>
      </form>
    </Sheet>
  );
}

// 투자 계좌 안의 종목
function Holdings({ asset, holdings }) {
  const { actions } = useApp();
  const [edit, setEdit] = useState(null);
  return (
    <section className="span2 sub-sec" aria-label="종목">
      <div className="sub-head"><h3>종목 {holdings.length}</h3><button type="button" className="link" onClick={() => setEdit({})}><Icon name="plus" size={16} />종목 추가</button></div>
      {holdings.map((h) => {
        const v = holdingValue(h);
        return (
          <button type="button" key={h.id} className="holding" onClick={() => setEdit(h)}>
            <span className="item-text"><b>{h.name}{h.code && <small className="muted"> {h.code}</small>}{isStale(h.valued_on) && <em className="tag warn-tag">평가 오래됨</em>}</b>
              <span className="item-sub">{Number(h.quantity)}주 · 평균 {won(h.avg_price)} → 현재 {won(h.current_price)} {h.currency}{h.currency !== 'KRW' && ` · 환율 ${Number(h.fx_rate)}`}</span></span>
            <span className="item-side"><Money value={v.value} className="item-price" />{v.rate != null && <span className={`num small ${v.gain < 0 ? 'over' : 'pos'}`}>{v.gain < 0 ? '' : '+'}{won(v.gain)}원 ({pct(v.rate)})</span>}</span>
          </button>
        );
      })}
      {edit && <HoldingForm key={edit.id || 'new'} asset={asset} h={edit} onDone={() => setEdit(null)} actions={actions} />}
    </section>
  );
}

function HoldingForm({ asset, h, onDone, actions }) {
  const [f, setF] = useState(() => ({ name: h.name || '', code: h.code || '', quantity: h.quantity ?? '', avg_price: h.avg_price ?? '', current_price: h.current_price ?? '', currency: h.currency || 'KRW', fx_rate: h.fx_rate ?? 1 }));
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    if (!f.name.trim()) return;
    try {
      await actions.saveRow('asset_holdings', { ...(h.id ? { id: h.id } : { asset_id: asset.id }), name: f.name.trim(), code: f.code.trim(),
        quantity: Number(f.quantity) || 0, avg_price: Number(f.avg_price) || 0, current_price: Number(f.current_price) || 0,
        currency: f.currency.toUpperCase().slice(0, 3) || 'KRW', fx_rate: f.currency === 'KRW' ? 1 : Number(f.fx_rate) || 1, valued_on: today() }, '종목을 저장했어요');
      onDone();
    } catch { /* 토스트 */ }
  };
  return (
    <div className="holding-form form-grid" role="group" aria-label="종목 입력">
      <label className="field">종목명<input id="h-name" maxLength={60} value={f.name} onChange={set('name')} placeholder="예: KODEX 200" /></label>
      <label className="field">종목 코드 (선택)<input id="h-code" maxLength={20} value={f.code} onChange={set('code')} placeholder="예: 069500" /></label>
      <label className="field">보유 수량<input id="h-qty" type="number" min="0" step="any" className="num" value={f.quantity} onChange={set('quantity')} /></label>
      <label className="field">거래 통화<select id="h-cur" value={f.currency} onChange={set('currency')}><option>KRW</option><option>USD</option><option>JPY</option><option>EUR</option><option>CNY</option></select></label>
      <label className="field">평균 매입 단가<input id="h-avg" type="number" min="0" step="any" className="num" value={f.avg_price} onChange={set('avg_price')} /></label>
      <label className="field">현재 단가<input id="h-cur-price" type="number" min="0" step="any" className="num" value={f.current_price} onChange={set('current_price')} /></label>
      {f.currency !== 'KRW' && <label className="field">적용 환율 (1{f.currency} = ?원)<input id="h-fx" type="number" min="0" step="any" className="num" value={f.fx_rate} onChange={set('fx_rate')} /></label>}
      <p className="muted small span2">시세는 자동으로 가져오지 않아요. 증권 앱에서 현재 단가를 보고 직접 넣어 주세요.</p>
      <div className="form-actions span2">
        {h.id && <button type="button" className="text-btn danger-quiet" onClick={() => actions.deleteRow('asset_holdings', h.id, '종목을 지웠어요').then(onDone).catch(() => {})}>종목 삭제</button>}
        <span className="grow" />
        <button type="button" className="btn ghost" onClick={onDone}>취소</button>
        <button type="button" className="btn primary" onClick={save}>종목 저장</button>
      </div>
    </div>
  );
}

// ---------------- 부채 등록·수정 + 상환 ----------------
function LiabForm({ liab, onClose }) {
  const { fin, actions } = useApp();
  const { me, label } = useWho();
  const isNew = !liab.id;
  const [view, setView] = useState('info');
  const [f, setF] = useState(() => ({
    name: liab.name || '', type: liab.type || '전세자금대출', lender: liab.lender || '', owner_id: isNew ? me : liab.owner_id,
    original_amount: liab.original_amount != null ? Number(liab.original_amount) : '', remaining_principal: liab.remaining_principal != null ? Number(liab.remaining_principal) : '',
    rate: liab.rate != null ? Number(liab.rate) : '', rate_type: liab.rate_type || '고정', repay_method: liab.repay_method || '원리금균등',
    term_months: liab.term_months ?? '', start_on: liab.start_on || '', matures_on: liab.matures_on || '', monthly_payment: liab.monthly_payment ?? '',
    pay_day: liab.pay_day ?? '', memo: liab.memo || '', archived: !!liab.archived
  }));
  const [busy, setBusy] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const numOrNull = (v) => (v === '' || v == null ? null : Number(v));
  const live = fin.liabilities.find((l) => l.id === liab.id) || liab;
  const sched = useMemo(() => (isNew ? [] : loanSchedule(live, 36)), [live, isNew]);
  const reps = fin.repayments.filter((r) => r.liability_id === liab.id);

  async function submit(e) {
    e.preventDefault(); setBusy(true);
    try {
      await actions.saveRow('liabilities', {
        ...(isNew ? {} : { id: liab.id }), name: f.name.trim(), type: f.type, lender: f.lender.trim(), owner_id: f.owner_id,
        original_amount: Number(f.original_amount || 0), remaining_principal: f.remaining_principal === '' ? Number(f.original_amount || 0) : Number(f.remaining_principal),
        rate: Number(f.rate || 0), rate_type: f.rate_type, repay_method: f.repay_method, term_months: numOrNull(f.term_months),
        start_on: f.start_on || null, matures_on: f.matures_on || null, monthly_payment: f.repay_method === '직접 입력' ? numOrNull(f.monthly_payment) : null,
        pay_day: numOrNull(f.pay_day), memo: f.memo.trim(), archived: f.archived
      }, isNew ? '부채를 추가했어요' : '저장했어요');
      onClose();
    } catch { /* 토스트 */ }
    setBusy(false);
  }

  return (
    <Sheet open title={isNew ? '부채 추가' : liab.name} onClose={onClose}>
      {!isNew && (
        <div className="seg compact sheet-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={view === 'info'} onClick={() => setView('info')}>정보</button>
          <button type="button" role="tab" aria-selected={view === 'plan'} onClick={() => setView('plan')}>상환 예정</button>
          <button type="button" role="tab" aria-selected={view === 'paid'} onClick={() => setView('paid')}>상환 기록 {reps.length}</button>
        </div>
      )}
      {view === 'info' && (
        <form onSubmit={submit} className="form-grid">
          <label className="field">부채 유형<select id="liab-type" value={f.type} onChange={set('type')}>{LIABILITY_TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
          <label className="field">대출명<input id="liab-name" required maxLength={60} value={f.name} onChange={set('name')} placeholder="예: 버팀목 전세대출" /></label>
          <label className="field">대출기관·채권자<input id="liab-lender" maxLength={60} value={f.lender} onChange={set('lender')} placeholder="예: 우리은행, 부모님" /></label>
          <label className="field">금리 (연 %)<input id="liab-rate" type="number" min="0" max="99" step="0.001" className="num" value={f.rate} onChange={set('rate')} /></label>
          <OwnerPicker value={f.owner_id} onChange={(v) => setF({ ...f, owner_id: v })} legend="명의" />
          <label className="field">최초 대출 금액 (원)<WonInput id="liab-orig" value={f.original_amount} onChange={(v) => setF({ ...f, original_amount: v })} required /></label>
          <label className="field">현재 남은 원금 (원)<WonInput id="liab-remain" value={f.remaining_principal} onChange={(v) => setF({ ...f, remaining_principal: v })} placeholder="비우면 최초 금액" /></label>
          <label className="field">금리 유형<select id="liab-rtype" value={f.rate_type} onChange={set('rate_type')}><option>고정</option><option>변동</option></select></label>
          <label className="field">상환 방식<select id="liab-method" value={f.repay_method} onChange={set('repay_method')}>{REPAY_METHODS.map((m) => <option key={m}>{m}</option>)}</select></label>
          <label className="field">대출 시작일<input id="liab-start" type="date" value={f.start_on} onChange={set('start_on')} /></label>
          <label className="field">만기일<input id="liab-end" type="date" value={f.matures_on} onChange={set('matures_on')} /></label>
          <label className="field">상환 기간 (개월)<input id="liab-term" type="number" min="1" max="600" className="num" value={f.term_months} onChange={set('term_months')} /></label>
          <label className="field">월 상환일<input id="liab-payday" type="number" min="1" max="31" className="num" value={f.pay_day} onChange={set('pay_day')} placeholder="예: 25" /></label>
          {f.repay_method === '직접 입력' && <label className="field span2">월 상환 예정 금액 (원)<WonInput id="liab-monthly" value={f.monthly_payment} onChange={(v) => setF({ ...f, monthly_payment: v })} /></label>}
          <label className="field span2">메모 (선택)<input id="liab-memo" maxLength={500} value={f.memo} onChange={set('memo')} /></label>
          {!isNew && <label className="check span2"><input id="liab-archived" type="checkbox" checked={f.archived} onChange={(e) => setF({ ...f, archived: e.target.checked })} /> 보관하기 (다 갚은 대출은 보관하면 합계에서 빠져요)</label>}
          <div className="form-actions span2">
            {!isNew && (confirmDel
              ? <span className="del-confirm"><button type="button" className="btn danger" onClick={() => actions.deleteRow('liabilities', liab.id, '부채를 삭제했어요').then(onClose).catch(() => setConfirmDel(false))}>정말 삭제</button><button type="button" className="text-btn" onClick={() => setConfirmDel(false)}>취소</button></span>
              : <button type="button" className="text-btn danger-quiet" onClick={() => setConfirmDel(true)}>삭제</button>)}
            <span className="grow" />
            <button type="button" className="btn ghost" onClick={onClose}>취소</button>
            <button className="btn primary" disabled={busy}>{busy ? '저장 중…' : isNew ? '추가' : '저장'}</button>
          </div>
        </form>
      )}
      {view === 'plan' && (
        <div className="stack">
          <p className="muted small">{live.repay_method} · 연 {Number(live.rate)}% 기준으로 계산한 <b>예정</b>이에요. 실제로 낸 금액은 ‘상환 기록’에 따로 남겨 주세요.</p>
          {!sched.length ? <p className="empty">만기일 또는 상환 기간을 넣으면 예정표가 보여요.</p> : (
            <div className="table-wrap"><table className="sched">
              <thead><tr><th>회차</th><th>예정일</th><th>원금</th><th>이자</th><th>합계</th><th>남은 원금</th></tr></thead>
              <tbody>{sched.map((r) => <tr key={r.no}><td>{r.no}</td><td>{fmtMD(r.date)}</td><td className="num">{won(r.principal)}</td><td className="num">{won(r.interest)}</td><td className="num"><b>{won(r.payment)}</b></td><td className="num">{won(r.balance)}</td></tr>)}</tbody>
            </table></div>
          )}
        </div>
      )}
      {view === 'paid' && <Repayments liab={live} next={sched[0]} reps={reps} label={label} />}
    </Sheet>
  );
}

function Repayments({ liab, next, reps, label }) {
  const { fin, actions } = useApp();
  const { me } = useWho();
  const [f, setF] = useState({ paid_on: today(), principal: next?.principal ?? '', interest: next?.interest ?? '', from: '', memo: '' });
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState(null);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      await actions.recordPayment({ p_liability: liab.id, p_paid_on: f.paid_on, p_principal: Number(f.principal || 0), p_interest: Number(f.interest || 0),
        p_from_asset: f.from || null, p_actor: me, p_memo: f.memo.trim() });
      setF({ ...f, memo: '' });
    } catch { /* 토스트 */ }
    setBusy(false);
  };
  return (
    <div className="stack">
      <form onSubmit={submit} className="form-grid repay-form">
        <label className="field">상환일<input id="rep-date" type="date" required value={f.paid_on} onChange={(e) => setF({ ...f, paid_on: e.target.value })} /></label>
        <label className="field">출금 계좌 (선택)<select id="rep-from" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })}>
          <option value="">연결 안 함</option>{fin.assets.filter((a) => !a.archived).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select></label>
        <label className="field">원금 상환액 (원)<WonInput id="rep-principal" value={f.principal} onChange={(v) => setF({ ...f, principal: v })} /></label>
        <label className="field">이자 납부액 (원)<WonInput id="rep-interest" value={f.interest} onChange={(v) => setF({ ...f, interest: v })} /></label>
        <label className="field span2">메모 (선택)<input id="rep-memo" maxLength={200} value={f.memo} onChange={(e) => setF({ ...f, memo: e.target.value })} placeholder="예: 11월분" /></label>
        <p className="muted small span2">기록하면 남은 원금이 자동으로 줄고, 수입·지출에 ‘원금 상환’과 ‘이자 납부’가 따로 남아요. 이자만 지출로 집계돼요.</p>
        <div className="form-actions span2"><span className="grow" /><button className="btn primary" disabled={busy || !(Number(f.principal) + Number(f.interest))}>상환 기록</button></div>
      </form>
      <div className="room">
        <div className="room-head"><h3>실제 상환 기록</h3><span className="muted small">남은 원금 <Money value={liab.remaining_principal} /></span></div>
        {!reps.length && <p className="muted small">아직 기록이 없어요.</p>}
        {reps.map((r) => (
          <div key={r.id} className="item">
            <span className="item-open static"><span className="item-text"><b className="item-name">{fmtMD(r.paid_on)}{r.memo && <small className="muted"> {r.memo}</small>}</b>
              <span className="item-sub">원금 {won(r.principal)}원 · 이자 {won(r.interest)}원 · {label(r.created_by)}</span></span></span>
            <div className="item-side"><Money value={Number(r.principal) + Number(r.interest)} className="item-price" />
              {del === r.id
                ? <span className="del-confirm"><button type="button" className="text-btn danger" onClick={() => actions.deletePayment(r.id).catch(() => {}).finally(() => setDel(null))}>정말 삭제</button><button type="button" className="text-btn" onClick={() => setDel(null)}>취소</button></span>
                : <button type="button" className="text-btn" onClick={() => setDel(r.id)}>삭제</button>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export { groupOf };
