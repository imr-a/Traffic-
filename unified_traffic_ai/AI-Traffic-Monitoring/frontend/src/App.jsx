import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useAuthContext } from './hooks/useAuthContext';
import AuthLayout from './layouts/AuthLayout';
import MainLayout from './layouts/MainLayout';
import { getUsableToken } from './services/session';

const About = lazy(() => import('./pages/About'));
const Analytics = lazy(() => import('./pages/Analytics'));
const TrafficHeatmap = lazy(() => import('./pages/TrafficHeatmap'));
const Cameras = lazy(() => import('./pages/Cameras'));
const Contact = lazy(() => import('./pages/Contact'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Home = lazy(() => import('./pages/Home'));
const LiveCamera = lazy(() => import('./pages/LiveCamera'));
const Login = lazy(() => import('./pages/Login'));
const Register = lazy(() => import('./pages/Register'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'));
const Notifications = lazy(() => import('./pages/Notifications'));
const Profile = lazy(() => import('./pages/Profile'));
const Reports = lazy(() => import('./pages/Reports'));
const Settings = lazy(() => import('./pages/Settings'));
const UploadVideo = lazy(() => import('./pages/UploadVideo'));
const HelmetRiding = lazy(() => import('./pages/HelmetRiding'));
const TrafficRules = lazy(() => import('./pages/TrafficRules'));
const SmartSignal = lazy(() => import('./pages/SmartSignal'));
const Challans = lazy(() => import('./pages/Challans'));
const PrivacyAudit = lazy(() => import('./pages/PrivacyAudit'));
const ResearchLab = lazy(() => import('./pages/ResearchLab'));
const PlateDetection = lazy(() => import('./pages/PlateDetection'));
const DetectionResult = lazy(() => import('./pages/DetectionResult'));
const Violations = lazy(() => import('./pages/Violations'));
const ViolationEvidence = lazy(() => import('./pages/ViolationEvidence'));
const Users = lazy(() => import('./pages/Users'));
const Yolo11Analysis = lazy(() => import('./pages/Yolo11Analysis'));

function PageLoading() {
  return <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: '#070b14', color: '#a8c4ff', fontSize: '.85rem', letterSpacing: '.04em' }}>Loading workspace…</div>;
}

function ProtectedRoute({ children }) {
  const { isAuthenticated } = useAuthContext();
  const hasToken = Boolean(getUsableToken());
  return (isAuthenticated || hasToken) ? children : <Navigate to="/login" replace />;
}

function RoleRoute({ roles, children }) {
  const { user } = useAuthContext();
  const role = user?.role || 'Viewer';
  return roles.includes(role) ? children : <Navigate to="/dashboard" replace />;
}


function NotFound() {
  return <div style={{ minHeight: 'calc(100vh - 68px)', display: 'grid', placeItems: 'center', padding: '2rem', textAlign: 'center', color: 'var(--text-primary)' }}><div><h1>Page not found</h1><p style={{ color: 'var(--text-secondary)' }}>The page you requested does not exist.</p><a href="/" style={{ color: '#60a5fa', fontWeight: 700 }}>Return home</a></div></div>;
}

function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<PageLoading />}>
      <Routes>
        <Route element={<AuthLayout />}>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
        </Route>

        <Route element={<MainLayout />}>
          <Route path="/" element={<Home />} />
          <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
          <Route path="/camera" element={<ProtectedRoute><RoleRoute roles={['Admin', 'Operator']}><LiveCamera /></RoleRoute></ProtectedRoute>} />
          <Route path="/upload" element={<ProtectedRoute><RoleRoute roles={['Admin', 'Operator']}><UploadVideo /></RoleRoute></ProtectedRoute>} />
          <Route path="/helmet-riding" element={<ProtectedRoute><RoleRoute roles={['Admin', 'Operator']}><HelmetRiding /></RoleRoute></ProtectedRoute>} />
          <Route path="/traffic-rules" element={<ProtectedRoute><RoleRoute roles={['Admin', 'Operator']}><TrafficRules /></RoleRoute></ProtectedRoute>} />
          <Route path="/smart-signal" element={<ProtectedRoute><RoleRoute roles={['Admin', 'Operator']}><SmartSignal /></RoleRoute></ProtectedRoute>} />
          <Route path="/challans" element={<ProtectedRoute><RoleRoute roles={['Admin', 'Operator']}><Challans /></RoleRoute></ProtectedRoute>} />
          <Route path="/privacy" element={<ProtectedRoute><RoleRoute roles={['Admin', 'Operator']}><PrivacyAudit /></RoleRoute></ProtectedRoute>} />
          <Route path="/research" element={<ProtectedRoute><ResearchLab /></ProtectedRoute>} />
          <Route path="/plate-detection" element={<ProtectedRoute><RoleRoute roles={['Admin', 'Operator']}><PlateDetection /></RoleRoute></ProtectedRoute>} />
          <Route path="/detection" element={<ProtectedRoute><DetectionResult /></ProtectedRoute>} />
          <Route path="/yolo11-analysis" element={<ProtectedRoute><RoleRoute roles={['Admin', 'Operator']}><Yolo11Analysis /></RoleRoute></ProtectedRoute>} />
          <Route path="/violations" element={<ProtectedRoute><Violations /></ProtectedRoute>} />
          <Route path="/violations/:id" element={<ProtectedRoute><ViolationEvidence /></ProtectedRoute>} />
          <Route path="/reports" element={<ProtectedRoute><Reports /></ProtectedRoute>} />
          <Route path="/users" element={<ProtectedRoute><RoleRoute roles={['Admin']}><Users /></RoleRoute></ProtectedRoute>} />
          <Route path="/analytics" element={<ProtectedRoute><Analytics /></ProtectedRoute>} />
          <Route path="/heatmap" element={<ProtectedRoute><TrafficHeatmap /></ProtectedRoute>} />
          <Route path="/cameras" element={<ProtectedRoute><RoleRoute roles={['Admin']}><Cameras /></RoleRoute></ProtectedRoute>} />
          <Route path="/notifications" element={<ProtectedRoute><Notifications /></ProtectedRoute>} />
          <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
          <Route path="/settings" element={<ProtectedRoute><RoleRoute roles={['Admin']}><Settings /></RoleRoute></ProtectedRoute>} />
          <Route path="/about" element={<About />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
      </Suspense>
    </BrowserRouter>
  );
}

export default App;
