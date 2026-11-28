// 화면 틀: PC는 왼쪽 메뉴, 모바일은 위쪽 헤더 + 아래쪽 메뉴
import { useEffect } from 'react';
import { NavLink, Outlet, useLocation, Link } from 'react-router-dom';
import { Icon, HideToggle, Toast } from './ui.jsx';
import { useApp } from '../lib/store.jsx';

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
  const { workspace } = useApp();
  const { pathname } = useLocation();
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
        <div className="side-foot"><HideToggle /><span>금액 숨기기</span></div>
      </aside>

      <header className="topbar">
        <h1>{current?.to === '/' ? (workspace?.name || '우리집') : current?.label}</h1>
        <div className="topbar-actions">
          <HideToggle />
          <NavLink to="/settings" className="icon-btn" aria-label="설정" onClick={onNav('/settings')}><Icon name="settings" /></NavLink>
        </div>
      </header>

      <main id="main" className="main"><Outlet /></main>

      <nav className="bottombar" aria-label="주 메뉴">
        {NAV.filter((n) => !n.desktopOnly).map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className="bottom-link" onClick={onNav(n.to)}><Icon name={n.icon} /><span>{n.short}</span></NavLink>
        ))}
      </nav>
      <Toast />
    </div>
  );
}
