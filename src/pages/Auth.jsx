// 로그인 · 회원가입 · 비밀번호 재설정 · 처음 시작(공간 만들기/초대 코드 참여)
import { useState } from 'react';
import { supabase, errorText } from '../lib/supabase.js';
import { useApp } from '../lib/store.jsx';
import { Toast } from '../components/ui.jsx';

function Frame({ title, sub, children }) {
  return (
    <div className="auth">
      <div className="auth-card">
        <div className="auth-brand"><img src="/icons/favicon.svg" alt="" width="40" height="40" /><span>우리집</span></div>
        <h1>{title}</h1>
        {sub && <p className="muted">{sub}</p>}
        {children}
      </div>
      <Toast />
    </div>
  );
}

export function Login() {
  const [mode, setMode] = useState('login'); // login | signup | reset
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email, password: pw });
        if (error) throw error;
      } else if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({ email, password: pw, options: { emailRedirectTo: window.location.origin } });
        if (error) throw error;
        if (!data.session) setMsg({ ok: true, text: `${email}로 인증 메일을 보냈어요. 메일의 링크를 누른 뒤 로그인해 주세요.` });
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
        if (error) throw error;
        setMsg({ ok: true, text: '비밀번호 재설정 메일을 보냈어요. 메일의 링크를 눌러 새 비밀번호를 정해 주세요.' });
      }
    } catch (err) { setMsg({ ok: false, text: errorText(err) }); }
    setBusy(false);
  }

  const T = { login: ['로그인', '부부가 함께 쓰는 신혼집 예산·생활 관리'], signup: ['회원가입', '각자 자기 이메일로 가입한 뒤, 한 사람이 다른 사람을 초대해요.'], reset: ['비밀번호 찾기', '가입한 이메일로 재설정 링크를 보내 드려요.'] }[mode];
  return (
    <Frame title={T[0]} sub={T[1]}>
      <form onSubmit={submit} className="stack">
        <label className="field">이메일<input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        {mode !== 'reset' && (
          <label className="field">비밀번호<input id="password" type="password" minLength={6} required
            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={pw} onChange={(e) => setPw(e.target.value)} />
            {mode === 'signup' && <small className="muted">6자 이상</small>}
          </label>
        )}
        {msg && <p className={msg.ok ? 'note ok' : 'note err'} role="status">{msg.text}</p>}
        <button className="btn primary block" disabled={busy}>{busy ? '처리 중…' : T[0]}</button>
      </form>
      <div className="auth-links">
        {mode !== 'login' && <button type="button" className="link" onClick={() => { setMode('login'); setMsg(null); }}>로그인으로 돌아가기</button>}
        {mode === 'login' && <>
          <button type="button" className="link" onClick={() => { setMode('signup'); setMsg(null); }}>처음이에요 · 회원가입</button>
          <button type="button" className="link muted" onClick={() => { setMode('reset'); setMsg(null); }}>비밀번호를 잊었어요</button>
        </>}
      </div>
    </Frame>
  );
}

export function NewPassword() {
  const { setRecovery, notify } = useApp();
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  async function submit(e) {
    e.preventDefault();
    const { error } = await supabase.auth.updateUser({ password: pw });
    if (error) return setErr(errorText(error));
    setRecovery(false); notify('새 비밀번호로 바꿨어요');
  }
  return (
    <Frame title="새 비밀번호 정하기">
      <form onSubmit={submit} className="stack">
        <label className="field">새 비밀번호<input id="new-password" type="password" minLength={6} required autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></label>
        {err && <p className="note err">{err}</p>}
        <button className="btn primary block">저장</button>
      </form>
    </Frame>
  );
}

export function Onboarding() {
  const { actions, email } = useApp();
  const [tab, setTab] = useState('create');
  const [name, setName] = useState('우리집');
  const [me, setMe] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault(); setBusy(true);
    try { tab === 'create' ? await actions.createWorkspace(name, me) : await actions.joinWorkspace(code, me); } catch { /* 안내는 토스트로 */ }
    setBusy(false);
  }
  return (
    <Frame title="반가워요!" sub={`${email} 계정으로 로그인했어요. 우리집 공간을 만들거나, 배우자에게 받은 초대 코드로 참여하세요.`}>
      <div className="seg" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'create'} onClick={() => setTab('create')}>새로 시작하기</button>
        <button type="button" role="tab" aria-selected={tab === 'join'} onClick={() => setTab('join')}>초대 코드로 참여</button>
      </div>
      <form onSubmit={submit} className="stack">
        {tab === 'create' && (
          <p className="note warn">배우자가 이미 우리집을 만들었다면 여기가 아니라 <button type="button" className="link inline" onClick={() => setTab('join')}>초대 코드로 참여</button>를 눌러 주세요. 새로 시작하면 서로 다른 집이 돼요.</p>
        )}
        {tab === 'create'
          ? <label className="field">공간 이름<input id="ws-name" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /></label>
          : <label className="field">초대 코드 (6자리)<input id="invite-code" required maxLength={6} autoCapitalize="characters" className="code-input"
              value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="예: K7MQ2P" /></label>}
        <label className="field">내 이름 (배우자에게 보이는 이름)<input id="my-name" maxLength={20} required value={me} onChange={(e) => setMe(e.target.value)} placeholder="배우자가 알아볼 수 있는 이름" /></label>
        <button className="btn primary block" disabled={busy}>{busy ? '처리 중…' : tab === 'create' ? '우리집 만들기' : '참여하기'}</button>
      </form>
      <button type="button" className="link muted" onClick={actions.signOut}>다른 계정으로 로그인</button>
    </Frame>
  );
}

export function NotConfigured() {
  return (
    <Frame title="연결 설정이 필요해요" sub="Supabase 주소와 키가 아직 입력되지 않았어요.">
      <ol className="steps">
        <li>내 컴퓨터에서 실행 중이라면: 프로젝트 폴더의 <code>.env.example</code>을 복사해 <code>.env.local</code>로 이름을 바꾸고 값을 채운 뒤 다시 실행하세요.</li>
        <li>Vercel에 배포했다면: Vercel 프로젝트 › Settings › Environment Variables에 <code>VITE_SUPABASE_URL</code>, <code>VITE_SUPABASE_ANON_KEY</code>를 넣고 다시 배포(Redeploy)하세요.</li>
      </ol>
      <p className="muted">자세한 방법은 README.md의 “2. Supabase 준비” 부분을 봐 주세요.</p>
    </Frame>
  );
}
