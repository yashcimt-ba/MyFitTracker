import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import SiteFooter from './components/SiteFooter';
import { Button, Spinner } from './components/ui';
import { useProfile } from './api/queries';
import { useAuth } from './hooks/useAuth';
import { isSupabaseConfigured } from './lib/supabase';
import AuthPage from './pages/AuthPage';
import SetupRequired from './pages/SetupRequired';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const FoodDiary = lazy(() => import('./pages/FoodDiary'));
const FoodLibrary = lazy(() => import('./pages/FoodLibrary'));
const ExcelImport = lazy(() => import('./pages/ExcelImport'));
const GymPlan = lazy(() => import('./pages/GymPlan'));
const ActivitySteps = lazy(() => import('./pages/ActivitySteps'));
const Reports = lazy(() => import('./pages/Reports'));
const SleepEnergy = lazy(() => import('./pages/SleepEnergy'));
const WaterIntake = lazy(() => import('./pages/WaterIntake'));
const MedicineIntake = lazy(() => import('./pages/MedicineIntake'));
const Goals = lazy(() => import('./pages/Goals'));
const Settings = lazy(() => import('./pages/Settings'));
const ProfileHub = lazy(() => import('./pages/ProfileHub'));

export default function App() {
  const { user, loading, recovering } = useAuth();
  const profile = useProfile();

  if (!isSupabaseConfigured) return <SetupRequired />;
  if (loading) return <div className="flex min-h-screen flex-col"><div className="flex flex-1 items-center justify-center"><Spinner /></div><SiteFooter /></div>;
  if (user && profile.isPending) return <div className="flex min-h-screen flex-col"><div className="flex flex-1 items-center justify-center"><Spinner label="Checking account access…" /></div><SiteFooter /></div>;
  if (user && profile.isError) return <div className="flex min-h-screen flex-col"><div className="flex flex-1 flex-col items-center justify-center gap-3 px-4 text-center"><p className="font-semibold">Unable to verify account access.</p><Button variant="secondary" onClick={() => void profile.refetch()}>Try again</Button></div><SiteFooter /></div>;
  if (user && profile.data?.is_blocked) return <div className="flex min-h-screen flex-col"><main className="flex flex-1 items-center justify-center px-4"><section className="card max-w-md p-6 text-center"><h1 className="text-xl font-bold">Account blocked</h1><p className="mt-2 text-sm text-gray-500">This account is currently blocked from accessing MyFit Tracker. Contact Yash Patel if you believe this is a mistake.</p></section></main><SiteFooter /></div>;
  if (!user || recovering) return <AuthPage />;

  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center"><Spinner /></div>}>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="diary" element={<FoodDiary />} />
          <Route path="foods" element={<FoodLibrary />} />
          <Route path="import" element={<ExcelImport />} />
          <Route path="gym-plan" element={<GymPlan />} />
          <Route path="workouts" element={<Navigate to="/gym-plan" replace />} />
          <Route path="workout-master" element={<Navigate to="/gym-plan" replace />} />
          <Route path="activity" element={<ActivitySteps />} />
          <Route path="reports" element={<Reports />} />
          <Route path="sleep" element={<SleepEnergy />} />
          <Route path="water" element={<WaterIntake />} />
          <Route path="medicines" element={<MedicineIntake />} />
          <Route path="goals" element={<Goals />} />
          <Route path="settings" element={<Settings />} />
          <Route path="profile" element={<ProfileHub />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
