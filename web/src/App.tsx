import React, { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import { useCourseStore } from '@/stores/courseStore';
import { useReviewStore } from '@/stores/reviewStore';
import { reviewApi } from '@/services/api';
import { Navbar } from '@/components/Navbar';
import { BottomNav } from '@/components/BottomNav';
import { ErrorBoundary } from '@/components/ErrorBoundary';
const DashboardPage = lazy(() => import('@/pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const LandingPage = lazy(() => import('@/pages/LandingPage').then((m) => ({ default: m.LandingPage })));
const BelajarPage = lazy(() => import('@/pages/BelajarPage').then((m) => ({ default: m.BelajarPage })));
const StudySessionPage = lazy(() => import('@/pages/StudySessionPage').then((m) => ({ default: m.StudySessionPage })));
const ReviewPage = lazy(() => import('@/pages/ReviewPage').then((m) => ({ default: m.ReviewPage })));
const JishoPage = lazy(() => import('@/pages/JishoPage').then((m) => ({ default: m.JishoPage })));
const ProgressPage = lazy(() => import('@/pages/ProgressPage').then((m) => ({ default: m.ProgressPage })));
const LoginPage = lazy(() => import('@/pages/LoginPage').then((m) => ({ default: m.LoginPage })));
const AdminDashboardPage = lazy(() => import('@/pages/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage })));
const AdminContentPage = lazy(() => import('@/pages/AdminContentPage').then((m) => ({ default: m.AdminContentPage })));
const ExerciseCatalogPage = lazy(() => import('@/pages/ExercisePages').then((m) => ({ default: m.ExerciseCatalogPage })));
const ExerciseDetailPage = lazy(() => import('@/pages/ExercisePages').then((m) => ({ default: m.ExerciseDetailPage })));
const AttemptPage = lazy(() => import('@/pages/ExercisePages').then((m) => ({ default: m.AttemptPage })));
const AttemptResultPage = lazy(() => import('@/pages/ExercisePages').then((m) => ({ default: m.AttemptResultPage })));

const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation();
  const { token } = useAuthStore();
  const isLoginPage = location.pathname === '/login';
  const isLandingPage = (location.pathname === '/' && !token) || location.pathname === '/landing';
  const isAdminArea = location.pathname.startsWith('/admin');
  const hideNav = location.pathname.startsWith('/study-session') || /^\/attempts\/[^/]+\/?$/.test(location.pathname) || isLoginPage || isLandingPage || isAdminArea;
  const isWide = isAdminArea || isLandingPage;

  return (
    <div className="min-h-screen min-h-[100dvh] bg-warm-50 dark:bg-[#12110E] text-warm-800 dark:text-slate-100 flex flex-col font-sans">
      {!hideNav && <Navbar />}
      <main className={`flex-1 mx-auto w-full ${isLandingPage ? 'p-0 max-w-none' : isWide ? 'px-3 sm:px-4 lg:px-6 pt-4 max-w-[1600px]' : 'px-3 sm:px-4 lg:px-8 pt-2 sm:pt-2.5 max-w-md md:max-w-2xl lg:max-w-5xl'}`}>
        {children}
      </main>
      {!hideNav && <BottomNav />}
    </div>
  );
};

const RootRoute: React.FC = () => {
  const { token } = useAuthStore();
  if (token) {
    return <DashboardPage />;
  }
  return <LandingPage />;
};

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { token } = useAuthStore();
  if (!token) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
};

const AdminRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { token, user } = useAuthStore();
  if (!token) {
    return <Navigate to="/login" replace />;
  }
  if (user?.role !== 'ADMIN') {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
};

const StaffRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { token, user } = useAuthStore();
  if (!token) return <Navigate to="/login" replace />;
  if (!user) return <div className="min-h-[60vh] flex items-center justify-center text-sm text-stone-500">Memuat akses staf...</div>;
  if (!['ADMIN', 'REVIEWER'].includes(user.role?.toUpperCase() ?? '')) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
};

export const App: React.FC = () => {
  const { fetchUser, token } = useAuthStore();
  const activeTrack = useCourseStore((state) => state.activeTrack);
  const setPendingCount = useReviewStore((state) => state.setPendingCount);

  useEffect(() => {
    if (token) {
      fetchUser().catch(() => {});
    }
  }, [token, fetchUser]);

  useEffect(() => {
    if (!token || activeTrack !== 'JA') {
      setPendingCount(0);
      return;
    }
    let cancelled = false;
    const loadReviewCount = async () => {
      try {
        const response = await reviewApi.getStats();
        if (!cancelled) setPendingCount(Number(response.data?.pending_count || 0));
      } catch {
        if (!cancelled) setPendingCount(0);
      }
    };
    void loadReviewCount();
    window.addEventListener('kanarau_progress_updated', loadReviewCount);
    return () => {
      cancelled = true;
      window.removeEventListener('kanarau_progress_updated', loadReviewCount);
    };
  }, [token, activeTrack, setPendingCount]);

  return (
    <ErrorBoundary>
      <BrowserRouter>
        <Layout>
          <Suspense fallback={<div className="min-h-[60vh] flex items-center justify-center text-xs text-stone-500">Loading...</div>}>
            <Routes>
              <Route path="/" element={<RootRoute />} />
              <Route path="/landing" element={<LandingPage />} />
              <Route path="/belajar" element={<ProtectedRoute><BelajarPage /></ProtectedRoute>} />
              <Route path="/study-session/:deckId" element={<ProtectedRoute><StudySessionPage /></ProtectedRoute>} />
              <Route path="/review" element={<ProtectedRoute><ReviewPage /></ProtectedRoute>} />
              <Route path="/jisho" element={<ProtectedRoute><JishoPage /></ProtectedRoute>} />
              <Route path="/progress" element={<ProtectedRoute><ProgressPage /></ProtectedRoute>} />
              <Route path="/exercises" element={<ProtectedRoute><ExerciseCatalogPage /></ProtectedRoute>} />
              <Route path="/exercises/:moduleId" element={<ProtectedRoute><ExerciseDetailPage /></ProtectedRoute>} />
              <Route path="/attempts/:attemptId" element={<ProtectedRoute><AttemptPage /></ProtectedRoute>} />
              <Route path="/attempts/:attemptId/result" element={<ProtectedRoute><AttemptResultPage /></ProtectedRoute>} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/admin" element={<AdminRoute><AdminDashboardPage /></AdminRoute>} />
              <Route path="/admin/content" element={<StaffRoute><AdminContentPage /></StaffRoute>} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </Layout>
      </BrowserRouter>
    </ErrorBoundary>
  );
};

export default App;
