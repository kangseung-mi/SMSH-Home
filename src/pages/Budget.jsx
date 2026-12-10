// 예산 관리 (프로젝트 하나): 전체 + 분야별(가구·가전·생활용품·시공 …) 하위 메뉴
// - 전체 탭: 분야 요약 카드 → 목록(한 번만) → 정가·할인·최종 합계
// - 줄을 누르면 수정 창이 열려요 (사진·구매처·삭제는 수정 창 안에)
// - 보기 방식: 공간별 / 상태별
import { useMemo, useRef, useState } from 'react';
import { Link, NavLink, useParams, Navigate } from 'react-router-dom';
import { useApp } from '../lib/store.jsx';
import { summarize, amount, sum, projectScope } from '../lib/calc.js';
import { ProjectSheet } from './Projects.jsx';
import { ROOMS, STATUS, parseWon, won, iga } from '../lib/format.js';
import { Icon, Money, Sheet, Bar, pct } from '../components/ui.jsx';

const ORDER = { considering: 0, decided: 1, purchased: 2 };
const GROUP_KEY = 'woorijip.budgetGroup';
const readGroup = () => { try { return localStorage.getItem(GROUP_KEY) === 'status' ? 'status' : 'room'; } catch { return 'room'; } };

// 예전 주소(/budget/분야id)로 들어오면 그 분야의 프로젝트로 보내요
export function LegacyBudgetRedirect() {
  const { budget } = useApp();
  const { catId } = useParams();
  if (!budget.loaded) return <div className="page"><p className="empty">예산을 불러오는 중이에요…</p></div>;
  const c = budget.categories.find((x) => x.id === catId);
  return <Navigate to={c ? `/budget/p/${c.project_id}/${c.id}` : '/budget'} replace />;
}

export default function Budget() {
  const { budget } = useApp();
  const { projectId, catId } = useParams();
  const [room, setRoom] = useState('전체');
  const [group, setGroupState] = useState(readGroup);
  const [editing, setEditing] = useState(null); // null | {} (새 항목) | item
  const [settings, setSettings] = useState(false);
  const project = budget.projects.find((p) => p.id === projectId);
  const { categories, items } = useMemo(() => projectScope(budget, projectId), [budget, projectId]);
  const total = project?.total_budget;
  const s = useMemo(() => summarize(items, categories, total), [items, categories, total]);
  const setGroup = (g) => { setGroupState(g); try { localStorage.setItem(GROUP_KEY, g); } catch { /* 괜찮아요 */ } };

  if (!budget.loaded) return <div className="page"><p className="empty">예산을 불러오는 중이에요…</p></div>;
  if (!project) return <Navigate to="/budget" replace />;
  const base = `/budget/p/${project.id}`;
  const cat = catId ? categories.find((c) => c.id === catId) : null;
  if (catId && !cat) return <Navigate to={base} replace />;

  const scope = items.filter((i) => !cat || i.category_id === cat.id);
  const roomsUsed = ROOMS.filter((r) => scope.some((i) => i.room === r));
  const shown = scope.filter((i) => room === '전체' || i.room === room);
  const cs = cat ? s.byCat.find((x) => x.category.id === cat.id) : null;

  return (
    <div className="page budget">
      <div className="project-head">
        <Link to="/budget" className="back-link"><span className="chev-l"><Icon name="chevron" size={18} /></span>전체 프로젝트</Link>
        <h2 className="page-title">{project.name}{project.archived && <em className="tag">보관함</em>}</h2>
        <button type="button" className="btn ghost small-btn" onClick={() => setSettings(true)}><Icon name="settings" size={16} />프로젝트 설정</button>
      </div>
      <nav className="subnav" aria-label="예산 분야">
        <NavLink to={base} end>전체 <small>{items.length}</small></NavLink>
        {categories.map((c) => <NavLink key={c.id} to={`${base}/${c.id}`}>{c.name} <small>{items.filter((i) => i.category_id === c.id).length}</small></NavLink>)}
      </nav>

      {cat ? <CatSummary c={cs} onSettings={() => setSettings(true)} /> : <Summary s={s} />}
      {!cat && items.length > 0 && <CatCards s={s} base={base} />}
      {cat && <DiscountControl cat={cat} cs={cs} />}

      <div className="toolbar">
        <div className="seg compact" role="group" aria-label="보기 방식">
          <button type="button" aria-pressed={group === 'room'} onClick={() => setGroup('room')}>공간별</button>
          <button type="button" aria-pressed={group === 'status'} onClick={() => setGroup('status')}>상태별</button>
        </div>
        <button type="button" className="btn primary" onClick={() => setEditing({ category_id: cat?.id })}><Icon name="plus" size={18} />항목 추가</button>
      </div>
      {roomsUsed.length > 1 && (
        <div className="chips" role="group" aria-label="공간 필터">
          {['전체', ...roomsUsed].map((r) => (
            <button key={r} type="button" className="chip" aria-pressed={room === r} onClick={() => setRoom(r)}>{r}</button>
          ))}
        </div>
      )}

      {!items.length ? (
        <div className="empty">
          아직 적은 항목이 없어요.<br />
          <b>항목 추가</b>로 첫 항목을 등록하거나, 설정 › 데이터 백업·복원에서 기존 데이터를 가져오세요.
        </div>
      ) : !shown.length ? (
        <p className="empty">{room === '전체' ? '' : `${room}에 `}{cat ? `등록한 ${cat.name}${iga(cat.name)}` : '등록한 항목이'} 없어요.</p>
      ) : (
        <ItemList list={shown} group={group} showCat={!cat} onEdit={setEditing} categories={categories} />
      )}

      {shown.length > 0 && <Totals s={s} cat={cat} shown={shown} room={room} />}

      <ItemSheet item={editing} onClose={() => setEditing(null)} categories={categories} />
      {settings && <ProjectSheet project={project} onClose={() => setSettings(false)} />}
    </div>
  );
}

const Stat = ({ label, children }) => <div className="stat"><span className="eyebrow">{label}</span><span className="v">{children}</span></div>;

function Summary({ s }) {
  const base = Math.max(s.budget, s.net) || 1;
  return (
    <section className="summary" aria-label="예산 요약">
      <div className="stats">
        <Stat label="총 예산"><Money value={s.budget} /></Stat>
        <Stat label="예상 합계 (할인 반영)"><Money value={s.net} /></Stat>
        <Stat label="구매 완료"><Money value={s.purchased} /></Stat>
        <Stat label="남은 예산"><Money value={Math.abs(s.remaining)} sign={s.remaining < 0 ? '-' : ''} className={s.remaining < 0 ? 'over' : 'accent'} /></Stat>
      </div>
      <Bar label={`예산 ${won(s.budget)}원 중 예상 ${won(s.net)}원`} parts={[{ pct: (s.purchased / base) * 100, color: 'var(--accent)' }, { pct: ((s.net - s.purchased) / base) * 100, color: 'var(--accent-mid)' }]} />
      <div className="legend"><span><i style={{ background: 'var(--accent)' }} />구매 완료</span><span><i style={{ background: 'var(--accent-mid)' }} />아직 안 산 것</span><span><i style={{ background: 'var(--line)' }} />남은 예산</span></div>
    </section>
  );
}

function CatSummary({ c, onSettings }) {
  return (
    <section className="summary" aria-label={`${c.category.name} 요약`}>
      <div className="stats">
        <Stat label="정가 합계"><Money value={c.gross} /></Stat>
        <Stat label="할인 적용 합계"><Money value={c.net} /></Stat>
        <Stat label="구매 완료"><Money value={c.purchased} /></Stat>
        {c.budget != null ? (() => {
          const left = c.budget - c.net;
          return (
            <Stat label={left < 0 ? '분야 예산 초과' : '분야 남은 예산'}>
              <Money value={Math.abs(left)} sign={left < 0 ? '-' : ''} className={left < 0 ? 'over' : 'accent'} />
              <small className="stat-sub">예산 <Money value={c.budget} /> 중 {pct(c.rate)} 사용 예정</small>
            </Stat>
          );
        })() : <Stat label="분야 남은 예산"><button type="button" className="link small" onClick={onSettings}>분야 예산을 정하면 보여요</button></Stat>}
      </div>
      {c.budget != null && <Bar label={`분야 예산 ${won(c.budget)}원 중 ${pct(c.rate)} 사용 예정`} parts={[{ pct: (c.purchased / c.budget) * 100, color: 'var(--accent)' }, { pct: ((c.net - c.purchased) / c.budget) * 100, color: c.net > c.budget ? 'var(--danger)' : 'var(--accent-mid)' }]} />}
    </section>
  );
}

// 전체 탭: 분야별 요약 카드. 누르면 그 분야 탭으로 가요.
function CatCards({ s, base }) {
  return (
    <div className="cat-cards">
      {s.byCat.map((c) => (
        <Link key={c.category.id} to={`${base}/${c.category.id}`} className={`cat-card ${c.count ? '' : 'empty-cat'}`}>
          <span className="cc-name">{c.category.name} <small>{c.count}개</small></span>
          <Money value={c.net} className="cc-amt" />
          {c.discount > 0 && <span className="cc-disc">할인 −{won(c.discount)}원 반영</span>}
          {c.count > 0 && (
            <span className="cc-done">
              <Bar label={`구매 완료 ${pct(c.net ? c.purchased / c.net : 0)}`} parts={[{ pct: c.net ? (c.purchased / c.net) * 100 : 0, color: 'var(--accent)' }]} />
              <small>구매 {pct(c.net ? c.purchased / c.net : 0)}</small>
            </span>
          )}
        </Link>
      ))}
    </div>
  );
}

// 분야 할인: 평소엔 링크 한 줄, 할인이 있거나 누르면 입력 칸이 열려요
function DiscountControl({ cat, cs }) {
  const { actions, hidden } = useApp();
  const has = Number(cat.discount_amount) > 0 || !!cat.discount_label;
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState(cat.discount_label);
  const [amt, setAmt] = useState(cat.discount_amount ? won(cat.discount_amount) : '');
  const [prev, setPrev] = useState({ id: cat.id, l: cat.discount_label, a: cat.discount_amount });
  if (prev.id !== cat.id || prev.l !== cat.discount_label || prev.a !== cat.discount_amount) {
    setPrev({ id: cat.id, l: cat.discount_label, a: cat.discount_amount });
    setLabel(cat.discount_label); setAmt(cat.discount_amount ? won(cat.discount_amount) : '');
    if (prev.id !== cat.id) setOpen(false);
  }
  const save = () => {
    const a = parseWon(amt);
    if (a === Number(cat.discount_amount) && label === cat.discount_label) return;
    actions.saveCategory({ id: cat.id, discount_amount: a, discount_label: label.slice(0, 40) }).catch(() => {});
  };
  if (!has && !open) {
    return <button type="button" className="link add-disc" onClick={() => setOpen(true)}><Icon name="plus" size={16} />{cat.name} 전체 할인 추가</button>;
  }
  return (
    <section className="disc-box" aria-label={`${cat.name} 할인`}>
      <div className="disc">
        <input id={`disc-label-${cat.id}`} aria-label={`${cat.name} 할인 이름`} placeholder="할인 이름 (예: 혼수 패키지)" maxLength={40}
          value={label} onChange={(e) => setLabel(e.target.value)} onBlur={save} autoFocus={open && !has} />
        <div className="disc-amt">
          <span aria-hidden="true">−</span>
          <input id={`disc-amt-${cat.id}`} aria-label={`${cat.name} 할인 금액(원)`} inputMode="numeric" placeholder="0" className="num"
            value={hidden && amt ? '●●●●' : amt} readOnly={hidden} onChange={(e) => { const v = parseWon(e.target.value); setAmt(v ? won(v) : ''); }} onBlur={save} />
          <em>원</em>
        </div>
      </div>
      {cs.discount > 0 && <div className="net-row"><span>할인 적용 합계</span><Money value={cs.net} /></div>}
    </section>
  );
}

function ItemList({ list, group, showCat, onEdit, categories }) {
  const byOrder = (a, b) => ORDER[a.status] - ORDER[b.status] || a.created_at.localeCompare(b.created_at);
  const groups = group === 'status'
    ? Object.keys(STATUS).map((k) => ({ key: k, title: STATUS[k].label, rows: list.filter((i) => i.status === k).sort((a, b) => ROOMS.indexOf(a.room) - ROOMS.indexOf(b.room) || byOrder(a, b)) }))
    : ROOMS.map((r) => ({ key: r, title: r, rows: list.filter((i) => i.room === r).sort(byOrder) }));
  return (
    <div className="groups">
      {groups.filter((g) => g.rows.length).map((g) => (
        <section key={g.key} className="room" aria-label={g.title}>
          <div className="room-head"><h3>{g.title} <small>{g.rows.length}</small></h3><Money value={sum(g.rows)} /></div>
          {g.rows.map((it) => <Row key={it.id} item={it} onEdit={() => onEdit(it)} showCat={showCat} showRoom={group === 'status'} categories={categories} />)}
        </section>
      ))}
    </div>
  );
}

function Row({ item, onEdit, showCat, showRoom, categories }) {
  const { actions, thumbs } = useApp();
  const cat = categories.find((c) => c.id === item.category_id);
  const st = STATUS[item.status];
  const meta = [showCat && cat?.name, showRoom && item.room, item.quantity > 1 && `${item.quantity}개`].filter(Boolean).join(' · ');
  const thumb = item.thumb_path && thumbs[item.thumb_path];
  return (
    <div className={`item ${item.status}`}>
      <button type="button" className="item-open" onClick={onEdit} aria-label={`${item.name} 수정`}>
        {thumb && <img className="thumb-img" src={thumb} alt="" loading="lazy" />}
        <span className="item-text">
          <b className="item-name">{item.name}</b>
          {(meta || item.memo) && <span className="item-sub">{meta}{meta && item.memo ? ' · ' : ''}{item.memo}</span>}
        </span>
      </button>
      <div className="item-side">
        <Money value={amount(item)} className="item-price" />
        <button type="button" className={`pill ${item.status}`} aria-label={`${item.name} 상태: ${st.label}. 눌러서 ${STATUS[st.next].label}(으)로 바꾸기`}
          onClick={() => actions.saveItem({ id: item.id, status: st.next }).catch(() => {})}>{st.label}</button>
      </div>
    </div>
  );
}

// 맨 아래 합계: 정가 → 할인 → 최종
function Totals({ s, cat, shown, room }) {
  const g = sum(shown);
  const discounts = room !== '전체' ? [] : (cat ? s.byCat.filter((c) => c.category.id === cat.id) : s.byCat).filter((c) => c.discount > 0);
  const net = g - discounts.reduce((x, c) => x + c.discount, 0);
  return (
    <section className="totals" aria-label="합계">
      <div className="calc">
        <div className="calc-row"><span>정가 합계 <small>{shown.length}개</small></span><Money value={g} /></div>
        {discounts.map((c) => (
          <div key={c.category.id} className="calc-row minus"><span>{c.category.name} 할인{c.category.discount_label ? ` (${c.category.discount_label})` : ''}</span><Money value={c.discount} sign="−" /></div>
        ))}
      </div>
      <div className="total-row">
        <span>최종 합계{room !== '전체' ? ` (${room})` : ''}{room !== '전체' && s.discount > 0 && <small>할인은 공간 ‘전체’에서 반영돼요</small>}</span>
        <Money value={net} className="grand" />
      </div>
    </section>
  );
}

function ItemSheet({ item, onClose, categories }) {
  if (!item) return null;
  return <ItemForm key={item.id || 'new'} item={item} onClose={onClose} categories={categories} />;
}

function ItemForm({ item, onClose: close, categories }) {
  const { actions, budget, thumbs, memberName, notify } = useApp();
  const isNew = !item.id;
  const live = isNew ? item : budget.items.find((x) => x.id === item.id) || item; // 사진 바꾸면 바로 반영
  const [busy, setBusy] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef();
  const [f, setF] = useState(() => ({
    category_id: item.category_id || categories[0]?.id || '',
    room: item.room || '집 전체', name: item.name || '', price: item.unit_price ? won(item.unit_price) : '',
    quantity: item.quantity || 1, status: item.status || 'considering', memo: item.memo || '', link: item.link || '', linkErr: false,
    purchase_on: item.purchase_on || '', delivery_on: item.delivery_on || '', payment_due_on: item.payment_due_on || ''
  }));
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    const link = f.link.trim();
    if (link && !/^https?:\/\//i.test(link)) { setF({ ...f, linkErr: true }); return; }
    setBusy(true);
    try {
      await actions.saveItem({
        ...(isNew ? {} : { id: item.id }), category_id: f.category_id, room: f.room, name: f.name.trim(),
        unit_price: parseWon(f.price), quantity: Math.max(1, Math.min(999, parseInt(f.quantity, 10) || 1)),
        status: f.status, memo: f.memo.trim(), link,
        purchase_on: f.purchase_on || null, delivery_on: f.delivery_on || null, payment_due_on: f.payment_due_on || null
      });
      close();
    } catch { /* 토스트로 안내 */ }
    setBusy(false);
  }
  async function onFile(e) {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    setUploading(true);
    try { await actions.uploadThumb(live, await shrink(file)); } catch (err) { if (!err?.message) notify('사진을 올리지 못했어요. 다른 이미지로 시도해 주세요.', 'err'); }
    setUploading(false);
  }
  const thumb = live.thumb_path && thumbs[live.thumb_path];
  const who = !isNew && memberName(item.added_by);

  return (
    <Sheet open title={isNew ? '항목 추가' : '항목 수정'} onClose={close}>
      <form onSubmit={submit} className="form-grid">
        {!isNew && (
          <div className="span2 photo-row">
            <button type="button" className="thumb" onClick={() => fileRef.current.click()} aria-label={thumb ? '사진 바꾸기' : '사진 추가'} disabled={uploading}>
              {thumb ? <img src={thumb} alt="" /> : <Icon name="photo" size={22} />}
            </button>
            <div className="photo-info">
              <button type="button" className="link" onClick={() => fileRef.current.click()} disabled={uploading}>{uploading ? '올리는 중…' : thumb ? '사진 바꾸기' : '사진 추가'}</button>
              {who && <span className="muted small">{who}님이 추가했어요</span>}
            </div>
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={onFile} />
          </div>
        )}
        <label className="field span2">이름<input id="item-name" required maxLength={200} value={f.name} onChange={set('name')} placeholder="예: 3인용 패브릭 소파, 거실 도배" /></label>
        <label className="field">분야<select id="item-cat" value={f.category_id} onChange={set('category_id')}>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label className="field">공간<select id="item-room" value={f.room} onChange={set('room')}>{ROOMS.map((r) => <option key={r}>{r}</option>)}</select></label>
        <label className="field">가격 (1개, 원)<input id="item-price" inputMode="numeric" required className="num" value={f.price} placeholder="590,000"
          onChange={(e) => { const v = parseWon(e.target.value); setF({ ...f, price: v ? won(v) : '' }); }} /></label>
        <label className="field">수량<input id="item-qty" type="number" min="1" max="999" className="num" value={f.quantity} onChange={set('quantity')} /></label>
        <fieldset className="field span2"><legend>상태</legend>
          <div className="seg">{Object.entries(STATUS).map(([k, v]) => (
            <button key={k} type="button" aria-pressed={f.status === k} onClick={() => setF({ ...f, status: k })}>{v.label}</button>
          ))}</div>
        </fieldset>
        <label className="field span2">메모 (선택)<textarea id="item-memo" rows={2} maxLength={500} value={f.memo} onChange={set('memo')} placeholder="색상, 사이즈, 쿠폰 정보 등" /></label>
        <label className="field span2">구매처 링크 (선택)
          <span className="link-field">
            <input id="item-link" type="url" inputMode="url" value={f.link} onChange={(e) => setF({ ...f, link: e.target.value, linkErr: false })} placeholder="https://" />
            {/^https?:\/\//i.test(f.link.trim()) && <a className="btn ghost" href={f.link.trim()} target="_blank" rel="noopener noreferrer">열기</a>}
          </span>
          {f.linkErr && <small className="err-text">https:// 로 시작하는 주소를 넣어 주세요.</small>}
        </label>
        <fieldset className="field span2"><legend>일정 (선택 · 캘린더에 자동으로 보여요)</legend>
          <div className="date-row">
            <label className="field">구매 예정일<input id="item-purchase-on" type="date" value={f.purchase_on} onChange={set('purchase_on')} /></label>
            <label className="field">배송·설치일<input id="item-delivery-on" type="date" value={f.delivery_on} onChange={set('delivery_on')} /></label>
            <label className="field">결제 예정일<input id="item-payment-on" type="date" value={f.payment_due_on} onChange={set('payment_due_on')} /></label>
          </div>
        </fieldset>
        <div className="form-actions span2">
          {!isNew && (confirmDel
            ? <span className="del-confirm"><button type="button" className="btn danger" onClick={() => actions.deleteItem(item).then(close).catch(() => {})}>정말 삭제</button><button type="button" className="text-btn" onClick={() => setConfirmDel(false)}>취소</button></span>
            : <button type="button" className="text-btn danger-quiet" onClick={() => setConfirmDel(true)}>삭제</button>)}
          <span className="grow" />
          <button type="button" className="btn ghost" onClick={close}>취소</button>
          <button className="btn primary" disabled={busy}>{busy ? '저장 중…' : isNew ? '추가' : '저장'}</button>
        </div>
      </form>
    </Sheet>
  );
}

// 사진을 가로세로 480px 안쪽 JPEG로 줄여요 (저장 공간 아끼기)
async function shrink(file) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 480 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('이미지를 줄이지 못했어요'))), 'image/jpeg', 0.82));
}
