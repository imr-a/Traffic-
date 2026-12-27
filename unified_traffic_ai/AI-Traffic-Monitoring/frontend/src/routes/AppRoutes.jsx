import { Routes, Route, Navigate } from 'react-router-dom';
import MainLayout from '../layouts/MainLayout';
import AuthLayout from '../layouts/AuthLayout';
import Home from '../pages/Home';
import Dashboard from '../pages/Dashboard';
import LiveCamera from '../pages/LiveCamera';
import UploadVideo from '../pages/UploadVideo';
import HelmetRiding from '../pages/HelmetRiding';
import TrafficRules from '../pages/TrafficRules';
import SmartSignal from '../pages/SmartSignal';
import Challans from '../pages/Challans';
import PrivacyAudit from '../pages/PrivacyAudit';
import ResearchLab from '../pages/ResearchLab';
import PlateDetection from '../pages/PlateDetection';
import Violations from '../pages/Violations';
import Reports from '../pages/Reports';
import Settings from '../pages/Settings';
import About from '../pages/About';
import Login from '../pages/Login';
import Yolo11Analysis from '../pages/Yolo11Analysis';
import Analytics from '../pages/Analytics';
import TrafficHeatmap from '../pages/TrafficHeatmap';
import Cameras from '../pages/Cameras';
import Notifications from '../pages/Notifications';
import Users from '../pages/Users';
import { useAuthContext } from '../hooks/useAuthContext';
import { getUsableToken } from '../services/session';

const ProtectedRoute = ({ children }) => {
  const { isAuthenticated } = useAuthContext();
  const hasToken = Boolean(getUsableToken());
  return (isAuthenticated || hasToken) ? children : <Navigate to="/login" replace />;
};


const AppRoutes = () => {
  return (
    <Routes>
      <Route element={<AuthLayout />}>
        <Route path="/login" element={<Login />} />
      </Route>

      <Route element={<MainLayout />}>
        <Route path="/" element={<Home />} />
        <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
        <Route path="/live" element={<ProtectedRoute><LiveCamera /></ProtectedRoute>} />
        <Route path="/camera" element={<ProtectedRoute><LiveCamera /></ProtectedRoute>} />
        <Route path="/upload" element={<ProtectedRoute><UploadVideo /></ProtectedRoute>} />
        <Route path="/helmet-riding" element={<ProtectedRoute><HelmetRiding /></ProtectedRoute>} />
        <Route path="/traffic-rules" element={<ProtectedRoute><TrafficRules /></ProtectedRoute>} />
        <Route path="/smart-signal" element={<ProtectedRoute><SmartSignal /></ProtectedRoute>} />
        <Route path="/challans" element={<ProtectedRoute><Challans /></ProtectedRoute>} />
        <Route path="/privacy" element={<ProtectedRoute><PrivacyAudit /></ProtectedRoute>} />
        <Route path="/research" element={<ProtectedRoute><ResearchLab /></ProtectedRoute>} />
        <Route path="/plate-detection" element={<ProtectedRoute><PlateDetection /></ProtectedRoute>} />
        <Route path="/yolo11-analysis" element={<ProtectedRoute><Yolo11Analysis /></ProtectedRoute>} />
        <Route path="/violations" element={<ProtectedRoute><Violations /></ProtectedRoute>} />
        <Route path="/reports" element={<ProtectedRoute><Reports /></ProtectedRoute>} />
        <Route path="/analytics" element={<ProtectedRoute><Analytics /></ProtectedRoute>} />
        <Route path="/heatmap" element={<ProtectedRoute><TrafficHeatmap /></ProtectedRoute>} />
        <Route path="/cameras" element={<ProtectedRoute><Cameras /></ProtectedRoute>} />
        <Route path="/notifications" element={<ProtectedRoute><Notifications /></ProtectedRoute>} />
        <Route path="/users" element={<ProtectedRoute><Users /></ProtectedRoute>} />
        <Route path="/settings" element={<ProtectedRoute><Settings /></ProtectedRoute>} />
        <Route path="/about" element={<About />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};

export default AppRoutes;
