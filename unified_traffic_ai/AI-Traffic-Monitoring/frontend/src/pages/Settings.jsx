import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useThemeContext } from '../hooks/useThemeContext';
import { useAuthContext } from '../hooks/useAuthContext';
import api from '../services/api';
import './Settings.css';

const PRESETS = [
  {
    key: 'high',
    label: 'High sensitivity',
    range: '20–44%',
    value: 0.35,
    hint: 'High sensitivity: Captures faint plates and distant riders, with more review alerts.',
    match: (v) => v < 0.45,
  },
  {
    key: 'balanced',
    label: 'Balanced',
    range: '45–69%',
    value: 0.55,
    hint: 'Balanced: Recommended baseline — fewer false alerts while keeping strong recall.',
    match: (v) => v >= 0.45 && v < 0.7,
  },
  {
    key: 'precision',
    label: 'Precision',
    range: '70–95%',
    value: 0.80,
    hint: 'Precision: Surfaces only high-confidence violations; lower volume, minimal noise.',
    match: (v) => v >= 0.7,
  },
];

const SLIDER_TICKS = [
  { pct: 20, label: '20%' },
  { pct: 45, label: '45%' },
  { pct: 70, label: '70%' },
  { pct: 95, label: '95%' },
];

const IconCamera = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
    <circle cx="12" cy="13" r="3" />
  </svg>
);

const IconGauge = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m12 14 4-4" />
    <path d="M3.34 19a10 10 0 1 1 17.32 0" />
  </svg>
);

const IconBell = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
    <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
  </svg>
);

const IconMoon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
  </svg>
);

const IconMail = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect width="20" height="16" x="2" y="4" rx="2" />
    <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
  </svg>
);

const IconSms = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
  </svg>
);

const IconShield = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    <path d="m9 12 2 2 4-4" />
  </svg>
);

function makeConfigObject(cfg) {
  return {
    aiConfidence: Math.round(Number(cfg.aiConfidence) * 100),
    notifyEmail: Boolean(cfg.notifyEmail),
    notifySMS: Boolean(cfg.notifySMS),
    notifyInApp: Boolean(cfg.notifyInApp),
    criticalOnlyAlerts: Boolean(cfg.criticalOnlyAlerts),
    name: cfg.name || '',
    email: cfg.email || '',
    cameras: (cfg.cameras || []).map((c) => ({
      id: c.id,
      res: c.resolution,
      en: Boolean(c.enabled),
      isNew: Boolean(c.isNew),
    })),
  };
}

export default function Settings() {
  const { theme, setTheme } = useThemeContext();
  const { user } = useAuthContext();
  const [cameras, setCameras] = useState([]);
  const [aiConfidence, setAiConfidence] = useState(0.5);
  const [notifyEmail, setNotifyEmail] = useState(true);
  const [notifySMS, setNotifySMS] = useState(false);
  const [notifyInApp, setNotifyInApp] = useState(true);
  const [criticalOnlyAlerts, setCriticalOnlyAlerts] = useState(false);
  const [profile, setProfile] = useState({ name: '', email: '' });
  const [initialState, setInitialState] = useState(null);
  const [lastSavedAt, setLastSavedAt] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirmRemoveId, setConfirmRemoveId] = useState(null);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [settingsRes, camerasRes] = await Promise.allSettled([
          api.get('/settings'),
          api.get('/cameras'),
        ]);
        if (!mounted) return;

        const saved = settingsRes.status === 'fulfilled' ? (settingsRes.value.data || {}) : {};
        const rawCams = camerasRes.status === 'fulfilled' && Array.isArray(camerasRes.value.data)
          ? camerasRes.value.data
          : [];
        const mappedCams = rawCams.map((cam) => ({ ...cam, enabled: String(cam.status).toLowerCase() === 'online' }));
        const nextAi = saved.aiConfidence ?? 0.5;
        const nextEmail = saved.notifyEmail ?? true;
        const nextSms = saved.notifySms ?? false;
        const nextInApp = saved.notifyInApp ?? true;
        const nextCrit = saved.criticalOnlyAlerts ?? false;
        const nextProfile = { name: user?.name || '', email: user?.email || '' };

        setCameras(mappedCams);
        setAiConfidence(nextAi);
        setNotifyEmail(nextEmail);
        setNotifySMS(nextSms);
        setNotifyInApp(nextInApp);
        setCriticalOnlyAlerts(nextCrit);
        setProfile(nextProfile);
        setInitialState({
          aiConfidence: nextAi,
          notifyEmail: nextEmail,
          notifySMS: nextSms,
          notifyInApp: nextInApp,
          criticalOnlyAlerts: nextCrit,
          profile: nextProfile,
          cameras: mappedCams,
        });

        if (settingsRes.status === 'rejected' && camerasRes.status === 'rejected') {
          setError('Unable to load live settings or cameras. Confirm the backend is running on port 5001.');
        }
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, [user?.name, user?.email]);

  const changedCount = useMemo(() => {
    if (!initialState) return 0;
    const base = makeConfigObject({
      ...initialState,
      name: initialState.profile?.name,
      email: initialState.profile?.email,
    });
    const curr = makeConfigObject({
      aiConfidence,
      notifyEmail,
      notifySMS,
      notifyInApp,
      criticalOnlyAlerts,
      name: profile.name,
      email: profile.email,
      cameras,
    });
    let count = 0;
    if (base.aiConfidence !== curr.aiConfidence) count += 1;
    if (base.notifyEmail !== curr.notifyEmail) count += 1;
    if (base.notifySMS !== curr.notifySMS) count += 1;
    if (base.notifyInApp !== curr.notifyInApp) count += 1;
    if (base.criticalOnlyAlerts !== curr.criticalOnlyAlerts) count += 1;
    if (base.name !== curr.name || base.email !== curr.email) count += 1;
    if (JSON.stringify(base.cameras) !== JSON.stringify(curr.cameras)) count += 1;
    return count;
  }, [initialState, aiConfidence, notifyEmail, notifySMS, notifyInApp, criticalOnlyAlerts, profile.name, profile.email, cameras]);

  const isDirty = changedCount > 0;

  const toggleCamera = (id) => setCameras((items) => items.map((c) => (c.id === id ? { ...c, enabled: !c.enabled } : c)));
  const updateResolution = (id, resolution) => setCameras((items) => items.map((c) => (c.id === id ? { ...c, resolution } : c)));

  const addCamera = () => {
    const id = cameras.length ? Math.max(...cameras.map((c) => Number(c.id) || 0)) + 1 : 1;
    setCameras((items) => [
      ...items,
      { id, name: `Camera ${id}`, location: 'Unassigned location', ip: '192.168.1.200', resolution: '1280x720', enabled: false, isNew: true },
    ]);
  };

  const removeCamera = async (id) => {
    if (confirmRemoveId !== id) {
      setConfirmRemoveId(id);
      return;
    }
    setConfirmRemoveId(null);
    const camera = cameras.find((item) => item.id === id);
    try {
      if (!camera?.isNew) await api.delete(`/cameras/${id}`);
      setCameras((items) => items.filter((item) => item.id !== id));
      setInitialState((prev) => (prev ? { ...prev, cameras: prev.cameras.filter((item) => item.id !== id) } : prev));
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'Unable to remove camera.');
    }
  };

  const discardChanges = () => {
    if (!initialState) return;
    setAiConfidence(initialState.aiConfidence);
    setNotifyEmail(initialState.notifyEmail);
    setNotifySMS(initialState.notifySMS);
    setNotifyInApp(initialState.notifyInApp);
    setCriticalOnlyAlerts(initialState.criticalOnlyAlerts);
    setProfile(initialState.profile);
    setCameras(initialState.cameras);
    setConfirmRemoveId(null);
    setError('');
  };

  const save = async () => {
    setError('');
    setSaving(true);
    try {
      await api.put('/settings', { theme, aiConfidence, notifyEmail, notifySms: notifySMS, notifyInApp, criticalOnlyAlerts });
      if (user?.id) await api.put(`/users/${user.id}`, profile);
      const savedCams = await Promise.all(cameras.map((camera) => {
        const payload = {
          name: camera.name,
          location: camera.location || camera.name,
          ip: camera.ip || 'unconfigured',
          resolution: camera.resolution,
          status: camera.enabled ? 'online' : 'offline',
        };
        return camera.isNew
          ? api.post('/cameras', payload).then((res) => res.data.camera)
          : api.put(`/cameras/${camera.id}`, payload).then((res) => res.data.camera);
      }));
      const mapped = savedCams.map((camera) => ({ ...camera, enabled: String(camera.status).toLowerCase() === 'online' }));
      setCameras(mapped);
      setInitialState({
        aiConfidence,
        notifyEmail,
        notifySMS,
        notifyInApp,
        criticalOnlyAlerts,
        profile,
        cameras: mapped,
      });
      setLastSavedAt(new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
      setMessage('Settings saved successfully.');
      setTimeout(() => setMessage(''), 2800);
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const reset = async () => {
    setError('');
    try {
      await api.put('/settings', { theme: 'dark', aiConfidence: 0.5, notifyEmail: true, notifySms: false, notifyInApp: true, criticalOnlyAlerts: false });
      setTheme('dark');
      setAiConfidence(0.5);
      setNotifyEmail(true);
      setNotifySMS(false);
      setNotifyInApp(true);
      setCriticalOnlyAlerts(false);
      setInitialState((prev) => ({
        ...(prev || {}),
        aiConfidence: 0.5,
        notifyEmail: true,
        notifySMS: false,
        notifyInApp: true,
        criticalOnlyAlerts: false,
        profile,
        cameras,
      }));
      setLastSavedAt(new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
      setMessage('Recommended defaults restored.');
      setTimeout(() => setMessage(''), 2800);
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'Unable to reset settings.');
    }
  };

  const online = cameras.filter((camera) => camera.enabled).length;
  const availPct = cameras.length ? Math.round((online / cameras.length) * 100) : 0;
  const pct = Math.round(aiConfidence * 100);
  const sliderFillPct = Math.round(((aiConfidence - 0.2) / (0.95 - 0.2)) * 100);
  const channelCount = [notifyEmail, notifySMS, notifyInApp].filter(Boolean).length;
  const activePreset = PRESETS.find((preset) => preset.match(aiConfidence)) || PRESETS[1];

  const deliveryItems = [
    { value: notifyInApp, setter: setNotifyInApp, label: 'In-app alerts', description: 'Real-time notifications in this workspace', icon: <IconBell /> },
    { value: notifyEmail, setter: setNotifyEmail, label: 'Email delivery', description: 'Delivery preference for high-priority email alerts', icon: <IconMail /> },
    { value: notifySMS, setter: setNotifySMS, label: 'SMS escalation', description: 'Immediate text message for urgent incidents', icon: <IconSms /> },
  ];

  return (
    <main className="settings-page">
      {/* Hero */}
      <section className="settings-hero">
        <div>
          <p className="settings-eyebrow">
            <i className="set-live-dot" aria-hidden="true" />
            SYSTEM CONTROL
          </p>
          <h1>Configure your operations workspace.</h1>
          <p>Manage intelligence thresholds, connected camera feeds, and how your team receives real-time alerts.</p>
        </div>

        <div className={`settings-status ${isDirty ? 'is-dirty' : ''}`}>
          <span>System configuration</span>
          <strong>
            <i className={isDirty ? 'dirty-dot' : 'set-live-dot'} aria-hidden="true" />
            {loading ? 'Loading…' : isDirty ? `${changedCount} unsaved` : 'Synced'}
          </strong>
          <small>
            {isDirty
              ? `${changedCount} pending ${changedCount === 1 ? 'change' : 'changes'}`
              : lastSavedAt
                ? `Last saved at ${lastSavedAt}`
                : 'All controls synced securely'}
          </small>
        </div>
      </section>

      {/* Top-Accented KPI Cards */}
      <section className="settings-kpis">
        <article className="set-kpi cyan">
          <div className="set-kpi-top">
            <span className="set-kpi-icon"><IconCamera /></span>
            <small>Camera feeds</small>
          </div>
          <strong>{cameras.length}</strong>
          <div className="set-kpi-meter" aria-label={`${availPct}% cameras enabled`}>
            <span className="cyan" style={{ width: `${availPct}%` }} />
          </div>
          <p>{online} of {cameras.length} enabled ({availPct}%)</p>
        </article>

        <article className={`set-kpi tier-${activePreset.key}`}>
          <div className="set-kpi-top">
            <span className="set-kpi-icon"><IconGauge /></span>
            <small>AI threshold</small>
          </div>
          <strong>{pct}%</strong>
          <div className="set-kpi-meter" aria-label={`${pct}% detection confidence`}>
            <span className={`tier-${activePreset.key}`} style={{ width: `${pct}%` }} />
          </div>
          <p>{activePreset.label} mode</p>
        </article>

        <article className="set-kpi violet">
          <div className="set-kpi-top">
            <span className="set-kpi-icon"><IconBell /></span>
            <small>Alert channels</small>
          </div>
          <strong>{channelCount}</strong>
          <p>of 3 delivery methods active</p>
        </article>

        <article className="set-kpi blue">
          <div className="set-kpi-top">
            <span className="set-kpi-icon"><IconMoon /></span>
            <small>Theme mode</small>
          </div>
          <strong className="theme-word">{theme}</strong>
          <p>Visual preference active</p>
        </article>
      </section>

      {error && (
        <div className="settings-error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} aria-label="Dismiss error">×</button>
        </div>
      )}
      {message && <div className="settings-success" role="status">✓ {message}</div>}

      {/* Main Layout */}
      <section className="settings-layout">
        <div className="settings-main">
          {/* AI Confidence Card */}
          <article className="settings-panel">
            <header>
              <div>
                <p className="settings-eyebrow">AI ENGINE</p>
                <h2>Detection confidence</h2>
                <p>Set how certain the AI must be before an object or violation becomes an alert.</p>
              </div>
              <span className={`confidence-value tier-${activePreset.key}`}>{pct}%</span>
            </header>

            <div className="confidence-control">
              <input
                type="range"
                min="0.2"
                max="0.95"
                step="0.01"
                value={aiConfidence}
                aria-label="AI detection confidence threshold"
                className={`tier-${activePreset.key}`}
                style={{
                  background: `linear-gradient(90deg, ${
                    activePreset.key === 'high' ? '#F59E0B' : activePreset.key === 'precision' ? '#10B981' : '#06D6E8'
                  } 0%, #398BFF ${sliderFillPct}%, #1e293b ${sliderFillPct}%, #1e293b 100%)`,
                }}
                onChange={(event) => setAiConfidence(Number(event.target.value))}
              />
              <div className="confidence-ticks" aria-hidden="true">
                {SLIDER_TICKS.map((tick) => {
                  const pos = ((tick.pct - 20) / (95 - 20)) * 100;
                  return (
                    <span key={tick.pct} style={{ left: `${pos}%` }}>
                      <i />
                      {tick.label}
                    </span>
                  );
                })}
              </div>
              <div className="confidence-scale">
                <span>Higher sensitivity (20%)</span>
                <span>Higher precision (95%)</span>
              </div>
            </div>

            <div className="confidence-tiers">
              {PRESETS.map((preset) => (
                <button
                  key={preset.key}
                  type="button"
                  className={`tier-${preset.key} ${preset.key === activePreset.key ? 'selected' : ''}`}
                  onClick={() => setAiConfidence(preset.value)}
                >
                  <div className="tier-head">
                    <i aria-hidden="true" />
                    <b>{preset.label}</b>
                  </div>
                  <span>{preset.range}</span>
                </button>
              ))}
            </div>

            <p className={`confidence-hint tier-${activePreset.key}`}>{activePreset.hint}</p>
          </article>

          {/* Notification Routing */}
          <article className="settings-panel">
            <header>
              <div>
                <p className="settings-eyebrow">NOTIFICATION ROUTING</p>
                <h2>Alert delivery</h2>
                <p>Choose where your operations team receives important events.</p>
              </div>
              <Link to="/notifications" className="panel-mini-link">Alert Center →</Link>
            </header>

            <div className="delivery-options">
              {deliveryItems.map(({ value, setter, label, description, icon }) => (
                <label key={label} className="delivery-row">
                  <span className="delivery-symbol">{icon}</span>
                  <span className="delivery-copy">
                    <strong>{label}</strong>
                    <small>{description}</small>
                  </span>
                  <input type="checkbox" checked={value} onChange={(event) => setter(event.target.checked)} />
                  <i className={`toggle-switch ${value ? 'on' : ''}`} />
                </label>
              ))}
            </div>

            <label className="critical-alert-rule">
              <div>
                <strong>Critical events only</strong>
                <small>Apply external delivery rules only to Critical alerts. Every event stays visible in the inbox.</small>
              </div>
              <input type="checkbox" checked={criticalOnlyAlerts} onChange={(event) => setCriticalOnlyAlerts(event.target.checked)} />
              <i className={`toggle-switch ${criticalOnlyAlerts ? 'on' : ''}`} />
            </label>
          </article>

          {/* Profile */}
          <article className="settings-panel">
            <header>
              <div>
                <p className="settings-eyebrow">PERSONAL PROFILE</p>
                <h2>Your account</h2>
                <p>Keep your display name and email accurate for reports and audit trails.</p>
              </div>
            </header>
            <div className="profile-fields">
              <label>
                Display name
                <input
                  value={profile.name}
                  onChange={(event) => setProfile({ ...profile, name: event.target.value })}
                  placeholder="Your full name"
                />
              </label>
              <label>
                Email address
                <input
                  type="email"
                  value={profile.email}
                  onChange={(event) => setProfile({ ...profile, email: event.target.value })}
                  placeholder="you@company.com"
                />
              </label>
            </div>
          </article>
        </div>

        {/* Right Sidebar: Real Cameras */}
        <aside className="settings-side">
          <article className="settings-panel camera-panel">
            <header>
              <div>
                <p className="settings-eyebrow">INPUT SOURCES</p>
                <h2>Camera configuration</h2>
                <p>{online} of {cameras.length} feeds currently enabled.</p>
              </div>
              <button type="button" className="add-camera" onClick={addCamera}>+ Add</button>
            </header>

            <div className="settings-camera-list">
              {cameras.map((camera) => {
                const isConfirming = confirmRemoveId === camera.id;
                return (
                  <div key={camera.id} className="settings-camera">
                    <div className="cam-row-top">
                      <span className={`camera-state ${camera.enabled ? 'online' : ''}`}>
                        <i />
                        {camera.enabled ? 'Live' : 'Off'}
                      </span>
                      <div className="settings-camera-info">
                        <strong>{camera.name}</strong>
                        <small>{camera.location || camera.ip || 'No location configured'}</small>
                      </div>
                      <button
                        type="button"
                        className={`remove-camera ${isConfirming ? 'confirming' : ''}`}
                        onClick={() => removeCamera(camera.id)}
                        onBlur={() => confirmRemoveId === camera.id && setConfirmRemoveId(null)}
                        title={isConfirming ? 'Click again to remove' : 'Remove camera'}
                      >
                        {isConfirming ? 'Confirm?' : '×'}
                      </button>
                    </div>

                    <div className="cam-row-controls">
                      <select
                        value={camera.resolution}
                        aria-label={`${camera.name} resolution`}
                        onChange={(event) => updateResolution(camera.id, event.target.value)}
                      >
                        <option>3840x2160</option>
                        <option>1920x1080</option>
                        <option>1280x720</option>
                        <option>640x480</option>
                      </select>
                      <button type="button" className={`camera-toggle-btn ${camera.enabled ? 'enabled' : ''}`} onClick={() => toggleCamera(camera.id)}>
                        {camera.enabled ? 'Enabled' : 'Disabled'}
                      </button>
                    </div>
                  </div>
                );
              })}

              {!cameras.length && !loading && (
                <div className="camera-none">No camera feeds configured.</div>
              )}
            </div>

            <Link to="/cameras" className="manage-cams-link">
              Open Camera Control Center →
            </Link>
          </article>

          <article className="settings-panel security-note">
            <i className="sec-check"><IconShield /></i>
            <div>
              <strong>Configuration protection</strong>
              <p>All changes are staged locally and only written to the server when you select Save changes.</p>
            </div>
          </article>
        </aside>
      </section>

      {/* Non-overlapping Save Bar — only sticks/floats when unsaved changes exist */}
      <footer className={`settings-save-bar ${isDirty ? 'is-dirty' : ''}`}>
        <div>
          <strong>
            {isDirty ? (
              <>
                <span className="dirty-pill">{changedCount}</span>
                Unsaved {changedCount === 1 ? 'change' : 'changes'} staged
              </>
            ) : (
              'Configuration is up to date'
            )}
          </strong>
          <span>
            {isDirty
              ? 'Save now to persist your thresholds, alerts, and camera settings.'
              : 'Adjust any control above to stage updates.'}
          </span>
        </div>
        <div className="save-bar-actions">
          {isDirty ? (
            <button type="button" className="btn-reset" onClick={discardChanges}>Discard</button>
          ) : (
            <button type="button" className="btn-reset" onClick={reset}>Reset defaults</button>
          )}
          <button type="button" className="save-settings" onClick={save} disabled={saving || !isDirty}>
            {saving ? 'Saving…' : 'Save changes →'}
          </button>
        </div>
      </footer>
    </main>
  );
}
