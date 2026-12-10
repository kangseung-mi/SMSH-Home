// 화면 틀: PC는 왼쪽 메뉴, 모바일은 위쪽 헤더 + 아래쪽 메뉴
import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate, Link } from 'react-router-dom';
import { Icon, HideToggle, Toast, Sheet } from './ui.jsx';
import { useApp } from '../lib/store.jsx';
import { notifText, notifLink, timeAgo } from '../lib/notifText.js';
import { alertSupported, alertPermission, askAlertPermission } from '../lib/alerts.js';

export const NAV = [
  { to: '/', label: '홈', short: '홈', icon: 'home', end: true },
  { to: '/budget', label: '예산 관리', short: '예산', icon: 'budget' },
  { to: '/cashflow', label: '수입·지출', short: '수입·지출', icon: 'cash' },
  { to: '/assets', label: '자산 관리', short: '자산', icon: 'asset' },
  { to: '/calendar', label: '캘린더', short: '일정', icon: 'calendar' },
  { to: '/settings', label: '설정', short: '설정', icon: 'settings', desktopOnly: true }
];

// 맨 위로 올리기. 움직임 줄이기 설정을 켠 사람에게는 부드러운 스크롤 없이 바로 이동해요.
const toTop = (smooth) => {
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({ top: 0, left: 0, behavior: smooth && !reduce ? 'smooth' : 'auto' });
};

export default function Layout() {
  const { workspace, fin, budget } = useApp();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [bellOpen, setBellOpen] = useState(false);
  // 휴대폰·PC 알림을 누르면 그 일정으로 가요
  useEffect(() => {
    const go = (url) => { if (typeof url === 'string' && url.startsWith('/')) navigate(url); };
    const onWin = (e) => go(e.detail);
    const onSw = (e) => { if (e.data?.type === 'woorijip:open') go(e.data.url); };
    window.addEventListener('woorijip:open', onWin);
    navigator.serviceWorker?.addEventListener('message', onSw);
    return () => { window.removeEventListener('woorijip:open', onWin); navigator.serviceWorker?.removeEventListener('message', onSw); };
  }, [navigate]);
  // 다른 메뉴(또는 예산의 분야 탭)로 가면 새 화면을 맨 위부터 보여 줘요
  useEffect(() => { toTop(false); }, [pathname]);
  // 지금 보고 있는 메뉴를 다시 누르면 부드럽게 맨 위로 올라가요
  const onNav = (to) => () => { if (to === pathname) toTop(true); };
  const current = NAV.slice().reverse().find((n) => (n.end ? pathname === n.to : pathname.startsWith(n.to)));
  return (
    <div className="shell">
      <a href="#main" className="skip">본문으로 바로가기</a>
      <aside className="sidebar" aria-label="주 메뉴">
        <Link to="/" className="brand" onClick={onNav('/')}><img src="/icons/favicon.svg" alt="" width="28" height="28" />{workspace?.name || '우리집'}</Link>
        <nav>
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className="side-link" onClick={onNav(n.to)}><Icon name={n.icon} />{n.label}</NavLink>
          ))}
        </nav>
        <div className="side-foot"><Bell onOpen={() => setBellOpen(true)} withLabel /></div>
        <div className="side-foot"><HideToggle /><span>금액 숨기기</span></div>
      </aside>

      <header className="topbar">
        <h1>{current?.to === '/' ? (workspace?.name || '우리집') : current?.label}</h1>
        <div className="topbar-actions">
          <Bell onOpen={() => setBellOpen(true)} />
          <HideToggle />
          <NavLink to="/settings" className="icon-btn" aria-label="설정" onClick={onNav('/settings')}><Icon name="settings" /></NavLink>
        </div>
      </header>

      <main id="main" className="main">
        {fin.needsSetup && (
          <div className="setup-banner" role="alert">
            <b>2차 기능(수입·지출, 자산, 캘린더)을 쓰려면 데이터베이스 설정이 한 번 더 필요해요.</b>
            <span>Supabase › SQL Editor에서 저장소의 <code>supabase/migrations/20261128000002_phase2.sql</code> 내용을 붙여넣고 Run 한 뒤, 이 화면을 새로고침해 주세요. 예산 관리는 지금도 그대로 쓸 수 있어요.</span>
          </div>
        )}
        {budget.needs4 && !fin.needsSetup && (
          <div className="setup-banner" role="status">
            <b>예산 프로젝트·일정 체크리스트·알림을 쓰려면 데이터베이스 설정이 한 번 더 필요해요.</b>
            <span>Supabase › SQL Editor에서 <code>supabase/migrations/20261210000005_phase4_projects_checklist_alerts.sql</code> 내용을 붙여넣고 Run 한 뒤 새로고침해 주세요. 지금 예산은 ‘신혼집’ 프로젝트로 그대로 보여요.</span>
          </div>
        )}
        <Outlet />
      </main>

      <nav className="bottombar" aria-label="주 메뉴">
        {NAV.filter((n) => !n.desktopOnly).map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className="bottom-link" onClick={onNav(n.to)}><Icon name={n.icon} /><span>{n.short}</span></NavLink>
        ))}
      </nav>
      <Toast />
      {bellOpen && <NotifSheet onClose={() => setBellOpen(false)} />}
    </div>
  );
}

function Bell({ onOpen, withLabel }) {
  const { unread } = useApp();
  const label = unread ? `알림 ${unread}개 안 읽음` : '알림';
  return (
    <>
      <button type="button" className="icon-btn bell" onClick={onOpen} aria-label={label} title={label}>
        <Icon name="bell" />{unread > 0 && <span className="badge-dot num" aria-hidden="true">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {withLabel && <span>알림</span>}
    </>
  );
}

// 받은 알림 목록: 누르면 그 일정으로 가고 읽음으로 바뀌어요
function NotifSheet({ onClose }) {
  const { notifs, actions, memberName, unread } = useApp();
  const navigate = useNavigate();
  const [perm, setPerm] = useState(alertPermission);
  const open = (n) => { actions.markRead([n.id]); onClose(); navigate(notifLink(n)); };
  return (
    <Sheet open title="알림" onClose={onClose}>
      <div className="stack">
        {alertSupported() && perm === 'default' && (
          <div className="note-box">
            <p className="small">휴대폰·PC 알림을 켜면 앱을 다른 화면에 두었을 때도 배우자의 새 일정과 공유를 알려 줘요.</p>
            <button type="button" className="btn primary" onClick={async () => setPerm(await askAlertPermission())}>휴대폰·PC 알림 켜기</button>
          </div>
        )}
        {perm === 'denied' && <p className="muted small">브라우저에서 이 사이트의 알림을 막아 두었어요. 브라우저 설정 › 사이트 권한에서 알림을 허용하면 휴대폰·PC 알림도 받을 수 있어요.</p>}
        {notifs.needs4 ? <p className="muted small">알림은 4차 데이터베이스 설정 뒤에 쓸 수 있어요.</p>
          : !notifs.list.length ? <p className="empty">아직 받은 알림이 없어요. 배우자가 일정을 추가하거나 공유하면 여기에 보여요.</p> : (
          <>
            {unread > 0 && <div className="row-btns end"><button type="button" className="link small" onClick={() => actions.markRead()}>모두 읽음</button></div>}
            <ul className="notif-list">
              {notifs.list.map((n) => {
                const t = notifText(n, memberName);
                return (
                  <li key={n.id} className={`notif ${n.read_at ? '' : 'unread'}`}>
                    <button type="button" className="notif-open" onClick={() => open(n)}>
                      <i className="dot" style={{ background: n.payload?.color || 'var(--accent)' }} aria-hidden="true" />
                      <span className="item-text">
                        <b className="item-name">{t.title}{!n.read_at && <span className="sr-only"> (안 읽음)</span>}</b>
                        <span className="item-sub">{t.body}</span>
                        <span className="muted small">{timeAgo(n.created_at)}</span>
                      </span>
                    </button>
                    <button type="button" className="icon-btn" aria-label="알림 지우기" onClick={() => actions.removeNotif(n.id)}><Icon name="close" size={16} /></button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </Sheet>
  );
}
