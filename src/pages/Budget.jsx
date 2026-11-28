// 예산 관리: 전체 + 분야별(가구·가전·생활용품·시공 …) 하위 메뉴
import { useMemo, useRef, useState } from 'react';
import { NavLink, useParams, Navigate } from 'react-router-dom';
import { useApp } from '../lib/store.jsx';
import { summarize, amount, sum } from '../lib/calc.js';
import { ROOMS, STATUS, parseWon, won, iga } from '../lib/format.js';
import { Icon, Money, Sheet, Bar, pct } from '../components/ui.jsx';

const ORDER = { considering: 0, decided: 1, purchased: 2 };

export default function Budget() {
  const { budget, hidden } = useApp();
  const { catId } = useParams();
  const [room, setRoom] = useState('전체');
  const [editing, setEditing] = useState(null); // null | {} (새 항목) | item
  const { categories, items, total } = budget;
  const s = useMemo(() => summarize(items, categories, total), [items, categories, total]);

  if (!budget.loaded) return <div className="page"><p className="empty">예산을 불러오는 중이에요…</p></div>;
  const cat = catId ? categories.find((c) => c.id === catId) : null;
  if (catId && !cat) return <Navigate to="/budget" replace />;
  const shownCats = cat ? [cat] : categories;
  const inRoom = (i) => room === '전체' || i.room === room;
  const scope = items.filter((i) => (!cat || i.category_id === cat.id));
  const roomsUsed = ROOMS.filter((r) => scope.some((i) => i.room === r));

  return (
    <div className="page">
      <nav className="subnav" aria-label="예산 분야">
        <NavLink to="/budget" end>전체 <small>{items.length}</small></NavLink>
        {categories.map((c) => <NavLink key={c.id} to={`/budget/${c.id}`}>{c.name} <small>{items.filter((i) => i.category_id === c.id).length}</small></NavLink>)}
      </nav>

      <Summary s={s} cat={cat} />

      <div className="toolbar">
        <div className="chips" role="group" aria-label="공간 필터">
          {['전체', ...roomsUsed].map((r) => (
            <button key={r} type="button" className="chip" aria-pressed={room === r} onClick={() => setRoom(r)}>{r}</button>
          ))}
        </div>
        <button type="button" className="btn primary" onClick={() => setEditing({ category_id: cat?.id })}><Icon name="plus" size={18} />항목 추가</button>
      </div>

      {!items.length && (
        <div className="empty">
          아직 적은 항목이 없어요.<br />
          <b>항목 추가</b>로 첫 가구·가전을 등록하거나, 설정 › 데이터 백업·복원에서 기존 데이터를 가져오세요.
        </div>
      )}

      {shownCats.map((c) => {
        const cs = s.byCat.find((x) => x.category.id === c.id);
        const list = items.filter((i) => i.category_id === c.id && inRoom(i));
        return (
          <section key={c.id} className="cat-block" aria-labelledby={`cat-${c.id}`}>
            <div className="cat-head">
              <h2 id={`cat-${c.id}`}>{c.name} <small>{cs.count}개</small></h2>
              <Money value={cs.gross} className="cat-total" />
            </div>
            {room === '전체' && <DiscountRow cat={c} cs={cs} />}
            {!list.length && <p className="muted small">{room === '전체' ? '' : `${room}에 `}등록한 {c.name}{iga(c.name)} 없어요.</p>}
            {ROOMS.filter((r) => list.some((i) => i.room === r)).map((r) => {
              const rs = list.filter((i) => i.room === r).sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.created_at.localeCompare(b.created_at));
              return (
                <div key={r} className="room">
                  <div className="room-head"><h3>{r}</h3><Money value={sum(rs)} /></div>
                  {rs.map((it) => <Row key={it.id} item={it} onEdit={() => setEditing(it)} />)}
                </div>
              );
            })}
          </section>
        );
      })}

      {!cat && items.length > 0 && <FullList s={s} room={room} inRoom={inRoom} onEdit={setEditing} hidden={hidden} />}

      <ItemSheet item={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

function Summary({ s, cat }) {
  const c = cat ? s.byCat.find((x) => x.category.id === cat.id) : null;
  if (c) {
    return (
      <section className="summary" aria-label={`${cat.name} 요약`}>
        <div className="stats">
          <Stat label="정가 합계"><Money value={c.gross} /></Stat>
          <Stat label="할인 적용 합계"><Money value={c.net} /></Stat>
          <Stat label="구매 완료"><Money value={c.purchased} /></Stat>
          <Stat label={c.budget != null ? '분야 예산 소진율' : '분야 예산'}>{c.budget != null ? <span className="num">{pct(c.rate)}</span> : <span className="muted small">설정에서 정할 수 있어요</span>}</Stat>
        </div>
        {c.budget != null && <Bar label={`분야 예산 대비 ${pct(c.rate)}`} parts={[{ pct: (c.purchased / c.budget) * 100, color: 'var(--accent)' }, { pct: ((c.net - c.purchased) / c.budget) * 100, color: 'var(--accent-mid)' }]} />}
      </section>
    );
  }
  const base = Math.max(s.budget, s.net) || 1;
  return (
    <section className="summary" aria-label="예산 요약">
      <div className="stats">
        <Stat label="총 예산"><Money value={s.budget} /></Stat>
        <Stat label="예상 합계 (할인 반영)"><Money value={s.net} /></Stat>
        <Stat label="구매 완료"><Money value={s.purchased} /></Stat>
        <Stat label="남은 예산"><Money value={Math.abs(s.remaining)} sign={s.remaining < 0 ? '-' : ''} className={s.remaining < 0 ? 'over' : ''} /></Stat>
      </div>
      <Bar label={`예산 ${won(s.budget)}원 중 예상 ${won(s.net)}원`} parts={[{ pct: (s.purchased / base) * 100, color: 'var(--accent)' }, { pct: ((s.net - s.purchased) / base) * 100, color: 'var(--accent-mid)' }]} />
      <div className="legend"><span><i style={{ background: 'var(--accent)' }} />구매 완료</span><span><i style={{ background: 'var(--accent-mid)' }} />아직 안 산 것</span><span><i style={{ background: 'var(--line)' }} />남은 예산</span></div>
    </section>
  );
}
const Stat = ({ label, children }) => <div className="stat"><span className="eyebrow">{label}</span><span className="v">{children}</span></div>;

function DiscountRow({ cat, cs }) {
  const { actions, hidden } = useApp();
  const [label, setLabel] = useState(cat.discount_label);
  const [amt, setAmt] = useState(cat.discount_amount ? won(cat.discount_amount) : '');
  const last = useRef({ l: cat.discount_label, a: cat.discount_amount });
  if (last.current.l !== cat.discount_label || last.current.a !== cat.discount_amount) {
    last.current = { l: cat.discount_label, a: cat.discount_amount };
    if (document.activeElement?.dataset?.disc !== cat.id) { setLabel(cat.discount_label); setAmt(cat.discount_amount ? won(cat.discount_amount) : ''); }
  }
  const save = () => {
    const a = parseWon(amt);
    if (a === Number(cat.discount_amount) && label === cat.discount_label) return;
    actions.saveCategory({ id: cat.id, discount_amount: a, discount_label: label.slice(0, 40) }).catch(() => {});
  };
  return (
    <>
      <div className="disc">
        <input data-disc={cat.id} id={`disc-label-${cat.id}`} aria-label={`${cat.name} 할인 이름`} placeholder={`${cat.name} 전체 할인 이름 (예: 묶음 할인)`} maxLength={40}
          value={label} onChange={(e) => setLabel(e.target.value)} onBlur={save} />
        <div className="disc-amt">
          <span aria-hidden="true">−</span>
          <input data-disc={cat.id} id={`disc-amt-${cat.id}`} aria-label={`${cat.name} 할인 금액(원)`} inputMode="numeric" placeholder="0" className="num"
            value={hidden && amt ? '●●●●' : amt} readOnly={hidden} onChange={(e) => { const v = parseWon(e.target.value); setAmt(v ? won(v) : ''); }} onBlur={save} />
          <em>원</em>
        </div>
      </div>
      {cs.discount > 0 && <div className="net-row"><span>할인 적용 합계</span><Money value={cs.net} /></div>}
    </>
  );
}

function Row({ item, onEdit, showTag }) {
  const { actions, thumbs, memberName, budget, notify } = useApp();
  const [confirm, setConfirm] = useState(false);
  const fileRef = useRef();
  const cat = budget.categories.find((c) => c.id === item.category_id);
  const who = memberName(item.added_by);
  const st = STATUS[item.status];
  const onFile = async (e) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    try { await actions.uploadThumb(item, await shrink(f)); } catch (err) { if (!err?.message) notify('사진을 올리지 못했어요. 다른 이미지로 시도해 주세요.', 'err'); }
  };
  return (
    <div className={`item ${item.status === 'purchased' ? 'done' : ''}`}>
      <button type="button" className="thumb" onClick={() => fileRef.current.click()} aria-label={`${item.name} 사진 ${item.thumb_path ? '바꾸기' : '추가'}`}>
        {item.thumb_path && thumbs[item.thumb_path] ? <img src={thumbs[item.thumb_path]} alt="" loading="lazy" /> : <Icon name="photo" size={20} />}
      </button>
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={onFile} />
      <div className="item-main">
        <b>{showTag && <em className="tag">{cat?.name} · {item.room}</em>}{item.name}</b>
        <span className="item-sub">
          {item.memo && <span className="memo">{item.memo}</span>}
          {item.quantity > 1 && <span><Money value={item.unit_price} /> × {item.quantity}</span>}
          {who && <span>{who} 추가</span>}
          {item.link && <a href={item.link} target="_blank" rel="noopener noreferrer">구매처</a>}
        </span>
      </div>
      <Money value={amount(item)} className="item-price" />
      <button type="button" className={`pill ${item.status}`} title="눌러서 상태 바꾸기"
        onClick={() => actions.saveItem({ id: item.id, status: st.next }).catch(() => {})}>{st.label}</button>
      <div className="item-actions">
        {confirm ? (<>
          <button type="button" className="text-btn danger" onClick={() => actions.deleteItem(item).catch(() => {})}>삭제</button>
          <button type="button" className="text-btn" onClick={() => setConfirm(false)}>취소</button>
        </>) : (<>
          <button type="button" className="text-btn" onClick={onEdit}>수정</button>
          <button type="button" className="text-btn" onClick={() => setConfirm(true)} aria-label={`${item.name} 삭제`}>삭제</button>
        </>)}
      </div>
    </div>
  );
}

function FullList({ s, room, inRoom, onEdit }) {
  const { budget } = useApp();
  const catOrder = (id) => budget.categories.findIndex((c) => c.id === id);
  const all = budget.items.filter(inRoom).sort((a, b) => catOrder(a.category_id) - catOrder(b.category_id) || ROOMS.indexOf(a.room) - ROOMS.indexOf(b.room) || ORDER[a.status] - ORDER[b.status]);
  const g = sum(all);
  const discounts = room === '전체' ? s.byCat.filter((c) => c.discount > 0) : [];
  const net = g - discounts.reduce((x, c) => x + c.discount, 0);
  return (
    <section className="cat-block all" aria-labelledby="full-list">
      <div className="cat-head"><h2 id="full-list">전체 리스트 <small>{all.length}개</small></h2></div>
      <div className="room">
        {all.map((it) => <Row key={it.id} item={it} onEdit={() => onEdit(it)} showTag />)}
        <div className="calc">
          <div className="calc-row"><span>정가 합계</span><Money value={g} /></div>
          {discounts.map((c) => (
            <div key={c.category.id} className="calc-row minus"><span>{c.category.name} 할인{c.category.discount_label ? ` (${c.category.discount_label})` : ''}</span><Money value={c.discount} sign="−" /></div>
          ))}
        </div>
        <div className="total-row">
          <span>최종 합계{room !== '전체' ? ` (${room})` : ''}
            <small>{s.byCat.map((c) => `${c.category.name} ${won(sum(all.filter((i) => i.category_id === c.category.id)))}원`).join(' · ')}{room !== '전체' && s.discount > 0 ? ' · 할인은 전체 보기에서 반영돼요' : ''}</small>
          </span>
          <Money value={net} className="grand" />
        </div>
      </div>
    </section>
  );
}

function ItemSheet({ item, onClose }) {
  if (!item) return null;
  return <ItemForm key={item.id || 'new'} item={item} onClose={onClose} />;
}

function ItemForm({ item, onClose: close }) {
  const { actions, budget } = useApp();
  const isNew = !item.id;
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState(() => ({
    category_id: item.category_id || budget.categories[0]?.id || '',
    room: item.room || '집 전체', name: item.name || '', price: item.unit_price ? won(item.unit_price) : '',
    quantity: item.quantity || 1, status: item.status || 'considering', memo: item.memo || '', link: item.link || ''
  }));
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function submit(e) {
    e.preventDefault();
    const link = f.link.trim();
    if (link && !/^https?:\/\//i.test(link)) return alertLink();
    setBusy(true);
    try {
      await actions.saveItem({
        ...(isNew ? {} : { id: item.id }), category_id: f.category_id, room: f.room, name: f.name.trim(),
        unit_price: parseWon(f.price), quantity: Math.max(1, Math.min(999, parseInt(f.quantity, 10) || 1)),
        status: f.status, memo: f.memo.trim(), link
      });
      close();
    } catch { /* 토스트로 안내 */ }
    setBusy(false);
  }
  function alertLink() { setF({ ...f, linkErr: true }); }
  return (
    <Sheet open title={isNew ? '항목 추가' : '항목 수정'} onClose={close}>
      <form onSubmit={submit} className="form-grid">
        <label className="field span2">이름<input id="item-name" required maxLength={200} value={f.name} onChange={set('name')} placeholder="예: 3인용 패브릭 소파, 거실 도배" /></label>
        <label className="field">분야<select id="item-cat" value={f.category_id} onChange={set('category_id')}>{budget.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label className="field">공간<select id="item-room" value={f.room} onChange={set('room')}>{ROOMS.map((r) => <option key={r}>{r}</option>)}</select></label>
        <label className="field">가격 (1개, 원)<input id="item-price" inputMode="numeric" required className="num" value={f.price} placeholder="590,000"
          onChange={(e) => { const v = parseWon(e.target.value); setF({ ...f, price: v ? won(v) : '' }); }} /></label>
        <label className="field">수량<input id="item-qty" type="number" min="1" max="999" className="num" value={f.quantity} onChange={set('quantity')} /></label>
        <fieldset className="field span2"><legend>상태</legend>
          <div className="seg">{Object.entries(STATUS).map(([k, v]) => (
            <button key={k} type="button" aria-pressed={f.status === k} onClick={() => setF({ ...f, status: k })}>{v.label}</button>
          ))}</div>
        </fieldset>
        <label className="field span2">메모 (선택)<input id="item-memo" maxLength={500} value={f.memo} onChange={set('memo')} placeholder="색상, 사이즈, 쿠폰 정보 등" /></label>
        <label className="field span2">구매처 링크 (선택)<input id="item-link" type="url" inputMode="url" value={f.link} onChange={(e) => setF({ ...f, link: e.target.value, linkErr: false })} placeholder="https://" />
          {f.linkErr && <small className="err-text">https:// 로 시작하는 주소를 넣어 주세요.</small>}</label>
        <div className="form-actions span2">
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
