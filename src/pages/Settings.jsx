// 설정: 내 정보, 우리집, 배우자 초대, 예산·분야, 백업·복원, 로그아웃
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/store.jsx';
import { projectScope } from '../lib/calc.js';
import { alertSupported, alertPermission, askAlertPermission } from '../lib/alerts.js';
import { won } from '../lib/format.js';
import { supabase } from '../lib/supabase.js';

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
  const { email, membership, workspace, members, userId, actions, budget, notify, fail, fin, wsId } = useApp();
  const [myName, setMyName] = useState(membership?.display_name || '');
  const [wsName, setWsName] = useState(workspace?.name || '');
  const [code, setCode] = useState(null);   // { code, expires_at }
  const [joinCode, setJoinCode] = useState('');
  const [joinOpen, setJoinOpen] = useState(false);
  const [restoreData, setRestoreData] = useState(null);
  const [restoreSrc, setRestoreSrc] = useState(0);         // 파일 안의 몇 번째 프로젝트를
  const [restoreTo, setRestoreTo] = useState('');           // 어느 프로젝트로
  const [perm, setPerm] = useState(alertPermission);
  const [confirmText, setConfirmText] = useState('');
  const fileRef = useRef();
  useEffect(() => { setWsName(workspace?.name || ''); }, [workspace?.name]);
  // 아직 쓸 수 있는 초대 코드가 있으면 계속 보여 줘요
  useEffect(() => {
    if (!wsId || members.length >= 2) return;
    supabase.from('workspace_invites').select('code, expires_at').eq('workspace_id', wsId).is('used_at', null)
      .gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(1)
      .then(({ data }) => { if (data?.[0]) setCode(data[0]); });
  }, [wsId, members.length]);

  async function invite() {
    try { const c = await actions.createInvite(); setCode({ code: c, expires_at: new Date(Date.now() + 7 * 864e5).toISOString() }); } catch { /* 토스트 */ }
  }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); notify('복사했어요'); } catch { notify('복사하지 못했어요. 코드를 길게 눌러 직접 복사해 주세요.', 'err'); }
  }

  async function exportBackup() {
    const catName = (id) => budget.categories.find((c) => c.id === id)?.name || '';
    // 프로젝트 하나를 1차 형식(분야·항목)으로 담아요
    const pack = (p) => {
      const { categories, items } = projectScope(budget, p.id);
      return {
        name: p.name, kind: p.kind, target_date: p.target_date || null, archived: !!p.archived,
        budget: { total: Number(p.total_budget) || 0 },
        categories: categories.map((c) => ({ name: c.name, sort_order: c.sort_order, budget_amount: c.budget_amount, discount_amount: c.discount_amount, discount_label: c.discount_label })),
        items: items.map((i) => ({ category: catName(i.category_id), room: i.room, name: i.name, unit_price: i.unit_price, quantity: i.quantity, status: i.status, memo: i.memo, link: i.link, created_at: i.created_at,
          purchase_on: i.purchase_on || null, delivery_on: i.delivery_on || null, payment_due_on: i.payment_due_on || null }))
      };
    };
    const packs = budget.projects.map(pack);
    // 2차 데이터(자산·부채·거래·일정)도 함께 저장해요. 1,000건씩 끊어서 모두 가져와요.
    const all = async (table, order) => {
      const out = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from(table).select('*').eq('workspace_id', wsId).order(order).range(from, from + 999);
        if (error) throw error;
        out.push(...data);
        if (data.length < 1000) return out;
      }
    };
    let transactions, events, checklist = [];
    try {
      [transactions, events] = await Promise.all([all('transactions', 'occurred_on'), all('calendar_events', 'starts_at')]);
      if (!budget.needs4) checklist = await all('event_checklist_items', 'created_at');
    } catch (e) { fail(e); return; }
    const first = packs[0] || { budget: { total: 0 }, categories: [], items: [] };
    const data = {
      // 맨 위 budget·categories·items 는 첫 프로젝트예요 (예전 앱도 읽을 수 있게). 모든 프로젝트는 projects 에.
      version: 2, app: '우리집', exported_at: new Date().toISOString(),
      budget: first.budget, categories: first.categories, items: first.items,
      projects: packs,
      finance: {
        note: '자산·부채·거래·일정 기록이에요. 지금 버전의 복원은 예산 부분만 되돌려요.',
        assets: fin.assets, holdings: fin.holdings, liabilities: fin.liabilities, repayments: fin.repayments,
        transaction_categories: fin.txCats, event_categories: fin.eventCats, transactions, calendar_events: events, event_checklist_items: checklist
      }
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
      if (![1, 2].includes(d.version) || !Array.isArray(d.items) || !Array.isArray(d.categories)) throw new Error('우리집 백업 파일이 아니에요');
      setRestoreData(d); setConfirmText(''); setRestoreSrc(0); setRestoreTo(budget.projects[0]?.id || '');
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
              <p>배우자에게 이 코드를 보내 주세요. <b>{new Date(code.expires_at).getMonth() + 1}월 {new Date(code.expires_at).getDate()}일까지 한 번</b> 쓸 수 있어요.</p>
              <div className="code-box"><span className="code">{code.code}</span><button type="button" className="btn ghost" onClick={() => copy(code.code)}>복사</button></div>
              <p className="muted small">배우자는 앱 주소로 들어와 <b>자기 이메일로</b> 회원가입한 뒤, 첫 화면에서 <b>‘초대 코드로 참여’</b>를 눌러 이 코드를 넣으면 돼요. ‘새로 시작하기’를 누르면 다른 집이 되니 주의해 주세요.</p>
            </>) : <button type="button" className="btn primary" onClick={invite}>배우자 초대 코드 만들기</button>}
            <button type="button" className="link small" onClick={() => setJoinOpen(!joinOpen)}>배우자가 먼저 만든 우리집이 있나요? 초대 코드로 그 집에 참여하기</button>
            {joinOpen && (
              <form className="inline-form" onSubmit={(e) => { e.preventDefault(); if (joinCode.trim().length === 6) actions.joinWorkspace(joinCode, '').catch(() => {}); }}>
                <label className="field">배우자에게 받은 초대 코드<input id="join-code" className="code-input" maxLength={6} value={joinCode} onChange={(e) => setJoinCode(e.target.value.toUpperCase())} placeholder="6자리" /></label>
                <button className="btn primary" disabled={joinCode.trim().length !== 6}>참여</button>
              </form>
            )}
            {joinOpen && <p className="muted small">지금 우리집에 아무것도 적지 않았을 때만 옮길 수 있어요. 옮기면 지금의 빈 공간은 사라져요.</p>}
          </div>
        )}
      </Section>

      <Section title="예산" desc="예산은 프로젝트(신혼집·이사·결혼 준비 …)마다 따로 관리해요. 총 예산·분야는 각 프로젝트의 ‘프로젝트 설정’에서 바꿔요.">
        <ul className="members">
          {budget.projects.map((p) => <li key={p.id}><Link to={`/budget/p/${p.id}`}><b>{p.name}</b></Link><span className="muted small num">{won(p.total_budget)}원{p.archived ? ' · 보관함' : ''}</span></li>)}
        </ul>
        <Link to="/budget" className="btn ghost">예산 프로젝트로 가기</Link>
      </Section>

      <Section title="알림" desc="배우자가 일정을 추가하거나 공유하면 앱 위쪽 종 모양에 알림이 쌓여요.">
        {!alertSupported() ? <p className="muted small">이 브라우저는 휴대폰·PC 알림을 지원하지 않아요. 앱 안의 알림(종 모양)은 그대로 받을 수 있어요.</p>
          : perm === 'granted' ? <p className="small">휴대폰·PC 알림이 켜져 있어요. 앱을 다른 화면에 두었을 때도 알려 줘요.</p>
          : perm === 'denied' ? <p className="muted small">브라우저에서 알림을 막아 두었어요. 브라우저 설정 › 사이트 권한에서 알림을 허용해 주세요.</p>
          : <button type="button" className="btn primary" onClick={async () => setPerm(await askAlertPermission())}>휴대폰·PC 알림 켜기</button>}
        <p className="muted small">앱을 완전히 닫아 두면 휴대폰 알림은 오지 않고, 다음에 앱을 열 때 종 모양에서 확인할 수 있어요. 아이폰은 ‘홈 화면에 추가’한 앱에서만 알림을 받을 수 있어요.</p>
      </Section>

      <Section title="수입·지출 카테고리" desc="지운 카테고리를 쓰던 내역은 ‘미분류’로 바뀌어요.">
        <TxCats kind="expense" title="지출" />
        <TxCats kind="income" title="수입" />
      </Section>

      <Section title="일정 카테고리" desc="이름과 색을 바꿀 수 있어요. 지운 카테고리를 쓰던 일정은 ‘카테고리 없음’이 돼요.">
        <EventCats />
      </Section>

      <Section title="데이터 백업·복원" desc="백업 파일에는 예산, 자산·부채, 수입·지출, 일정이 모두 들어가요. 지금은 복원할 때 예산 부분만 되돌릴 수 있어요(나머지 복원은 3차에서 추가돼요).">
        <div className="row-btns">
          <button type="button" className="btn ghost" onClick={exportBackup}>백업 파일 저장</button>
          <button type="button" className="btn ghost" onClick={() => fileRef.current.click()}>백업 파일로 복원</button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={pickFile} />
        </div>
        {restoreData && (
          <div className="warn-box" role="alert">
            {(() => {
              const srcs = restoreData.projects?.length ? restoreData.projects : [{ name: '예산', ...restoreData }];
              const src = srcs[restoreSrc] || srcs[0];
              const to = budget.projects.find((p) => p.id === restoreTo);
              return <>
                {srcs.length > 1 && (
                  <label className="field">파일에서 가져올 프로젝트<select id="restore-src" value={restoreSrc} onChange={(e) => setRestoreSrc(Number(e.target.value))}>
                    {srcs.map((p, i) => <option key={i} value={i}>{p.name} (항목 {p.items.length}개)</option>)}
                  </select></label>
                )}
                {budget.projects.length > 1 && (
                  <label className="field">덮어쓸 프로젝트<select id="restore-to" value={restoreTo} onChange={(e) => setRestoreTo(e.target.value)}>
                    {budget.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select></label>
                )}
                <p><b>‘{to?.name || '신혼집'}’ 프로젝트의 예산 데이터를 모두 지우고</b> 파일 내용(분야 {src.categories.length}개, 항목 {src.items.length}개, 예산 {won(src.budget?.total)}원)으로 바꿔요. 다른 프로젝트는 그대로예요. 되돌릴 수 없으니 먼저 ‘백업 파일 저장’을 해 두세요. 항목 사진은 복원되지 않아요.</p>
              </>;
            })()}
            <label className="field">확인을 위해 <b>복원</b>이라고 입력하세요<input id="restore-confirm" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} /></label>
            <div className="row-btns">
              <button type="button" className="btn ghost" onClick={() => setRestoreData(null)}>취소</button>
              <button type="button" className="btn danger" disabled={confirmText.trim() !== '복원'}
                onClick={() => {
                  const src = restoreData.projects?.length ? restoreData.projects[restoreSrc] : restoreData;
                  actions.restore({ version: 1, budget: src.budget, categories: src.categories, items: src.items }, restoreTo).then(() => setRestoreData(null)).catch(() => {});
                }}>복원하기</button>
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

function TxCats({ kind, title }) {
  const { fin, actions } = useApp();
  const [name, setName] = useState('');
  const list = fin.txCats.filter((c) => c.kind === kind);
  return (
    <div className="tag-manager">
      <h3>{title}</h3>
      <ul className="tag-list">
        {list.map((c) => <EditableTag key={c.id} c={c} table="transaction_categories" />)}
      </ul>
      <form className="inline-form" onSubmit={(e) => { e.preventDefault(); if (!name.trim()) return;
        actions.saveRow('transaction_categories', { kind, name: name.trim().slice(0, 20), sort_order: list.length + 1 }, '카테고리를 추가했어요').then(() => setName('')).catch(() => {}); }}>
        <label className="field">새 {title} 카테고리<input id={`new-${kind}-cat`} maxLength={20} value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === 'income' ? '예: 용돈' : '예: 반려동물'} /></label>
        <button className="btn ghost">추가</button>
      </form>
    </div>
  );
}

function EventCats() {
  const { fin, actions } = useApp();
  const [name, setName] = useState('');
  return (
    <div className="tag-manager">
      <ul className="tag-list">{fin.eventCats.map((c) => <EditableTag key={c.id} c={c} table="event_categories" withColor />)}</ul>
      <form className="inline-form" onSubmit={(e) => { e.preventDefault(); if (!name.trim()) return;
        actions.saveRow('event_categories', { name: name.trim().slice(0, 20), color: '#94A3B8', sort_order: fin.eventCats.length + 1 }, '카테고리를 추가했어요').then(() => setName('')).catch(() => {}); }}>
        <label className="field">새 일정 카테고리<input id="new-event-cat" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} placeholder="예: 병원" /></label>
        <button className="btn ghost">추가</button>
      </form>
    </div>
  );
}

// 이름을 바꾸면 칸에서 나갈 때 저장, × 를 두 번 누르면 삭제
function EditableTag({ c, table, withColor }) {
  const { actions } = useApp();
  const [name, setName] = useState(c.name);
  const [confirm, setConfirm] = useState(false);
  const save = (patch) => actions.saveRow(table, { id: c.id, ...patch }).catch(() => setName(c.name));
  return (
    <li className="tag-edit">
      {withColor && <input type="color" aria-label={`${c.name} 색`} value={c.color} onChange={(e) => save({ color: e.target.value.toUpperCase() })} />}
      <input aria-label="카테고리 이름" maxLength={20} value={name} onChange={(e) => setName(e.target.value)}
        onBlur={() => { if (name.trim() && name.trim() !== c.name) save({ name: name.trim() }); else setName(c.name); }} />
      {confirm
        ? <button type="button" className="text-btn danger" onClick={() => actions.deleteRow(table, c.id, '카테고리를 지웠어요').catch(() => setConfirm(false))}>삭제</button>
        : <button type="button" className="text-btn" aria-label={`${c.name} 삭제`} onClick={() => setConfirm(true)}>×</button>}
    </li>
  );
}
