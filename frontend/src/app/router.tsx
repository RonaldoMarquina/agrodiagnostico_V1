import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { RequireAdmin, RequireAuth } from './guards/RouteGuards';
import { AdminLayout } from './layouts/AdminLayout';
import { PublicLayout } from './layouts/PublicLayout';
import { UserLayout } from './layouts/UserLayout';
import { LoginPage } from '../features/auth/LoginPage';
import { PasswordRecoveryPage } from '../features/auth/PasswordRecoveryPage';
import { PasswordResetPage } from '../features/auth/PasswordResetPage';
import { RegisterPage } from '../features/auth/RegisterPage';
import { VerifyEmailPage } from '../features/auth/VerifyEmailPage';
import { HomePage } from '../features/dashboard/HomePage';
import { DiagnosisDetailPage } from '../features/diagnoses/DiagnosisDetailPage';
import { NewDiagnosisPage } from '../features/diagnoses/NewDiagnosisPage';
import { AccountPage } from '../features/account/AccountPage';
import { HelpPage } from '../features/help/HelpPage';
import { HistoryPage } from '../features/history/HistoryPage';
import { NotificationsPage } from '../features/notifications/NotificationsPage';
import { LandingPage } from '../features/public/LandingPage';
import { LoadingState } from '../shared/ui/StateViews';

const AdminDashboardPage = lazy(() => import('../features/admin/AdminDashboardPage'));
const AdminUsersPage = lazy(() => import('../features/admin/AdminUsersPage'));
const AdminDiagnosesPage = lazy(() => import('../features/admin/AdminDiagnosesPage'));
const AdminCatalogPage = lazy(() => import('../features/admin/AdminCatalogPage'));
const AdminRecommendationsPage = lazy(() => import('../features/admin/AdminRecommendationsPage'));
const AdminAuditPage = lazy(() => import('../features/admin/AdminAuditPage'));
const AdminModelsPage = lazy(() => import('../features/admin/AdminModelsPage'));
const AdminMonitoringPage = lazy(() => import('../features/admin/AdminMonitoringPage'));

export function AppRoutes() {
  return (
    <Routes>
      {/* Rutas públicas (pantallas 1 a 5) */}
      <Route element={<PublicLayout />}>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/registro" element={<RegisterPage />} />
        <Route path="/verificar-correo" element={<VerifyEmailPage />} />
        <Route path="/recuperar-contrasena" element={<PasswordRecoveryPage />} />
        <Route path="/restablecer-contrasena" element={<PasswordResetPage />} />
      </Route>

      {/* Rutas privadas del agricultor (pantallas 6 a 12) */}
      <Route element={<RequireAuth />}>
        <Route element={<UserLayout />}>
          <Route path="/inicio" element={<HomePage />} />
          <Route path="/diagnosticos/nuevo" element={<NewDiagnosisPage />} />
          <Route path="/diagnosticos/:id" element={<DiagnosisDetailPage />} />
          <Route path="/historial" element={<HistoryPage />} />
          <Route path="/notificaciones" element={<NotificationsPage />} />
          <Route path="/cuenta" element={<AccountPage />} />
          <Route path="/ayuda" element={<HelpPage />} />
        </Route>
      </Route>

      {/* Rutas administrativas con carga diferida (pantallas 13 a 20) */}
      <Route element={<RequireAdmin />}>
        <Route element={<AdminLayout />}>
          <Route
            path="/admin"
            element={
              <Suspense fallback={<LoadingState label="Cargando panel administrativo..." />}>
                <AdminDashboardPage />
              </Suspense>
            }
          />
          <Route
            path="/admin/usuarios"
            element={
              <Suspense fallback={<LoadingState label="Cargando gestión de usuarios..." />}>
                <AdminUsersPage />
              </Suspense>
            }
          />
          <Route
            path="/admin/diagnosticos"
            element={
              <Suspense fallback={<LoadingState label="Cargando supervisión de diagnósticos..." />}>
                <AdminDiagnosesPage />
              </Suspense>
            }
          />
          <Route
            path="/admin/catalogo"
            element={
              <Suspense fallback={<LoadingState label="Cargando catálogo agrícola..." />}>
                <AdminCatalogPage />
              </Suspense>
            }
          />
          <Route
            path="/admin/recomendaciones"
            element={
              <Suspense fallback={<LoadingState label="Cargando recomendaciones..." />}>
                <AdminRecommendationsPage />
              </Suspense>
            }
          />
          <Route
            path="/admin/auditoria"
            element={
              <Suspense fallback={<LoadingState label="Cargando auditoría..." />}>
                <AdminAuditPage />
              </Suspense>
            }
          />
          <Route
            path="/admin/modelos"
            element={
              <Suspense fallback={<LoadingState label="Cargando modelos IA..." />}>
                <AdminModelsPage />
              </Suspense>
            }
          />
          <Route
            path="/admin/monitoreo"
            element={
              <Suspense fallback={<LoadingState label="Cargando monitoreo operativo..." />}>
                <AdminMonitoringPage />
              </Suspense>
            }
          />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
