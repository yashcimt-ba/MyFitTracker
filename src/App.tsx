import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import { Spinner } from './components/ui';
import { useAuth } from './hooks/useAuth';
import { isSupabaseConfigured } from './lib/supabase';
import AuthPage from './pages/AuthPage';
import SetupRequired from './pages/SetupRequired';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const FoodDiary = lazy(() => import('./pages/FoodDiary'));
const FoodLibrary = lazy(() => import('./pages/FoodLibrary'));
const ExcelImport = lazy(() => import('./pages/ExcelImport'));
const WorkoutLogs = lazy(() => import('./pages/WorkoutLogs'));
const WorkoutMaster = lazy(() => import('./pages/WorkoutMaster'));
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

  if (!isSupabaseConfigured) return <SetupRequired />;
  if (loading) return <div className="flex min-h-screen items-center justify-center"><Spinner /></div>;
  if (!user || recovering) return <AuthPage />;

  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center"><Spinner /></div>}>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="diary" element={<FoodDiary />} />
          <Route path="foods" element={<FoodLibrary />} />
          <Route path="import" element={<ExcelImport />} />
          <Route path="workouts" element={<WorkoutLogs />} />
          <Route path="gym-plan" element={<GymPlan />} />
          <Route path="workout-master" element={<WorkoutMaster />} />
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
