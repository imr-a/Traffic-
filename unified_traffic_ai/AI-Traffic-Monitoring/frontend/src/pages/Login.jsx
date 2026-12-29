import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { login as loginUser, loginWithFirebase } from '../services/authService';
import { getRedirectGoogleToken, observeGoogleSession, signInWithGoogle } from '../services/firebase';
import { useAuthContext } from '../hooks/useAuthContext';
import { getUsableToken } from '../services/session';
import api from '../services/api';
import './Login.css';

const IconEye = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);

const IconEyeOff = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
    <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
    <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
    <line x1="2" x2="22" y1="2" y2="22" />
  </svg>
);

const IconCheck = () => (
  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M20 6 9 17l-5-5" />
  </svg>
);

const IconFeed = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="2" />
    <path d="M16.24 7.76a6 6 0 0 1 0 8.49m-8.48-.01a6 6 0 0 1 0-8.49m11.31-2.82a10 10 0 0 1 0 14.14m-14.14 0a10 10 0 0 1 0-14.14" />
  </svg>
);

const IconCpu = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
  </svg>
);

const IconReport = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <path d="M14 2v6h6M8 13h8M8 17h5" />
  </svg>
);

const PLATFORM_MODULES = [
  'ANPR OCR',
  'Helmet AI',
  'Speed & Signal',
  'Traffic Heatmap',
  'e-Challan',
];

function AnimatedTrafficBackdrop({ onlineCams, totalCams }) {
  const cam1Online = onlineCams == null ? true : onlineCams >= 1;
  const cam2Online = onlineCams == null ? true : onlineCams >= 2;
  const cam3Online = onlineCams == null || totalCams == null ? false : onlineCams >= Math.min(3, totalCams);

  return (
    <div className="traffic-backdrop" aria-hidden="true">
      <svg className="traffic-map-svg" viewBox="0 0 900 900" preserveAspectRatio="xMidYMid slice">
        <defs>
          <pattern id="cityGrid" width="48" height="48" patternUnits="userSpaceOnUse">
            <path d="M 48 0 L 0 0 0 48" fill="none" stroke="rgba(56, 189, 248, 0.065)" strokeWidth="1" />
          </pattern>
          <filter id="laneGlow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="3.2" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <radialGradient id="junctionGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="rgba(6, 214, 232, 0.22)" />
            <stop offset="100%" stopColor="rgba(6, 214, 232, 0)" />
          </radialGradient>
        </defs>

        {/* Smart-city block grid */}
        <rect width="900" height="900" fill="url(#cityGrid)" />

        {/* Subtle city building footprints */}
        <g fill="rgba(15, 33, 68, 0.55)" stroke="rgba(56, 189, 248, 0.08)" strokeWidth="1">
          <rect x="70" y="90" width="90" height="60" rx="6" />
          <rect x="190" y="90" width="110" height="60" rx="6" />
          <rect x="70" y="185" width="125" height="80" rx="6" />
          <rect x="655" y="100" width="150" height="75" rx="6" />
          <rect x="670" y="210" width="95" height="65" rx="6" />
          <rect x="85" y="545" width="110" height="90" rx="6" />
          <rect x="220" y="560" width="95" height="70" rx="6" />
          <rect x="650" y="655" width="140" height="80" rx="6" />
          <rect x="440" y="720" width="105" height="70" rx="6" />
        </g>

        {/* Central highway ambient aura */}
        <circle cx="585" cy="495" r="210" fill="url(#junctionGlow)" />

        {/* Main road asphalt corridors */}
        <g fill="none" stroke="rgba(11, 24, 52, 0.9)" strokeLinecap="round">
          {/* Primary horizontal arterial */}
          <path d="M -40 495 C 210 495, 320 450, 585 495 C 740 520, 820 470, 940 455" strokeWidth="44" />
          {/* Primary vertical expressway */}
          <path d="M 585 -40 C 585 180, 550 320, 585 495 C 615 650, 560 760, 555 940" strokeWidth="40" />
          {/* Diagonal bypass corridor */}
          <path d="M -40 240 C 160 270, 380 350, 585 495 C 700 580, 790 690, 940 810" strokeWidth="26" />
          {/* Upper curved interchange */}
          <path d="M 240 -40 C 290 140, 420 220, 585 240 C 730 258, 820 215, 940 185" strokeWidth="24" />
        </g>

        {/* Crisp road shoulder borders */}
        <g fill="none" stroke="rgba(56, 189, 248, 0.16)" strokeWidth="1.2">
          <path d="M -40 495 C 210 495, 320 450, 585 495 C 740 520, 820 470, 940 455" strokeDasharray="6 10" />
          <path d="M 585 -40 C 585 180, 550 320, 585 495 C 615 650, 560 760, 555 940" strokeDasharray="6 10" />
          <path d="M -40 240 C 160 270, 380 350, 585 495 C 700 580, 790 690, 940 810" strokeDasharray="5 9" />
          <path d="M 240 -40 C 290 140, 420 220, 585 240 C 730 258, 820 215, 940 185" strokeDasharray="5 9" />
        </g>

        {/* Moving glowing vehicle light trails (Headlights cyan/white, Taillights rose/amber) */}
        <g fill="none" strokeLinecap="round" filter="url(#laneGlow)">
          {/* Horizontal westbound cyan headlights */}
          <path
            className="flow-trail flow-fast"
            d="M -40 484 C 210 484, 320 439, 585 484 C 740 509, 820 459, 940 444"
            stroke="#06D6E8"
            strokeWidth="2.8"
            strokeDasharray="54 240"
          />
          <path
            className="flow-trail flow-slow"
            d="M -40 484 C 210 484, 320 439, 585 484 C 740 509, 820 459, 940 444"
            stroke="#e0f2fe"
            strokeWidth="2"
            strokeDasharray="24 310"
          />
          {/* Horizontal eastbound rose taillights */}
          <path
            className="flow-trail flow-rev-med"
            d="M -40 506 C 210 506, 320 461, 585 506 C 740 531, 820 481, 940 466"
            stroke="#F43F5E"
            strokeWidth="2.6"
            strokeDasharray="48 220"
          />
          <path
            className="flow-trail flow-rev-slow"
            d="M -40 506 C 210 506, 320 461, 585 506 C 740 531, 820 481, 940 466"
            stroke="#F59E0B"
            strokeWidth="2"
            strokeDasharray="22 290"
          />

          {/* Vertical northbound cyan */}
          <path
            className="flow-trail flow-med"
            d="M 575 -40 C 575 180, 540 320, 575 495 C 605 650, 550 760, 545 940"
            stroke="#398BFF"
            strokeWidth="2.6"
            strokeDasharray="46 210"
          />
          {/* Vertical southbound amber/rose */}
          <path
            className="flow-trail flow-rev-fast"
            d="M 595 -40 C 595 180, 560 320, 595 495 C 625 650, 570 760, 565 940"
            stroke="#F43F5E"
            strokeWidth="2.3"
            strokeDasharray="36 250"
          />

          {/* Diagonal bypass cyan flow */}
          <path
            className="flow-trail flow-diag"
            d="M -40 240 C 160 270, 380 350, 585 495 C 700 580, 790 690, 940 810"
            stroke="#06D6E8"
            strokeWidth="2.2"
            strokeDasharray="42 260"
          />
          {/* Upper interchange amber flow */}
          <path
            className="flow-trail flow-rev-diag"
            d="M 240 -40 C 290 140, 420 220, 585 240 C 730 258, 820 215, 940 185"
            stroke="#F59E0B"
            strokeWidth="2"
            strokeDasharray="32 230"
          />
        </g>

        {/* Camera Junction Nodes (reflect real backend online count) */}
        <g>
          <g transform="translate(585, 240)">
            <circle r="18" fill={cam1Online ? 'rgba(16,185,129,0.16)' : 'rgba(244,63,94,0.16)'} className="cam-ring-pulse" />
            <circle r="6" fill={cam1Online ? '#10B981' : '#F43F5E'} stroke="#071229" strokeWidth="2" />
            <text x="14" y="4" fill="#cbd5e1" fontSize="11" fontFamily="ui-monospace, monospace" fontWeight="700">CAM-01</text>
          </g>
          <g transform="translate(505, 438)">
            <circle r="16" fill={cam2Online ? 'rgba(16,185,129,0.16)' : 'rgba(244,63,94,0.16)'} className="cam-ring-pulse delay-1" />
            <circle r="5.5" fill={cam2Online ? '#10B981' : '#F43F5E'} stroke="#071229" strokeWidth="2" />
            <text x="12" y="4" fill="#cbd5e1" fontSize="11" fontFamily="ui-monospace, monospace" fontWeight="700">CAM-02</text>
          </g>
          <g transform="translate(755, 650)">
            <circle r="16" fill={cam3Online ? 'rgba(16,185,129,0.16)' : 'rgba(245,158,11,0.18)'} className="cam-ring-pulse delay-2" />
            <circle r="5.5" fill={cam3Online ? '#10B981' : '#F59E0B'} stroke="#071229" strokeWidth="2" />
            <text x="-58" y="4" fill="#94a3b8" fontSize="11" fontFamily="ui-monospace, monospace" fontWeight="700">CAM-03</text>
          </g>
        </g>
      </svg>

      {/* Readability gradient overlay */}
      <div className="traffic-backdrop-scrim" />
    </div>
  );
}

export default function Login() {
  const navigate = useNavigate();
  const { login, isAuthenticated } = useAuthContext();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [summary, setSummary] = useState(null);
  const completingGoogleLogin = useRef(false);

  useEffect(() => {
    if (isAuthenticated || Boolean(getUsableToken())) {
      navigate('/dashboard', { replace: true });
    }
  }, [isAuthenticated, navigate]);

  useEffect(() => {
    const saved = localStorage.getItem('rememberedEmail');
    if (saved) { setEmail(saved); setRemember(true); }
  }, []);

  useEffect(() => {
    let active = true;
    api.get('/public/summary')
      .then((res) => { if (active && res.data) setSummary(res.data); })
      .catch(() => { /* silent — optional live telemetry */ });
    return () => { active = false; };
  }, []);

  const completeGoogleLogin = useCallback(async (idToken) => {
    if (!idToken || completingGoogleLogin.current) return;
    completingGoogleLogin.current = true;
    setGoogleLoading(true);
    try {
      const response = await loginWithFirebase(idToken);
      if (response && response.token) {
        login(response.user, response.token);
        navigate('/dashboard', { replace: true });
      } else {
        throw new Error(response?.error || 'Could not authenticate Google account');
      }
    } catch (requestError) {
      completingGoogleLogin.current = false;
      setError(requestError.response?.data?.error || requestError.message || 'Google sign-in could not be completed.');
    } finally {
      setGoogleLoading(false);
    }
  }, [login, navigate]);

  useEffect(() => {
    const finishRedirectLogin = async () => {
      try {
        const idToken = await getRedirectGoogleToken();
        if (idToken) await completeGoogleLogin(idToken);
      } catch (requestError) {
        setError(requestError.message || 'Google sign-in could not be completed.');
      }
    };
    finishRedirectLogin();
  }, [completeGoogleLogin]);

  useEffect(() => {
    let mounted = true;
    const unsubscribe = observeGoogleSession(async (firebaseUser) => {
      if (!mounted || !firebaseUser || completingGoogleLogin.current) return;
      try {
        const idToken = await firebaseUser.getIdToken(true);
        if (mounted) await completeGoogleLogin(idToken);
      } catch (requestError) {
        if (mounted) setError(requestError.message || 'Google sign-in could not be completed.');
      }
    });
    return () => { mounted = false; unsubscribe(); };
  }, [completeGoogleLogin]);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (!email || !password) { setError('Enter your email address and password to continue.'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setError('Enter a valid email address.'); return; }
    setLoading(true);
    try {
      const response = await loginUser(email, password);
      if (response && response.token) {
        login(response.user, response.token);
        if (remember) localStorage.setItem('rememberedEmail', email);
        else localStorage.removeItem('rememberedEmail');
        navigate('/dashboard', { replace: true });
      } else {
        throw new Error(response?.error || 'Sign in failed');
      }
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'Unable to sign in. Please check your credentials and try again.');
    } finally { setLoading(false); }
  };

  const googleSubmit = async () => {
    setError('');
    try {
      setGoogleLoading(true);
      const idToken = await signInWithGoogle();
      if (idToken) {
        await completeGoogleLogin(idToken);
      }
    } catch (requestError) {
      const firebaseCode = requestError?.code;
      if (firebaseCode === 'auth/configuration-not-found') {
        setError('Google sign-in is not enabled in this Firebase project yet. Enable Firebase Authentication and the Google provider, then try again.');
      } else if (firebaseCode === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
        setError(`Domain "${host}" is not authorized in Firebase. Add "${host}" in Firebase Console → Authentication → Settings → Authorized domains.`);
      } else if (firebaseCode === 'auth/popup-closed-by-user') {
        setError('Google sign-in was cancelled before completing. Please try again and keep the popup open until sign-in finishes.');
      } else if (firebaseCode === 'auth/popup-blocked') {
        setError('Popup was blocked by the browser. Allow popups for this site and try again.');
      } else {
        setError(requestError.response?.data?.error || requestError.message || 'Google sign-in could not be completed.');
      }
    } finally { setGoogleLoading(false); }
  };

  const onlineCams = summary?.camerasOnline ?? null;
  const totalCams = summary?.camerasTotal ?? null;
  const totalEvents = summary?.totalViolations ?? null;
  const cpuFps = summary?.cpuFps ?? null;
  const healthPct = summary?.cameraHealthPct ?? (totalCams ? Math.round((onlineCams / totalCams) * 100) : 0);

  return (
    <main className="login-page">
      <section className="login-visual">
        <AnimatedTrafficBackdrop onlineCams={onlineCams} totalCams={totalCams} />

        <div className="login-visual-top">
          <Link className="login-brand" to="/">
            <span className="brand-badge" aria-hidden="true">T</span>
            <span>
              <strong>Traffic<span>OS</span></strong>
              <small>Traffic intelligence platform</small>
            </span>
          </Link>
          <span className="visual-disclosure">System Visual · Stylized Map</span>
        </div>

        <div className="login-copy">
          <p className="login-eyebrow"><i aria-hidden="true" /> OPERATIONAL INTELLIGENCE</p>
          <h1>See the road.<br /><em>Act with confidence.</em></h1>
          <p>One secure workspace for monitoring live traffic flows, reviewing violations, and coordinating safer junctions.</p>

          {/* Real Live 3-Tile Telemetry HUD */}
          {onlineCams != null && totalCams != null && (
            <div className="login-hud-grid" aria-label="Live backend telemetry">
              <div className="hud-tile">
                <small>Feeds Online</small>
                <strong className="hud-emerald">{onlineCams}/{totalCams}</strong>
                <div className="hud-bar"><span style={{ width: `${Math.min(100, healthPct)}%` }} /></div>
              </div>
              <div className="hud-tile">
                <small>Logged Events</small>
                <strong className="hud-cyan">{totalEvents ?? 0}</strong>
                <span className="hud-sub">Live DB count</span>
              </div>
              <div className="hud-tile">
                <small>Local CPU</small>
                <strong className="hud-blue">{cpuFps != null ? `${cpuFps}` : '—'}<em> FPS</em></strong>
                <span className="hud-sub">YOLOv8n bench</span>
              </div>
            </div>
          )}
        </div>

        {/* Tactical Junction Radar + Mini Traffic Signal Cycle */}
        <div className="login-orbit" aria-hidden="true">
          <div className="radar-sweep" />
          <div className="orbit-line one" />
          <div className="orbit-line two" />
          <div className="orbit-node node-one"><IconFeed /><span>Live feeds</span></div>
          <div className="orbit-node node-two"><IconCpu /><span>AI engine</span></div>
          <div className="orbit-node node-three"><IconReport /><span>Reports</span></div>
          <div className="orbit-center">
            <div className="mini-signal-lights">
              <i className="sig-r" />
              <i className="sig-y" />
              <i className="sig-g" />
            </div>
            <b>Network<br />secure</b>
          </div>
        </div>

        {/* Bottom Modules Strip */}
        <div className="login-visual-bottom">
          <div className="module-chips">
            {PLATFORM_MODULES.map((mod) => (
              <span key={mod}>{mod}</span>
            ))}
          </div>
          <div className="login-trust">
            <div>
              <i><IconCheck /></i>
              <span><strong>Role-aware access</strong><small>Admin · Operator · Viewer</small></span>
            </div>
            <div>
              <i><IconCheck /></i>
              <span><strong>Audit traceable</strong><small>Real detections &amp; e-Challan logs</small></span>
            </div>
          </div>
        </div>
      </section>

      <section className="login-access">
        <div className="access-top">
          <Link to="/" className="back-home">← Back to platform</Link>
          <span className="secure-session"><i aria-hidden="true" /> Secure session</span>
        </div>

        <div className="login-form-card">
          <span className="hud-corner tl" aria-hidden="true" />
          <span className="hud-corner tr" aria-hidden="true" />
          <span className="hud-corner bl" aria-hidden="true" />
          <span className="hud-corner br" aria-hidden="true" />

          <p className="login-eyebrow form-eyebrow">WELCOME BACK</p>
          <h2>Sign in to TrafficOS</h2>
          <p className="login-subtitle">Use your authorized account to access the operations workspace.</p>

          {error && <div className="login-error" role="alert">⚠ {error}</div>}

          <form onSubmit={submit}>
            <label className="form-label">
              Email address
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="name@organization.com"
                autoComplete="email"
              />
            </label>

            <label className="form-label">
              Password
              <div className="password-field">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  onKeyUp={(e) => setCapsLockOn(e.getModifierState('CapsLock'))}
                  onBlur={() => setCapsLockOn(false)}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  className="pw-toggle"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  title={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <IconEyeOff /> : <IconEye />}
                </button>
              </div>
              {capsLockOn && <span className="caps-hint">Caps Lock is on</span>}
            </label>

            <div className="login-options">
              <label className="remember-option">
                <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} />
                <span className="custom-check" aria-hidden="true">{remember ? <IconCheck /> : null}</span>
                <span>Remember this device</span>
              </label>
              <Link to="/forgot-password">Forgot password?</Link>
            </div>

            <button className="login-submit" disabled={loading}>
              {loading ? (
                <>
                  <span className="login-spinner" aria-hidden="true" />
                  <span>Signing in…</span>
                </>
              ) : (
                <>
                  <span>Sign in securely</span>
                  <span className="submit-arrow" aria-hidden="true">→</span>
                </>
              )}
            </button>
          </form>

          <div className="login-divider"><span>OR</span></div>

          <button type="button" className="google-login" onClick={googleSubmit} disabled={googleLoading}>
            {googleLoading ? (
              <span className="login-spinner dark" aria-hidden="true" />
            ) : (
              <b aria-hidden="true">G</b>
            )}
            <span>{googleLoading ? 'Connecting Google…' : 'Continue with Google'}</span>
          </button>

          <p className="login-help">
            Need access to the platform? <a href="mailto:admin@example.com">Contact your administrator</a>
          </p>
        </div>

        <footer className="login-footer">
          <span>© {new Date().getFullYear()} TrafficOS</span>
          <span>Privacy &amp; security</span>
        </footer>
      </section>
    </main>
  );
}
