// 어떤 화면을 보여 줄지 정해요: 설정 필요 → 로그인 → 처음 시작 → 앱
import { Routes, Route, Navigate } from 'react-router-dom';
import { isConfigured } from './lib/supabase.js';
import { AppProvider, useApp } from './lib/store.jsx';
import Layout from './components/Layout.jsx';
import { Login, NewPassword, Onboarding, NotConfigured } from './pages/Auth.jsx';
import Home from './pages/Home.jsx';
import Budget from './pages/Budget.jsx';
import Settings from './pages/Settings.jsx';
import ComingSoon from './pages/ComingSoon.jsx';

function Gate() {
  const { session, membership, recovery } = useApp();
  if (session === undefined || (session && membership === undefined)) return <div className="splash" aria-busy="true">우리집을 여는 중…</div>;
  if (!session) return <Login />;
  if (recovery) return <NewPassword />;
  if (!membership) return <Onboarding />;
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="budget" element={<Budget />} />
        <Route path="budget/:catId" element={<Budget />} />
        <Route path="cashflow" element={<ComingSoon which="cashflow" />} />
        <Route path="assets" element={<ComingSoon which="assets" />} />
        <Route path="calendar" element={<ComingSoon which="calendar" />} />
        <Route path="settings" element={<Settings />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  if (!isConfigured) return <NotConfigured />;
  return <AppProvider><Gate /></AppProvider>;
}
