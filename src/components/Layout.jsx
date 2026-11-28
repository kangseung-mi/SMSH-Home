// 화면 틀: PC는 왼쪽 메뉴, 모바일은 위쪽 헤더 + 아래쪽 메뉴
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

export default function Layout() {
  const { workspace } = useApp();
  const { pathname } = useLocation();
  const current = NAV.slice().reverse().find((n) => (n.end ? pathname === n.to : pathname.startsWith(n.to)));
  return (
    <div className="shell">
      <a href="#main" className="skip">본문으로 바로가기</a>
      <aside className="sidebar" aria-label="주 메뉴">
        <Link to="/" className="brand"><img src="/icons/favicon.svg" alt="" width="28" height="28" />{workspace?.name || '우리집'}</Link>
        <nav>
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className="side-link"><Icon name={n.icon} />{n.label}</NavLink>
          ))}
        </nav>
        <div className="side-foot"><HideToggle /><span>금액 숨기기</span></div>
      </aside>

      <header className="topbar">
        <h1>{current?.to === '/' ? (workspace?.name || '우리집') : current?.label}</h1>
        <div className="topbar-actions">
          <HideToggle />
          <NavLink to="/settings" className="icon-btn" aria-label="설정"><Icon name="settings" /></NavLink>
        </div>
      </header>

      <main id="main" className="main"><Outlet /></main>

      <nav className="bottombar" aria-label="주 메뉴">
        {NAV.filter((n) => !n.desktopOnly).map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className="bottom-link"><Icon name={n.icon} /><span>{n.short}</span></NavLink>
        ))}
      </nav>
      <Toast />
    </div>
  );
}
