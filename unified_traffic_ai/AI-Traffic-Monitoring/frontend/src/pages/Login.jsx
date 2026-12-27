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
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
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
      .catch(() => { /* silent — optional live pill */ });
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
        setError('This local address is not authorized in Firebase. Add localhost and 127.0.0.1 to Firebase Authentication authorized domains.');
      } else {
        setError(requestError.response?.data?.error || requestError.message || 'Google sign-in could not be completed.');
      }
    } finally { setGoogleLoading(false); }
  };

  const onlineCams = summary?.onlineCameras ?? summary?.camerasOnline ?? null;
  const totalCams = summary?.totalCameras ?? summary?.camerasTotal ?? null;
  const totalEvents = summary?.totalViolations ?? summary?.violationsCount ?? null;

  return (
    <main className="login-page">
      <section className="login-visual">
        <Link className="login-brand" to="/">
          <span className="brand-badge" aria-hidden="true">T</span>
          <span>
            <strong>Traffic<span>OS</span></strong>
            <small>Traffic intelligence platform</small>
          </span>
        </Link>

        <div className="login-copy">
          <p className="login-eyebrow"><i aria-hidden="true" /> OPERATIONAL INTELLIGENCE</p>
          <h1>See the road.<br /><em>Act with confidence.</em></h1>
          <p>One secure workspace for monitoring traffic, reviewing events, and managing the systems behind safer roads.</p>

          {onlineCams != null && totalCams != null && (
            <div className="login-live-telemetry">
              <span className="tele-dot" aria-hidden="true" />
              <span><strong>{onlineCams}/{totalCams}</strong> feeds online</span>
              {totalEvents != null && (
                <>
                  <span className="tele-sep">·</span>
                  <span><strong>{totalEvents}</strong> logged events</span>
                </>
              )}
            </div>
          )}
        </div>

        <div className="login-orbit" aria-hidden="true">
          <div className="orbit-line one" />
          <div className="orbit-line two" />
          <div className="orbit-node node-one"><IconFeed /><span>Live feeds</span></div>
          <div className="orbit-node node-two"><IconCpu /><span>AI engine</span></div>
          <div className="orbit-node node-three"><IconReport /><span>Reports</span></div>
          <div className="orbit-center"><i /><b>Network<br />secure</b></div>
        </div>

        <div className="login-trust">
          <div>
            <i><IconCheck /></i>
            <span><strong>Role-aware access</strong><small>Operational access managed securely</small></span>
          </div>
          <div>
            <i><IconCheck /></i>
            <span><strong>Connected workflows</strong><small>From camera signal to report</small></span>
          </div>
        </div>
      </section>

      <section className="login-access">
        <div className="access-top">
          <Link to="/" className="back-home">← Back to platform</Link>
          <span className="secure-session"><i aria-hidden="true" /> Secure session</span>
        </div>

        <div className="login-form-card">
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
