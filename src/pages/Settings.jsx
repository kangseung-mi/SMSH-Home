// 설정: 내 정보, 우리집, 배우자 초대, 예산·분야, 백업·복원, 로그아웃
import { useEffect, useRef, useState } from 'react';
import { useApp } from '../lib/store.jsx';
import { parseWon, won } from '../lib/format.js';

function Section({ title, desc, children }) {
  return (
    <section className="set-sec">
      <h2>{title}</h2>
      {desc && <p className="muted small">{desc}</p>}
      {children}
    </section>
  );
}

export default function Settings() {
  const { email, membership, workspace, members, userId, actions, budget, notify, fail } = useApp();
  const [myName, setMyName] = useState(membership?.display_name || '');
  const [wsName, setWsName] = useState(workspace?.name || '');
  const [total, setTotal] = useState(budget.total ? won(budget.total) : '');
  const [code, setCode] = useState(null);
  const [newCat, setNewCat] = useState('');
  const [restoreData, setRestoreData] = useState(null);
  const [confirmText, setConfirmText] = useState('');
  const fileRef = useRef();
  useEffect(() => { setWsName(workspace?.name || ''); }, [workspace?.name]);
  useEffect(() => { if (document.activeElement?.id !== 'total-budget') setTotal(budget.total ? won(budget.total) : ''); }, [budget.total]);

  async function invite() {
    try { setCode(await actions.createInvite()); } catch { /* 토스트 */ }
  }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); notify('복사했어요'); } catch { notify('복사하지 못했어요. 코드를 길게 눌러 직접 복사해 주세요.', 'err'); }
  }

  function exportBackup() {
    const catName = (id) => budget.categories.find((c) => c.id === id)?.name || '';
    const data = {
      version: 1, app: '우리집', exported_at: new Date().toISOString(),
      budget: { total: budget.total },
      categories: budget.categories.map((c) => ({ name: c.name, sort_order: c.sort_order, budget_amount: c.budget_amount, discount_amount: c.discount_amount, discount_label: c.discount_label })),
      items: budget.items.map((i) => ({ category: catName(i.category_id), room: i.room, name: i.name, unit_price: i.unit_price, quantity: i.quantity, status: i.status, memo: i.memo, link: i.link, created_at: i.created_at }))
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    const d = new Date();
    a.href = URL.createObjectURL(blob);
    a.download = `우리집-백업-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    notify('백업 파일을 저장했어요');
  }

  async function pickFile(e) {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (d.version !== 1 || !Array.isArray(d.items) || !Array.isArray(d.categories)) throw new Error('우리집 백업 파일이 아니에요');
      setRestoreData(d); setConfirmText('');
    } catch (err) { fail(err.message.includes('JSON') ? '파일을 읽지 못했어요. 우리집 백업 파일(.json)인지 확인해 주세요.' : err); }
  }

  return (
    <div className="page narrow settings">
      <Section title="내 정보" desc={`${email} 로 로그인했어요.`}>
        <form className="inline-form" onSubmit={(e) => { e.preventDefault(); actions.setMyName(myName.trim()).catch(() => {}); }}>
          <label className="field">배우자에게 보이는 내 이름<input id="set-my-name" maxLength={20} value={myName} onChange={(e) => setMyName(e.target.value)} /></label>
          <button className="btn ghost">저장</button>
        </form>
      </Section>

      <Section title="우리집">
        <form className="inline-form" onSubmit={(e) => { e.preventDefault(); actions.renameWorkspace(wsName.trim() || '우리집').catch(() => {}); }}>
          <label className="field">공간 이름<input id="set-ws-name" maxLength={40} value={wsName} onChange={(e) => setWsName(e.target.value)} /></label>
          <button className="btn ghost">저장</button>
        </form>
        <h3>구성원</h3>
        <ul className="members">
          {members.map((m) => (
            <li key={m.user_id}><b>{m.display_name || '(이름 없음)'}</b>{m.user_id === userId && <span className="badge">나</span>}{m.role === 'owner' && <span className="muted small">만든 사람</span>}</li>
          ))}
        </ul>
        {members.length < 2 && (
          <div className="invite">
            {code ? (<>
              <p>배우자에게 이 코드를 보내 주세요. <b>7일 동안 한 번</b> 쓸 수 있어요.</p>
              <div className="code-box"><span className="code">{code}</span><button type="button" className="btn ghost" onClick={() => copy(code)}>복사</button></div>
              <p className="muted small">배우자는 앱 주소로 들어와 회원가입한 뒤 ‘초대 코드로 참여’에 이 코드를 넣으면 돼요.</p>
            </>) : <button type="button" className="btn primary" onClick={invite}>배우자 초대 코드 만들기</button>}
          </div>
        )}
      </Section>

      <Section title="예산" desc="분야별 예산은 비워 두면 홈에서 전체 대비 비중으로 보여요.">
        <form className="inline-form" onSubmit={(e) => { e.preventDefault(); actions.setTotalBudget(parseWon(total)).then(() => notify('총 예산을 저장했어요')).catch(() => {}); }}>
          <label className="field">총 예산 (원)<input id="total-budget" inputMode="numeric" className="num" value={total}
            onChange={(e) => { const v = parseWon(e.target.value); setTotal(v ? won(v) : ''); }} /></label>
          <button className="btn ghost">저장</button>
        </form>
        <h3>분야 관리</h3>
        <ul className="cats">
          {budget.categories.map((c) => <CatRow key={c.id} c={c} count={budget.items.filter((i) => i.category_id === c.id).length} />)}
        </ul>
        <form className="inline-form" onSubmit={(e) => { e.preventDefault(); if (!newCat.trim()) return; actions.saveCategory({ name: newCat.trim().slice(0, 20) }).then(() => setNewCat('')).catch(() => {}); }}>
          <label className="field">새 분야<input id="new-cat" maxLength={20} value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder="예: 집, 침구" /></label>
          <button className="btn ghost">추가</button>
        </form>
      </Section>

      <Section title="데이터 백업·복원" desc="예산 데이터를 파일로 저장하거나, 저장해 둔 파일로 되돌릴 수 있어요. 기존 ‘입주 가구 예산표’ 데이터도 함께 드린 migration-from-claude.json 파일로 가져올 수 있어요.">
        <div className="row-btns">
          <button type="button" className="btn ghost" onClick={exportBackup}>백업 파일 저장</button>
          <button type="button" className="btn ghost" onClick={() => fileRef.current.click()}>백업 파일로 복원</button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={pickFile} />
        </div>
        {restoreData && (
          <div className="warn-box" role="alert">
            <p><b>지금 예산 데이터를 모두 지우고</b> 파일 내용(분야 {restoreData.categories.length}개, 항목 {restoreData.items.length}개, 예산 {won(restoreData.budget?.total)}원)으로 바꿔요. 되돌릴 수 없으니 먼저 ‘백업 파일 저장’을 해 두세요. 항목 사진은 복원되지 않아요.</p>
            <label className="field">확인을 위해 <b>복원</b>이라고 입력하세요<input id="restore-confirm" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} /></label>
            <div className="row-btns">
              <button type="button" className="btn ghost" onClick={() => setRestoreData(null)}>취소</button>
              <button type="button" className="btn danger" disabled={confirmText.trim() !== '복원'}
                onClick={() => actions.restore(restoreData).then(() => setRestoreData(null)).catch(() => {})}>복원하기</button>
            </div>
          </div>
        )}
      </Section>

      <Section title="앱으로 설치하기" desc="휴대폰 브라우저 메뉴에서 ‘홈 화면에 추가’를 누르면 앱처럼 쓸 수 있어요. (아이폰: 사파리 공유 버튼 › 홈 화면에 추가)" />

      <Section title="계정">
        <button type="button" className="btn ghost" onClick={actions.signOut}>로그아웃</button>
      </Section>
    </div>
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
