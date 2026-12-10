// 어떤 화면을 보여 줄지 정해요: 설정 필요 → 로그인 → 처음 시작 → 앱
import { Routes, Route, Navigate } from 'react-router-dom';
import { isConfigured } from './lib/supabase.js';
import { AppProvider, useApp } from './lib/store.jsx';
import Layout from './components/Layout.jsx';
import { Login, NewPassword, Onboarding, NotConfigured } from './pages/Auth.jsx';
import Home from './pages/Home.jsx';
import Budget, { LegacyBudgetRedirect } from './pages/Budget.jsx';
import Projects from './pages/Projects.jsx';
import Settings from './pages/Settings.jsx';
import Cashflow from './pages/Cashflow.jsx';
import Assets from './pages/Assets.jsx';
import Calendar from './pages/Calendar.jsx';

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
        <Route path="budget" element={<Projects />} />
        <Route path="budget/p/:projectId" element={<Budget />} />
        <Route path="budget/p/:projectId/:catId" element={<Budget />} />
        <Route path="budget/:catId" element={<LegacyBudgetRedirect />} />
        <Route path="cashflow" element={<Cashflow />} />
        <Route path="assets" element={<Assets />} />
        <Route path="calendar" element={<Calendar />} />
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
