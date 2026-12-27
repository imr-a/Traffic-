import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { useAuthContext } from '../hooks/useAuthContext';
import './TrafficRules.css';

const RETENTION_PRESETS = [30, 90, 180, 365];

const formatSize = (mb = 0) => {
  const num = Number(mb) || 0;
  return num >= 1024 ? `${(num / 1024).toFixed(2)} GB` : `${num.toFixed(1)} MB`;
};

function ToggleSwitch({ checked, onChange, disabled, label }) {
  return (
    <label
      className="tr-check-row"
      style={{ opacity: disabled ? 0.55 : 1, cursor: disabled ? 'not-allowed' : 'pointer' }}
    >
      <span>{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={Boolean(checked)}
        aria-label={label}
        disabled={disabled}
        onClick={() => !disabled && onChange(!checked)}
        style={{
          position: 'relative',
          width: 40,
          height: 22,
          borderRadius: 999,
          border: `1px solid ${checked ? '#06D6E8' : '#253652'}`,
          background: checked ? 'rgba(6, 214, 232, 0.25)' : '#070B16',
          padding: 0,
          cursor: disabled ? 'not-allowed' : 'pointer',
          transition: 'all 0.18s ease',
          flexShrink: 0,
        }}
      >
        <span
          style={{
            position: 'absolute',
            top: 2,
            left: checked ? 20 : 2,
            width: 16,
            height: 16,
            borderRadius: 999,
            background: checked ? '#06D6E8' : '#64748B',
            boxShadow: checked ? '0 0 8px rgba(6,214,232,0.7)' : 'none',
            transition: 'left 0.18s ease',
          }}
        />
      </button>
    </label>
  );
}

export default function PrivacyAudit() {
  const { user } = useAuthContext();
  const canRedact = ['Admin', 'Operator'].includes(user?.role);
  const isAdmin = user?.role === 'Admin';

  const [overview, setOverview] = useState(null);
  const [policy, setPolicy] = useState({ blurFaces: true, blurPlates: false, autoAnonymize: true, retentionDays: 90 });
  const [events, setEvents] = useState([]);
  const [auditQuery, setAuditQuery] = useState('');
  const [auditCategory, setAuditCategory] = useState('All'); // All | Violation Audit | System Log
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [confirmPurge, setConfirmPurge] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Redaction studio
  const fileRef = useRef(null);
  const [imgFile, setImgFile] = useState(null);
  const [imgPreviewUrl, setImgPreviewUrl] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [blurFaces, setBlurFaces] = useState(true);
  const [blurPlates, setBlurPlates] = useState(true);
  const [blurStrength, setBlurStrength] = useState(51);
  const [redacting, setRedacting] = useState(false);
  const [redactResult, setRedactResult] = useState(null);

  const loadAll = useCallback(async () => {
    setError('');
    try {
      const [ovRes, auRes] = await Promise.all([
        api.get('/privacy/overview'),
        api.get('/privacy/audit'),
      ]);
      setOverview(ovRes.data);
      if (ovRes.data?.policy) setPolicy(ovRes.data.policy);
      setEvents(auRes.data?.events || []);
    } catch {
      setError('Unable to load privacy & audit records from port 5001.');
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => () => {
    if (imgPreviewUrl) URL.revokeObjectURL(imgPreviewUrl);
  }, [imgPreviewUrl]);

  const selectImage = (file) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Upload a valid JPG, PNG, or WebP image file.');
      return;
    }
    if (imgPreviewUrl) URL.revokeObjectURL(imgPreviewUrl);
    setImgFile(file);
    setImgPreviewUrl(URL.createObjectURL(file));
    setRedactResult(null);
    setError('');
  };

  const clearImage = () => {
    if (imgPreviewUrl) URL.revokeObjectURL(imgPreviewUrl);
    setImgFile(null);
    setImgPreviewUrl('');
    setRedactResult(null);
    if (fileRef.current) fileRef.current.value = '';
  };

  const savePolicy = async () => {
    if (!isAdmin) return;
    setSavingPolicy(true);
    setMessage('');
    setError('');
    try {
      const res = await api.put('/privacy/policy', policy);
      setPolicy(res.data);
      setMessage('Privacy & retention policy saved.');
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.error || 'Could not update policy.');
    } finally {
      setSavingPolicy(false);
    }
  };

  const purgeExpired = async () => {
    if (!isAdmin) return;
    if (!confirmPurge) {
      setConfirmPurge(true);
      return;
    }
    setConfirmPurge(false);
    setError('');
    setMessage('');
    try {
      const res = await api.post('/privacy/purge-expired');
      setMessage(`Retention cleanup done: ${res.data.purgedCount} expired record(s) removed (before ${res.data.cutoffDate}).`);
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.error || 'Cleanup failed.');
    }
  };

  const runRedaction = async () => {
    if (!imgFile || !canRedact) return;
    setRedacting(true);
    setRedactResult(null);
    setError('');
    const form = new FormData();
    form.append('file', imgFile);
    form.append('blurFaces', String(blurFaces));
    form.append('blurPlates', String(blurPlates));
    form.append('blurStrength', String(blurStrength));
    try {
      const res = await api.post('/privacy/redact', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 60000,
      });
      setRedactResult(res.data);
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.error || 'Privacy redaction failed.');
    } finally {
      setRedacting(false);
    }
  };

  const filteredEvents = useMemo(() => {
    const q = auditQuery.trim().toLowerCase();
    return events.filter((ev) => {
      const matchCat = auditCategory === 'All' || ev.category === auditCategory;
      const matchQ = !q || `${ev.category} ${ev.action} ${ev.detail} ${ev.actor}`.toLowerCase().includes(q);
      return matchCat && matchQ;
    });
  }, [events, auditQuery, auditCategory]);

  const exportAuditCsv = () => {
    const rows = [
      ['Category', 'Action', 'Details', 'Actor', 'Violation ID', 'Timestamp'],
      ...filteredEvents.map((ev) => [
        ev.category,
        ev.action,
        ev.detail,
        ev.actor,
        ev.violationId ?? '',
        ev.timestamp ?? '',
      ]),
    ].map((row) => row.map((v) => `"${String(v ?? '').replaceAll('"', '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([rows], { type: 'text/csv' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'traffic_audit_log.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const storage = overview?.storage || {};
  const records = overview?.records || {};
  const totalMb = Math.max(0.01, Number(storage.totalMb) || 0);
  const evSharePct = Math.round(((Number(storage.evidenceMb) || 0) / totalMb) * 100);
  const expiredCount = Number(records.expiredViolations) || 0;

  return (
    <div className="tr-page">
      <header className="tr-hero">
        <div>
          <span className="tr-eyebrow">
            <span className="tr-eyebrow-dot" />
            Governance · Anonymization &amp; Compliance
          </span>
          <h1>Privacy &amp; Audit Management</h1>
          <p>
            Blur human faces (OpenCV Haar Cascade) and license plates (local YOLO detector) in road evidence,
            manage retention/purge policies, and inspect the complete server-side audit trail.
          </p>
        </div>
        <div className="tr-engine-badges">
          <span className="tr-engine-pill is-ready">Face + Plate Redaction</span>
          <span className="tr-engine-pill is-ready">Retention: {policy.retentionDays} days</span>
        </div>
      </header>

      {error && (
        <div role="alert" className="tr-error">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} aria-label="Dismiss error">×</button>
        </div>
      )}
      {message && (
        <div className="tr-progress" style={{ marginBottom: 18, color: '#a7f3d0', borderColor: 'rgba(16,185,129,0.4)', background: 'rgba(16,185,129,0.12)' }}>
          {message}
        </div>
      )}

      {/* KPI Strip */}
      <section className="tr-kpi-row">
        <article className="tr-kpi" style={{ '--kpi-accent': '#06D6E8' }}>
          <div className="tr-kpi-label">Evidence Storage</div>
          <div className="tr-kpi-val">{formatSize(storage.totalMb)}</div>
          <div className="tr-kpi-sub">
            Ev {formatSize(storage.evidenceMb)} · Up {formatSize(storage.uploadMb)}
          </div>
          <div style={{ marginTop: 8, height: 4, borderRadius: 999, background: '#070B16', overflow: 'hidden', display: 'flex' }}>
            <span style={{ width: `${Math.max(2, evSharePct)}%`, background: '#06D6E8' }} />
            <span style={{ flex: 1, background: '#398BFF', opacity: 0.45 }} />
          </div>
        </article>
        <article className="tr-kpi" style={{ '--kpi-accent': '#10B981' }}>
          <div className="tr-kpi-label">Active Violations</div>
          <div className="tr-kpi-val" style={{ color: '#6EE7B7' }}>{records.totalViolations ?? 0}</div>
          <div className="tr-kpi-sub">Cutoff {records.retentionCutoffDate || '—'}</div>
        </article>
        <article className="tr-kpi" style={{ '--kpi-accent': '#F59E0B' }}>
          <div className="tr-kpi-label">Expired Records</div>
          <div className="tr-kpi-val" style={{ color: '#FCD34D' }}>{expiredCount}</div>
          <div className="tr-kpi-sub">Eligible for purge</div>
        </article>
        <article className="tr-kpi" style={{ '--kpi-accent': '#A78BFA' }}>
          <div className="tr-kpi-label">Violation Audits</div>
          <div className="tr-kpi-val" style={{ color: '#C4B5FD' }}>{records.totalAuditEntries ?? 0}</div>
          <div className="tr-kpi-sub">Immutable case logs</div>
        </article>
        <article className="tr-kpi" style={{ '--kpi-accent': '#F43F5E' }}>
          <div className="tr-kpi-label">System Logs</div>
          <div className="tr-kpi-val" style={{ color: '#FDA4AF' }}>{records.totalSystemLogs ?? 0}</div>
          <div className="tr-kpi-sub">Policy &amp; action logs</div>
        </article>
      </section>

      <section className="tr-workspace">
        {/* Privacy Redaction Studio */}
        <div className="tr-panel">
          <div className="tr-section-head">
            <div>
              <span className="tr-eyebrow">Anonymization Tool</span>
              <h2>Face &amp; License-Plate Redaction Studio</h2>
            </div>
            {redactResult?.redactedDataUrl && (
              <a href={redactResult.redactedDataUrl} download="redacted_evidence.jpg" className="tr-download-btn">
                Download Redacted ↓
              </a>
            )}
          </div>

          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => selectImage(e.target.files?.[0])}
          />

          {redactResult ? (
            <div className="tr-grid-2" style={{ marginBottom: 14 }}>
              <div>
                <div style={{ fontSize: 10, fontFamily: 'ui-monospace, monospace', color: '#94A3B8', marginBottom: 5 }}>ORIGINAL</div>
                <img src={redactResult.originalDataUrl} alt="Original evidence" className="tr-annotated-video" style={{ maxHeight: 260, objectFit: 'contain' }} />
              </div>
              <div>
                <div style={{ fontSize: 10, fontFamily: 'ui-monospace, monospace', color: '#6EE7B7', marginBottom: 5 }}>
                  REDACTED ({redactResult.facesBlurred} face · {redactResult.platesBlurred} plate)
                </div>
                <img src={redactResult.redactedDataUrl} alt="Redacted evidence" className="tr-annotated-video" style={{ maxHeight: 260, objectFit: 'contain' }} />
              </div>
            </div>
          ) : imgPreviewUrl ? (
            <div style={{ marginBottom: 14, display: 'grid', gap: 10 }}>
              <div style={{ borderRadius: 12, overflow: 'hidden', border: '1px solid #253652', background: '#070B16' }}>
                <img src={imgPreviewUrl} alt="Selected image preview" style={{ width: '100%', maxHeight: 250, objectFit: 'contain', display: 'block' }} />
              </div>
              <div className="tr-file-bar">
                <div className="tr-file-info">
                  <strong>{imgFile?.name}</strong>
                  <span>{((imgFile?.size || 0) / 1024).toFixed(1)} KB · Ready to redact</span>
                </div>
                <button type="button" className="tr-btn-ghost" onClick={clearImage}>Remove</button>
              </div>
            </div>
          ) : (
            <div
              role="button"
              tabIndex={0}
              className={`tr-dropzone ${dragOver ? 'is-dragover' : ''}`}
              style={{ minHeight: 230, marginBottom: 14, padding: 24 }}
              onClick={() => fileRef.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                selectImage(e.dataTransfer.files?.[0]);
              }}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') fileRef.current?.click(); }}
            >
              <div className="tr-drop-circle" style={{ width: 62, height: 62, marginBottom: 14 }}>
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="17 8 12 3 7 8" />
                  <line x1="12" y1="3" x2="12" y2="15" />
                </svg>
              </div>
              <h2 style={{ fontSize: '1.1rem' }}>Upload Evidence Image to Redact</h2>
              <p style={{ margin: '6px 0 12px' }}>
                Drag &amp; drop or click to blur human faces and number plates locally before external sharing.
              </p>
              <div className="tr-drop-chips">
                <span>JPG · PNG · WEBP</span>
                <span>Haar Face + YOLO Plate</span>
              </div>
            </div>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className={`tr-rule-chip ${blurFaces ? 'is-active' : ''}`} style={{ padding: '8px 14px' }} onClick={() => setBlurFaces((v) => !v)}>
                {blurFaces ? '✓ ' : ''}Blur Faces
              </button>
              <button type="button" className={`tr-rule-chip ${blurPlates ? 'is-active' : ''}`} style={{ padding: '8px 14px' }} onClick={() => setBlurPlates((v) => !v)}>
                {blurPlates ? '✓ ' : ''}Blur Plates
              </button>
              <button type="button" className="tr-seg-btn" style={{ padding: '8px 12px' }} onClick={() => fileRef.current?.click()}>
                {imgFile ? 'Change Image' : 'Pick Image'}
              </button>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ fontSize: 11, fontFamily: 'ui-monospace, monospace', color: '#94A3B8' }}>Blur {blurStrength}</span>
              <input type="range" min="15" max="99" step="2" className="tr-range" style={{ width: 105 }} value={blurStrength} onChange={(e) => setBlurStrength(Number(e.target.value))} />
            </div>
          </div>

          <button
            type="button"
            className="tr-submit"
            style={{ marginTop: 14 }}
            disabled={!imgFile || redacting || !canRedact || (!blurFaces && !blurPlates)}
            onClick={runRedaction}
          >
            {redacting ? 'Blurring Faces & Plates…' : 'Apply Privacy Redaction →'}
          </button>
        </div>

        {/* Retention Policy Panel */}
        <aside className="tr-panel tr-config">
          <div>
            <span className="tr-eyebrow">Data Governance</span>
            <h2 className="tr-config-title">Retention &amp; Privacy Policy</h2>
          </div>

          <ToggleSwitch
            label="Blur human faces by default"
            checked={policy.blurFaces}
            disabled={!isAdmin}
            onChange={(val) => setPolicy((p) => ({ ...p, blurFaces: val }))}
          />
          <ToggleSwitch
            label="Blur non-violator plates"
            checked={policy.blurPlates}
            disabled={!isAdmin}
            onChange={(val) => setPolicy((p) => ({ ...p, blurPlates: val }))}
          />
          <ToggleSwitch
            label="Auto-anonymize exports"
            checked={policy.autoAnonymize}
            disabled={!isAdmin}
            onChange={(val) => setPolicy((p) => ({ ...p, autoAnonymize: val }))}
          />

          <div className="tr-field">
            <label htmlFor="ret-days">
              <span>Retention period (days)</span>
              <span>{policy.retentionDays}d</span>
            </label>
            <input
              id="ret-days"
              type="number"
              min="7"
              max="730"
              disabled={!isAdmin}
              value={policy.retentionDays}
              onChange={(e) => setPolicy((p) => ({ ...p, retentionDays: Number(e.target.value) || 90 }))}
            />
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, marginTop: 4 }}>
              {RETENTION_PRESETS.map((days) => (
                <button
                  key={days}
                  type="button"
                  disabled={!isAdmin}
                  className={`tr-seg-btn ${Number(policy.retentionDays) === days ? 'is-active' : ''}`}
                  onClick={() => setPolicy((p) => ({ ...p, retentionDays: days }))}
                >
                  {days}d
                </button>
              ))}
            </div>
          </div>

          {isAdmin ? (
            <>
              <button type="button" className="tr-submit" disabled={savingPolicy} onClick={savePolicy}>
                {savingPolicy ? 'Saving…' : 'Save Privacy Policy'}
              </button>
              <button
                type="button"
                className="tr-btn-ghost"
                disabled={expiredCount === 0}
                onBlur={() => setConfirmPurge(false)}
                onClick={purgeExpired}
              >
                {confirmPurge ? `Confirm purge (${expiredCount})?` : `Purge Expired Records (${expiredCount})`}
              </button>
            </>
          ) : (
            <small style={{ color: '#94A3B8' }}>Admin role required to edit retention policy or purge records.</small>
          )}
        </aside>
      </section>

      {/* Unified Audit Trail */}
      <section className="tr-panel">
        <div className="tr-section-head" style={{ flexWrap: 'wrap' }}>
          <div>
            <span className="tr-eyebrow">Audit Log</span>
            <h2>Unified Activity Trail ({filteredEvents.length})</h2>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            {['All', 'Violation Audit', 'System Log'].map((cat) => (
              <button
                key={cat}
                type="button"
                className={`tr-seg-btn ${auditCategory === cat ? 'is-active' : ''}`}
                style={{ padding: '7px 11px' }}
                onClick={() => setAuditCategory(cat)}
              >
                {cat}
              </button>
            ))}
            <input
              type="search"
              placeholder="Filter audit logs..."
              value={auditQuery}
              onChange={(e) => setAuditQuery(e.target.value)}
              style={{ padding: '7px 11px', borderRadius: 10, border: '1px solid #253652', background: '#070B16', color: '#F8FAFC', fontSize: 12 }}
            />
            <button
              type="button"
              className="tr-seg-btn is-active"
              style={{ padding: '7px 12px' }}
              disabled={!filteredEvents.length}
              onClick={exportAuditCsv}
            >
              Export CSV ↓
            </button>
          </div>
        </div>
        <div className="tr-table-wrap">
          <table className="tr-table">
            <thead>
              <tr>
                <th>Category</th>
                <th>Action</th>
                <th>Details</th>
                <th>Actor</th>
                <th>Time</th>
              </tr>
            </thead>
            <tbody>
              {filteredEvents.map((ev) => (
                <tr key={ev.id}>
                  <td><span className={`tr-viol-badge ${ev.category === 'Violation Audit' ? 'speed' : 'wrong'}`}>{ev.category}</span></td>
                  <td><strong>{ev.action}</strong></td>
                  <td>
                    {ev.detail}{' '}
                    {ev.violationId && (
                      <Link to={`/violations/${ev.violationId}`} style={{ color: '#06D6E8', fontWeight: 700, textDecoration: 'none' }}>
                        #{ev.violationId}
                      </Link>
                    )}
                  </td>
                  <td>{ev.actor}</td>
                  <td style={{ fontFamily: 'ui-monospace, monospace', fontSize: 11, whiteSpace: 'nowrap' }}>
                    {ev.timestamp ? new Date(ev.timestamp).toLocaleString() : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
