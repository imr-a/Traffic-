import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuthContext } from '../hooks/useAuthContext';
import AuthenticatedMedia from '../components/AuthenticatedMedia';
import api from '../services/api';
import './Violations.css';

const icons = {
  'Helmet Violation': '◒',
  'Speed Violation': '↗',
  'Triple Riding': '⌁',
  'Lane Violation': '↔',
  'Wrong Way': '↩',
  'Red Light Violation': '🚦',
  'Plate Detection': '⬡',
};
const stages = ['New', 'Under review', 'Verified', 'Closed'];
const priorities = ['Low', 'Medium', 'High', 'Critical'];

export default function Violations() {
  const { user } = useAuthContext();
  const canReview = ['Admin', 'Operator'].includes(user?.role);
  const [items, setItems] = useState([]);
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState(searchParams.get('search') || '');
  const [cameraFilter, setCameraFilter] = useState('All');
  const [previewItem, setPreviewItem] = useState(null);
  const [type, setType] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [priorityFilter, setPriorityFilter] = useState('All');
  const [date, setDate] = useState('');
  const [selected, setSelected] = useState(null);
  const [error, setError] = useState('');
  const [users, setUsers] = useState([]);
  const [caseData, setCaseData] = useState(null);
  const [caseAudit, setCaseAudit] = useState([]);
  const [savingCase, setSavingCase] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [lastRefreshed, setLastRefreshed] = useState(null);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await api.get('/violations', { params: { _refresh: Date.now() } });
      setItems(Array.isArray(response.data) ? response.data : []);
      setLastRefreshed(new Date());
    } catch (reason) {
      setError(reason.response?.data?.error || 'Unable to load violation records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    api.get('/users').then((response) => setUsers(response.data || [])).catch(() => setUsers([]));
  }, []);

  useEffect(() => setSearch(searchParams.get('search') || ''), [searchParams]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setPreviewItem(null);
        setSelected(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const openCase = async (item) => {
    setSelected(item);
    setSaveMessage('');
    setCaseData({
      violationId: item.id,
      status: item.caseStatus || 'New',
      priority: item.casePriority || item.severity || 'Medium',
      dueDate: item.dueDate || '',
      assignedUserId: item.assignedUserId || '',
      note: item.caseNote || '',
    });
    setCaseAudit([]);
    try {
      const response = await api.get(`/violations/${item.id}/case`);
      setCaseData({ ...response.data.case, assignedUserId: response.data.case.assignedUserId || '' });
      setCaseAudit(response.data.audit || []);
    } catch {
      setError('Unable to load case workflow details.');
    }
  };

  const saveCase = async () => {
    if (!canReview || !selected || !caseData) return;
    setSavingCase(true);
    setSaveMessage('');
    try {
      const response = await api.put(`/violations/${selected.id}/case`, {
        ...caseData,
        assignedUserId: caseData.assignedUserId || null,
      });
      const updated = response.data.case;
      setCaseData({ ...updated, assignedUserId: updated.assignedUserId || '' });
      setItems((current) => current.map((row) => (
        row.id === selected.id
          ? {
              ...row,
              caseStatus: updated.status,
              casePriority: updated.priority,
              assignedUserId: updated.assignedUserId,
              assignedUserName: updated.assignedUserName,
              dueDate: updated.dueDate,
              caseNote: updated.note,
              caseUpdatedAt: updated.updatedAt,
            }
          : row
      )));
      const auditResponse = await api.get(`/violations/${selected.id}/case`);
      setCaseAudit(auditResponse.data.audit || []);
      setSaveMessage('Case workflow saved.');
    } catch (reason) {
      setError(reason.response?.data?.error || 'Unable to save case workflow.');
    } finally {
      setSavingCase(false);
    }
  };

  const handleDelete = async (recordId) => {
    if (!canReview) return;
    if (confirmDeleteId !== recordId) {
      setConfirmDeleteId(recordId);
      return;
    }
    setDeletingId(recordId);
    setConfirmDeleteId(null);
    setError('');
    try {
      await api.delete(`/violations/${recordId}`);
      setItems((current) => current.filter((row) => row.id !== recordId));
      if (selected?.id === recordId) setSelected(null);
    } catch (reason) {
      setError(reason.response?.data?.error || 'Unable to delete violation record.');
    } finally {
      setDeletingId(null);
    }
  };

  const resetFilters = () => {
    setSearch('');
    setCameraFilter('All');
    setType('All');
    setStatusFilter('All');
    setPriorityFilter('All');
    setDate('');
  };

  const filtered = useMemo(
    () => items.filter((item) => {
      const status = item.caseStatus || 'New';
      const priority = item.casePriority || item.severity || 'Medium';
      const q = search.trim().toLowerCase();
      return (
        (!q || `${item.vehicle || ''} ${item.licensePlate || ''} ${item.location || ''} ${item.type || ''}`.toLowerCase().includes(q))
        && (cameraFilter === 'All' || item.location === cameraFilter)
        && (type === 'All' || item.type === type)
        && (statusFilter === 'All' || status === statusFilter)
        && (priorityFilter === 'All' || priority.toLowerCase() === priorityFilter.toLowerCase())
        && (!date || item.date === date)
      );
    }),
    [items, search, cameraFilter, type, statusFilter, priorityFilter, date]
  );

  const cameraOptions = ['All', ...new Set(items.map((item) => item.location).filter(Boolean))];
  const types = ['All', ...new Set(items.map((item) => item.type).filter(Boolean))];
  const highCount = items.filter((item) => ['high', 'critical'].includes(String(item.casePriority || item.severity).toLowerCase())).length;
  const underReviewCount = items.filter((item) => (item.caseStatus || 'New') === 'Under review').length;
  const verifiedCount = items.filter((item) => (item.caseStatus || 'New') === 'Verified').length;
  const newCount = items.filter((item) => (item.caseStatus || 'New') === 'New').length;
  const highPct = items.length ? Math.round((highCount / items.length) * 100) : 0;
  const verifiedPct = items.length ? Math.round((verifiedCount / items.length) * 100) : 0;
  const hasFilters = Boolean(search.trim() || cameraFilter !== 'All' || type !== 'All' || statusFilter !== 'All' || priorityFilter !== 'All' || date);

  const exportCsv = () => {
    const output = [
      ['ID', 'Timestamp', 'Plate / Vehicle', 'Type', 'Location', 'Confidence', 'Case Status', 'Priority'],
      ...filtered.map((item) => [
        item.id,
        item.timestamp,
        item.licensePlate || item.vehicle,
        item.type,
        item.location,
        item.plateConfidence != null ? `${Math.round(item.plateConfidence * 100)}%` : 'N/A',
        item.caseStatus || 'New',
        item.casePriority || item.severity,
      ]),
    ].map((row) => row.map((value) => `"${String(value ?? '').replaceAll('"', '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([output], { type: 'text/csv' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'violation_ledger.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <main className={`violations-page ${canReview ? '' : 'viewer-readonly'}`}>
      {/* Hero Header */}
      <header className="violations-head">
        <div>
          <div className="vio-eyebrow-row">
            <span className="vio-eyebrow">Enforcement Ledger</span>
            <span className="vio-sync-pill" role="status" aria-live="polite">
              <i className="vio-sync-dot" aria-hidden="true" />
              {loading ? 'Syncing…' : lastRefreshed ? `Synced ${lastRefreshed.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Ready'}
            </span>
          </div>
          <h1>Violation records</h1>
          <p>
            {canReview
              ? 'Real-time detections stored from Plate Detection and video analysis. Review, verify, and manage case status.'
              : 'View recorded road-safety events. Evidence and case records are read-only for Viewer access.'}
          </p>
        </div>

        <div className="violation-head-actions">
          <button className="vio-btn vio-btn-ghost" type="button" onClick={load} disabled={loading}>
            <span className={loading ? 'vio-spin' : ''}>↻</span>
            <span>{loading ? 'Refreshing…' : 'Refresh'}</span>
          </button>
          <button className="vio-btn vio-btn-primary" type="button" onClick={exportCsv} disabled={!filtered.length}>
            <span>↓</span>
            <span>Export CSV</span>
          </button>
        </div>
      </header>

      {error && (
        <div className="violations-error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={load}>Retry</button>
        </div>
      )}

      {/* Clickable Dark Glass KPI Cards */}
      <section className="violation-kpis">
        <button
          type="button"
          className={`vio-kpi cyan ${statusFilter === 'All' && priorityFilter === 'All' ? 'selected' : ''}`}
          onClick={() => { setStatusFilter('All'); setPriorityFilter('All'); }}
        >
          <div className="vio-kpi-top">
            <span className="vio-kpi-icon" aria-hidden="true">≡</span>
            <small>Total records</small>
          </div>
          <strong>{items.length}</strong>
          <p>Show all logged events</p>
        </button>

        <button
          type="button"
          className={`vio-kpi amber ${statusFilter === 'Under review' ? 'selected' : ''}`}
          onClick={() => { setPriorityFilter('All'); setStatusFilter((cur) => (cur === 'Under review' ? 'All' : 'Under review')); }}
        >
          <div className="vio-kpi-top">
            <span className="vio-kpi-icon" aria-hidden="true">◷</span>
            <small>Under review</small>
          </div>
          <strong>{underReviewCount}</strong>
          <p>{underReviewCount ? 'Click to filter active' : 'No pending reviews'}</p>
        </button>

        <button
          type="button"
          className={`vio-kpi rose ${priorityFilter === 'High' ? 'selected' : ''}`}
          onClick={() => { setStatusFilter('All'); setPriorityFilter((cur) => (cur === 'High' ? 'All' : 'High')); }}
        >
          <div className="vio-kpi-top">
            <span className="vio-kpi-icon" aria-hidden="true">!</span>
            <small>High priority</small>
          </div>
          <strong>{highCount}</strong>
          <div className="vio-kpi-meter" aria-label={`${highPct}% high priority`}>
            <span className="rose" style={{ width: `${highPct}%` }} />
          </div>
          <p>{highCount ? `${highPct}% of total ledger` : 'No high-priority cases'}</p>
        </button>

        <button
          type="button"
          className={`vio-kpi emerald ${statusFilter === 'Verified' ? 'selected' : ''}`}
          onClick={() => { setPriorityFilter('All'); setStatusFilter((cur) => (cur === 'Verified' ? 'All' : 'Verified')); }}
        >
          <div className="vio-kpi-top">
            <span className="vio-kpi-icon" aria-hidden="true">✓</span>
            <small>Verified</small>
          </div>
          <strong>{verifiedCount}</strong>
          <div className="vio-kpi-meter" aria-label={`${verifiedPct}% verified`}>
            <span className="emerald" style={{ width: `${verifiedPct}%` }} />
          </div>
          <p>{verifiedCount ? `${verifiedPct}% verified rate` : 'Awaiting verification'}</p>
        </button>
      </section>

      {/* Filters Panel */}
      <section className="violation-filter">
        <div className="vio-filter-head">
          <div>
            <span className="vio-eyebrow">Find a Record</span>
            <h2>Filter events</h2>
          </div>
          <button
            type="button"
            className={`vio-reset-btn ${hasFilters ? 'is-active' : ''}`}
            disabled={!hasFilters}
            onClick={resetFilters}
          >
            Reset filters
          </button>
        </div>

        <div className="filter-controls">
          <label className="filter-search">
            <span>Plate / Keyword</span>
            <div className="vio-search-wrap">
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Plate, vehicle, or keyword…"
              />
              {search && (
                <button type="button" className="vio-search-clear" onClick={() => setSearch('')} aria-label="Clear search">
                  ×
                </button>
              )}
            </div>
          </label>
          <label>
            <span>Camera / Location</span>
            <select value={cameraFilter} onChange={(event) => setCameraFilter(event.target.value)}>
              {cameraOptions.map((name) => <option key={name} value={name}>{name === 'All' ? 'All cameras' : name}</option>)}
            </select>
          </label>
          <label>
            <span>Incident type</span>
            <select value={type} onChange={(event) => setType(event.target.value)}>
              {types.map((name) => <option key={name}>{name}</option>)}
            </select>
          </label>
          <label>
            <span>Case status</span>
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
              <option value="All">All statuses</option>
              {stages.map((stage) => <option key={stage} value={stage}>{stage}</option>)}
            </select>
          </label>
          <label>
            <span>Priority</span>
            <select value={priorityFilter} onChange={(event) => setPriorityFilter(event.target.value)}>
              <option value="All">All priorities</option>
              {priorities.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </label>
          <label>
            <span>Date</span>
            <input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </label>
        </div>
      </section>

      {/* Ledger Table */}
      <section className="ledger-panel">
        <div className="ledger-title">
          <div>
            <span className="vio-eyebrow">Results</span>
            <h2>
              {filtered.length} real event{filtered.length === 1 ? '' : 's'} logged
              {filtered.length !== items.length && <span className="vio-filter-count"> of {items.length}</span>}
            </h2>
          </div>
          <div className="vio-ledger-toolbar">
            <div className="vio-status-pills" role="group" aria-label="Quick status filter">
              {[
                { key: 'All', label: 'All', count: items.length },
                { key: 'New', label: 'New', count: newCount },
                { key: 'Under review', label: 'Review', count: underReviewCount },
                { key: 'Verified', label: 'Verified', count: verifiedCount },
              ].map((pill) => (
                <button
                  key={pill.key}
                  type="button"
                  className={statusFilter === pill.key ? 'active' : ''}
                  onClick={() => setStatusFilter(pill.key)}
                >
                  {pill.label} <span>{pill.count}</span>
                </button>
              ))}
            </div>
            <span className="vio-live-label"><i className="vio-sync-dot" aria-hidden="true" /> Live DB</span>
          </div>
        </div>

        <div className="ledger-table">
          <table>
            <thead>
              <tr>
                <th>Event</th>
                <th>Plate / Vehicle</th>
                <th>Location</th>
                <th>Detected at</th>
                <th>Case state</th>
                <th>Priority</th>
                <th className="th-actions">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length ? filtered.map((item) => {
                const statusLabel = item.caseStatus || 'New';
                const priorityLabel = item.casePriority || item.severity || 'Medium';
                const isConfirming = confirmDeleteId === item.id;
                return (
                  <tr key={item.id}>
                    <td>
                      <div className="vio-event-cell">
                        <span className="event-icon">{icons[item.type] || '!'}</span>
                        <div>
                          <b>{item.type}</b>
                          <small>
                            Record #{item.id}
                            {item.plateConfidence != null ? ` · ${Math.round(item.plateConfidence * 100)}% conf` : ''}
                          </small>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div className="vio-plate-cell">
                        {item.plateCropPath && (
                          <div className="vio-plate-thumb-wrap">
                            <AuthenticatedMedia
                              path={item.plateCropPath}
                              alt={`Plate ${item.licensePlate || item.vehicle}`}
                              className="vio-plate-thumb"
                            />
                          </div>
                        )}
                        <strong className="vio-plate-text">{item.licensePlate || item.vehicle || 'Unidentified'}</strong>
                      </div>
                    </td>
                    <td className="vio-muted-cell">{item.location || '—'}</td>
                    <td className="vio-mono-cell">{item.timestamp || item.date || '—'}</td>
                    <td>
                      <span className={`review-state ${statusLabel.toLowerCase().replaceAll(' ', '-')}`}>
                        {statusLabel}
                      </span>
                    </td>
                    <td>
                      <span className={`ledger-severity ${priorityLabel.toLowerCase()}`}>
                        {priorityLabel}
                      </span>
                    </td>
                    <td>
                      <div className="vio-row-actions">
                        <button type="button" className="row-review-btn" onClick={() => setPreviewItem(item)} title="Quick evidence preview">
                          Preview
                        </button>
                        <button type="button" className="row-review-btn" onClick={() => openCase(item)}>
                          Review →
                        </button>
                        {canReview && (
                          <button
                            type="button"
                            disabled={deletingId === item.id}
                            onClick={() => handleDelete(item.id)}
                            onBlur={() => confirmDeleteId === item.id && setConfirmDeleteId(null)}
                            className={`row-delete-btn ${isConfirming ? 'confirming' : ''}`}
                          >
                            {deletingId === item.id ? '…' : isConfirming ? 'Confirm?' : 'Delete'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              }) : (
                <tr>
                  <td colSpan="7" className="ledger-empty">
                    {items.length === 0 ? (
                      <>
                        No real detections stored yet. Run <Link to="/plate-detection">Plate Detection</Link> or <Link to="/upload">Analyse Video</Link> to log live results.
                      </>
                    ) : (
                      'No records match the current filters.'
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Quick Evidence Preview Modal */}
      {previewItem && (
        <div className="violation-modal-backdrop" role="dialog" aria-modal="true" aria-label={`Evidence preview for record ${previewItem.id}`} onClick={() => setPreviewItem(null)}>
          <section className="violation-modal" style={{ width: 'min(680px, 95vw)' }} onClick={(e) => e.stopPropagation()}>
            <button type="button" className="modal-close" onClick={() => setPreviewItem(null)} aria-label="Close preview">×</button>
            <span className="vio-eyebrow">Quick Evidence Preview · #{previewItem.id}</span>
            <h2>{previewItem.type} — {previewItem.licensePlate || previewItem.vehicle}</h2>
            <div style={{ margin: '14px 0', borderRadius: 12, overflow: 'hidden', border: '1px solid #253652', background: '#070B16' }}>
              {(previewItem.evidencePath || previewItem.plateCropPath) ? (
                <AuthenticatedMedia
                  path={previewItem.evidencePath || previewItem.plateCropPath}
                  alt={`Evidence for ${previewItem.type}`}
                  style={{ width: '100%', maxHeight: 360, objectFit: 'contain', display: 'block' }}
                />
              ) : (
                <p style={{ padding: 28, textAlign: 'center', color: '#94A3B8', fontSize: 13 }}>No annotated image attached to this record.</p>
              )}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: '#94A3B8' }}>
              <span>{previewItem.location} · {previewItem.timestamp || previewItem.date}</span>
              <div style={{ display: 'flex', gap: 10 }}>
                <Link className="evidence-detail-link" style={{ padding: '7px 14px', borderRadius: 9, border: '1px solid #253652', color: '#06D6E8' }} to={`/violations/${previewItem.id}`}>
                  Open Full Evidence →
                </Link>
                <Link className="evidence-detail-link" style={{ padding: '7px 14px', borderRadius: 9, background: 'linear-gradient(90deg, #06D6E8, #398BFF)', color: '#070B16', fontWeight: 800 }} to={`/challans?violationId=${previewItem.id}`}>
                  Draft e-Challan
                </Link>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* Review Modal */}
      {selected && (
        <div className="violation-modal-backdrop" onClick={() => setSelected(null)}>
          <section className="violation-modal" onClick={(event) => event.stopPropagation()}>
            <button type="button" className="modal-close" onClick={() => setSelected(null)} aria-label="Close">×</button>
            <span className="vio-eyebrow">Evidence Review · #{selected.id}</span>
            <h2>{selected.type}</h2>

            <div className="modal-evidence">
              <span className="modal-evidence-icon">{icons[selected.type] || '!'}</span>
              <div>
                <strong>{selected.licensePlate || selected.vehicle || 'Unidentified vehicle'}</strong>
                <small>{selected.location}</small>
              </div>
              {selected.plateConfidence != null && (
                <span className="modal-conf-pill">{Math.round(selected.plateConfidence * 100)}% conf</span>
              )}
            </div>

            {(selected.evidencePath || selected.plateCropPath) && (
              <div className="modal-media-grid">
                {selected.evidencePath && (
                  <div className="modal-media-box">
                    <span className="modal-media-label">Captured Frame</span>
                    <AuthenticatedMedia
                      path={selected.evidencePath}
                      alt={`Evidence frame for ${selected.type}`}
                      className="modal-evidence-img"
                    />
                  </div>
                )}
                {selected.plateCropPath && (
                  <div className="modal-media-box crop-box">
                    <span className="modal-media-label">Cropped Plate</span>
                    <AuthenticatedMedia
                      path={selected.plateCropPath}
                      alt={`Cropped plate ${selected.licensePlate || selected.vehicle}`}
                      className="modal-crop-img"
                    />
                  </div>
                )}
              </div>
            )}

            <dl className="modal-meta-grid">
              <div><dt>Timestamp</dt><dd>{selected.timestamp || selected.date || '—'}</dd></div>
              <div><dt>Severity</dt><dd>{selected.severity || 'Medium'}</dd></div>
              <div><dt>Confidence</dt><dd>{selected.plateConfidence != null ? `${Math.round(selected.plateConfidence * 100)}%` : 'N/A'}</dd></div>
              <div><dt>Evidence source</dt><dd>{selected.evidencePath ? 'Captured frame evidence' : (selected.sourceJobId ? `Analysis job ${selected.sourceJobId}` : 'Ledger record only')}</dd></div>
            </dl>

            <Link className="evidence-detail-link" to={`/violations/${selected.id}`}>
              Open full evidence record →
            </Link>

            {canReview ? (
              <>
                <div className="review-controls">
                  <label>
                    Case status
                    <select value={caseData?.status || 'New'} onChange={(event) => setCaseData({ ...caseData, status: event.target.value })}>
                      {stages.map((stage) => <option key={stage}>{stage}</option>)}
                    </select>
                  </label>
                  <label>
                    Case priority
                    <select value={caseData?.priority || 'Medium'} onChange={(event) => setCaseData({ ...caseData, priority: event.target.value })}>
                      {priorities.map((priority) => <option key={priority}>{priority}</option>)}
                    </select>
                  </label>
                  <label>
                    Assign operator
                    <select
                      value={caseData?.assignedUserId || ''}
                      onChange={(event) => setCaseData({ ...caseData, assignedUserId: event.target.value ? Number(event.target.value) : '' })}
                    >
                      <option value="">Unassigned</option>
                      {users.filter((u) => u.role !== 'Viewer').map((u) => (
                        <option key={u.id} value={u.id}>{u.name} · {u.role}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Review due date
                    <input type="date" value={caseData?.dueDate || ''} onChange={(event) => setCaseData({ ...caseData, dueDate: event.target.value })} />
                  </label>
                  <label className="review-note-field">
                    Operator review note
                    <textarea
                      value={caseData?.note || ''}
                      onChange={(event) => setCaseData({ ...caseData, note: event.target.value })}
                      placeholder="Record a review note for the case."
                    />
                  </label>
                  <small className="review-hint">Workflow updates and audit history are stored on the server. Confirm source footage before enforcement action.</small>
                </div>

                <button type="button" className="modal-done" disabled={savingCase} onClick={saveCase}>
                  {savingCase ? 'Saving case…' : 'Save case workflow'}
                </button>
                {saveMessage && <p className="modal-save-msg">{saveMessage}</p>}
              </>
            ) : (
              <div className="viewer-access-note">Viewer access: evidence and case details are read-only.</div>
            )}

            {caseAudit.length > 0 && (
              <div className="case-audit">
                <strong>Recent audit activity</strong>
                {caseAudit.slice(0, 3).map((entry) => (
                  <p key={entry.id}><b>{entry.action}</b> · {entry.actorName}<span>{entry.detail}</span></p>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
