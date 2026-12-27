import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import AuthenticatedMedia from '../components/AuthenticatedMedia';
import './Reports.css';

const today = () => new Date().toISOString().slice(0, 10);
const labels = {
  daily: { num: '01', label: 'Daily brief', sub: 'Single day', desc: 'A complete shift-level incident and camera summary.' },
  weekly: { num: '07', label: 'Weekly review', sub: 'Rolling 7 days', desc: 'Seven-day compliance, case review, and network health.' },
  monthly: { num: '30', label: 'Monthly audit', sub: '30-day window', desc: 'Month-end enforcement and compliance audit.' },
  all: { num: 'ALL', label: 'Full history', sub: 'All records', desc: 'Complete compliance ledger across all recorded timestamps.' },
};

const localDateKey = (value) => {
  if (!value) return '';
  const str = String(value);
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  const dt = new Date(str.includes('T') ? str : str.replace(' ', 'T'));
  if (Number.isNaN(dt.getTime())) return '';
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
};

export default function Reports() {
  const [period, setPeriod] = useState('daily');
  const [dateInput, setDateInput] = useState(today());
  const [cameraFilter, setCameraFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [liveViolations, setLiveViolations] = useState([]);
  const [cameras, setCameras] = useState([]);
  const [reportData, setReportData] = useState(null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      api.get('/violations', { params: { _refresh: Date.now() } }),
      api.get('/cameras'),
    ]).then(([vRes, cRes]) => {
      if (!active) return;
      if (vRes.status === 'fulfilled' && Array.isArray(vRes.value.data)) {
        setLiveViolations(vRes.value.data);
      }
      if (cRes.status === 'fulfilled' && Array.isArray(cRes.value.data)) {
        setCameras(cRes.value.data);
      }
    });
    return () => { active = false; };
  }, []);

  const dateControl = useMemo(
    () => (period === 'monthly' ? dateInput.slice(0, 7) : dateInput),
    [dateInput, period]
  );

  const eventTypes = useMemo(
    () => ['all', ...new Set(liveViolations.map((v) => v.type).filter(Boolean))],
    [liveViolations]
  );

  const onlineCameras = cameras.filter((cam) => String(cam.status).toLowerCase() === 'online').length;
  const availabilityPct = cameras.length ? Math.round((onlineCameras / cameras.length) * 100) : 0;
  const liveUnderReview = liveViolations.filter((v) => (v.caseStatus || 'New') === 'Under review').length;
  const liveVerified = liveViolations.filter((v) => (v.caseStatus || 'New') === 'Verified').length;

  const matchingLive = useMemo(() => {
    const endDate = new Date(`${dateInput}T23:59:59`);
    const weekStart = new Date(endDate.getTime() - 6 * 24 * 60 * 60 * 1000);
    const monthPrefix = dateInput.slice(0, 7);

    return liveViolations.filter((item) => {
      const matchCam = cameraFilter === 'all'
        || String(item.location || '').toLowerCase().includes(cameraFilter.toLowerCase());
      const matchType = typeFilter === 'all' || item.type === typeFilter;
      if (!matchCam || !matchType) return false;
      if (period === 'all') return true;
      const key = localDateKey(item.timestamp || item.date);
      if (!key) return false;
      if (period === 'daily') return key === dateInput;
      if (period === 'monthly') return key.startsWith(monthPrefix);
      const dt = new Date(`${key}T12:00:00`);
      return !Number.isNaN(dt.getTime()) && dt >= weekStart && dt <= endDate;
    });
  }, [liveViolations, period, dateInput, cameraFilter, typeFilter]);

  const hasFilters = cameraFilter !== 'all' || typeFilter !== 'all' || period !== 'daily' || dateInput !== today();
  const resetFilters = () => {
    setPeriod('daily');
    setDateInput(today());
    setCameraFilter('all');
    setTypeFilter('all');
  };

  const quickExportCsv = () => {
    const rows = [
      ['ID', 'Timestamp', 'Plate/Vehicle', 'Category', 'Location', 'Severity', 'Case Status'],
      ...matchingLive.map((item) => [
        item.id,
        item.timestamp || item.date || '',
        item.licensePlate || item.vehicle || '',
        item.type || '',
        item.location || '',
        item.severity || 'Medium',
        item.caseStatus || 'New',
      ]),
    ];
    const csv = rows.map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `traffic-report-${period}-${period === 'all' ? today() : dateControl}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const generate = async () => {
    setGenerating(true);
    setError('');
    try {
      if (period === 'all') {
        const byType = {};
        let highSeverity = 0;
        let verifiedCases = 0;
        let pendingCases = 0;
        let closedCases = 0;
        liveViolations.forEach((item) => {
          byType[item.type || 'Other'] = (byType[item.type || 'Other'] || 0) + 1;
          if (['high', 'critical'].includes(String(item.severity || '').toLowerCase())) highSeverity += 1;
          const st = item.caseStatus || 'New';
          if (st === 'Verified') verifiedCases += 1;
          else if (st === 'Closed') closedCases += 1;
          else pendingCases += 1;
        });
        setReportData({
          period: 'all',
          dateInput: 'All recorded history',
          report: { generatedAt: new Date().toLocaleString() },
          items: liveViolations,
          summary: {
            total: liveViolations.length,
            highSeverity,
            verifiedCases,
            pendingCases,
            closedCases,
            byType,
            cameraHealth: {
              total: cameras.length,
              online: onlineCameras,
              offline: Math.max(0, cameras.length - onlineCameras),
              availability: availabilityPct,
              attention: cameras
                .filter((c) => String(c.status).toLowerCase() !== 'online')
                .map((c) => ({ name: c.name, location: c.location || c.ip || 'Unassigned', reason: 'Offline' })),
            },
          },
        });
      } else {
        const response = await api.post('/reports/generate', { period, dateInput });
        setReportData({ ...response.data, period, dateInput });
      }
    } catch (requestError) {
      setReportData(null);
      setError(requestError.response?.data?.error || 'Unable to generate this report. Please try again.');
    } finally {
      setGenerating(false);
    }
  };

  const filteredItems = useMemo(() => {
    const base = reportData?.items || [];
    return base.filter((item) => {
      const matchCam = cameraFilter === 'all'
        || String(item.location || '').toLowerCase().includes(cameraFilter.toLowerCase());
      const matchType = typeFilter === 'all' || item.type === typeFilter;
      return matchCam && matchType;
    });
  }, [reportData, cameraFilter, typeFilter]);

  const computedSummary = useMemo(() => {
    if (!reportData) return {};
    if (cameraFilter === 'all' && typeFilter === 'all') {
      return reportData.summary || {};
    }
    const byType = {};
    let highSeverity = 0;
    filteredItems.forEach((item) => {
      byType[item.type || 'Other'] = (byType[item.type || 'Other'] || 0) + 1;
      if (['high', 'critical'].includes(String(item.severity || '').toLowerCase())) {
        highSeverity += 1;
      }
    });
    return {
      ...(reportData.summary || {}),
      total: filteredItems.length,
      highSeverity,
      byType,
    };
  }, [reportData, filteredItems, cameraFilter, typeFilter]);

  const cameraHealth = reportData?.summary?.cameraHealth || {};

  const download = async (endpoint, extension) => {
    if (!reportData) return;
    setError('');
    try {
      const response = await api.post(
        endpoint,
        { items: filteredItems, summary: computedSummary, period, dateInput },
        { responseType: 'blob' }
      );
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = `traffic-report-${period}-${dateInput}.${extension}`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (requestError) {
      setError(requestError.response?.data?.error || `Unable to export ${extension.toUpperCase()}.`);
    }
  };

  const downloadJson = () => {
    if (!reportData) return;
    const payload = {
      period,
      dateInput,
      filters: { camera: cameraFilter, type: typeFilter },
      generatedAt: reportData.report?.generatedAt || new Date().toISOString(),
      summary: computedSummary,
      items: filteredItems,
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `traffic-report-${period}-${dateInput}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <main className="reports-page">
      {/* Hero */}
      <section className="reports-hero">
        <div>
          <p className="reports-eyebrow">
            <span className="rep-live-dot" aria-hidden="true" />
            COMPLIANCE &amp; OPERATIONS
          </p>
          <h1>Traffic reports, ready to act on.</h1>
          <p>Build daily, weekly, or monthly audit-ready reports directly from live detections, case reviews, and camera health.</p>
        </div>

        <div className="report-hero-mark">
          <span>LIVE DATABASE</span>
          <strong>{liveViolations.length}</strong>
          <div className="rep-hero-meter" aria-label={`${availabilityPct}% cameras online`}>
            <span style={{ width: `${availabilityPct}%` }} />
          </div>
          <small>{onlineCameras}/{cameras.length} cameras online ({availabilityPct}%)</small>
        </div>
      </section>

      {/* Configuration Workspace */}
      <section className="report-workspace">
        <div className="report-config">
          <div className="config-heading">
            <div>
              <p className="reports-eyebrow">CREATE A REPORT</p>
              <h2>Configure your reporting period</h2>
            </div>
            <span className="secure-chip">
              <i className="rep-live-dot" aria-hidden="true" /> Verified data
            </span>
          </div>

          <div className="period-tabs" role="tablist">
            {Object.entries(labels).map(([key, meta]) => (
              <button
                type="button"
                role="tab"
                aria-selected={period === key}
                key={key}
                className={period === key ? 'active' : ''}
                onClick={() => setPeriod(key)}
              >
                <b>{meta.num}</b>
                <span>{meta.label}</span>
                <small>{meta.sub}</small>
              </button>
            ))}
          </div>

          <div className="report-fields-grid">
            <label>
              {period === 'all' ? 'Date range' : period === 'monthly' ? 'Select month' : period === 'weekly' ? 'Week ending' : 'Report date'}
              {period === 'all' ? (
                <div className="all-range-static">All recorded dates</div>
              ) : (
                <input
                  type={period === 'monthly' ? 'month' : 'date'}
                  value={dateControl}
                  onChange={(event) => setDateInput(period === 'monthly' ? `${event.target.value}-01` : event.target.value)}
                />
              )}
            </label>

            <label>
              Camera scope
              <select value={cameraFilter} onChange={(event) => setCameraFilter(event.target.value)}>
                <option value="all">All cameras ({cameras.length})</option>
                {cameras.map((cam) => (
                  <option key={cam.id} value={cam.name}>{cam.name}</option>
                ))}
              </select>
            </label>

            <label>
              Event type
              <select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}>
                {eventTypes.map((name) => (
                  <option key={name} value={name}>{name === 'all' ? 'All event types' : name}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="generate-row">
            <div className="generate-meta">
              <span className={`match-pill ${matchingLive.length > 0 ? 'has-data' : 'empty'}`}>
                <i aria-hidden="true" />
                {matchingLive.length} record{matchingLive.length === 1 ? '' : 's'} match
              </span>
              <p className="generate-desc">{labels[period].desc}</p>
            </div>
            <div className="generate-btns">
              <button
                type="button"
                className="quick-csv-btn"
                onClick={quickExportCsv}
                disabled={!matchingLive.length}
                title="Download matching records directly as CSV"
              >
                ↓ Export CSV
              </button>
              <button type="button" className="generate-report" onClick={generate} disabled={generating}>
                <span>{generating ? 'Building report…' : 'Generate report →'}</span>
              </button>
            </div>
          </div>

          {error && (
            <div className="report-error" role="alert">
              <span>{error}</span>
              <button type="button" onClick={() => setError('')} aria-label="Dismiss error">×</button>
            </div>
          )}
        </div>

        <aside className="report-side-info">
          <div>
            <p className="reports-eyebrow">INCLUDED IN EVERY REPORT</p>
            <h3>Clear, audit-ready reporting.</h3>
            <ul>
              <li>
                <i>✓</i>
                <span>
                  <strong>Case review status</strong>
                  <small>Verified, under review, and closed cases.</small>
                </span>
              </li>
              <li>
                <i>✓</i>
                <span>
                  <strong>Camera health</strong>
                  <small>Online, offline, and availability summary.</small>
                </span>
              </li>
              <li>
                <i>✓</i>
                <span>
                  <strong>Detailed incident ledger</strong>
                  <small>Time, plate crop, location, and severity.</small>
                </span>
              </li>
            </ul>
          </div>

          <div className="side-data-note">
            <div className="side-scope-head">
              <span>Current scope</span>
              {hasFilters && (
                <button type="button" className="scope-reset-link" onClick={resetFilters}>Reset</button>
              )}
            </div>
            <strong>{labels[period].label}</strong>
            <small>
              {period === 'all' ? 'All dates' : dateControl} · {cameraFilter === 'all' ? 'All cameras' : cameraFilter} · {typeFilter === 'all' ? 'All types' : typeFilter}
            </small>
          </div>
        </aside>
      </section>

      {/* Pre-Generate Live Summary OR Generated Report */}
      {!reportData ? (
        <section className="report-empty">
          <div className="empty-top">
            <div className="empty-file" aria-hidden="true">▤</div>
            <div>
              <p className="reports-eyebrow">LIVE SNAPSHOT</p>
              <h2>Ready to build your {labels[period].label.toLowerCase()}</h2>
              <p>Currently tracking <strong>{liveViolations.length}</strong> stored record{liveViolations.length === 1 ? '' : 's'} ({liveUnderReview} under review, {liveVerified} verified) across <strong>{onlineCameras}/{cameras.length}</strong> online cameras.</p>
            </div>
          </div>

          <div className="empty-stats-row">
            <div className="snap-cyan"><small>Total logged</small><strong>{liveViolations.length}</strong></div>
            <div className="snap-amber"><small>Under review</small><strong className="warn-val">{liveUnderReview}</strong></div>
            <div className="snap-emerald"><small>Verified</small><strong className="ok-val">{liveVerified}</strong></div>
            <div className="snap-blue"><small>Cameras online</small><strong className="cyan-val">{onlineCameras}/{cameras.length}</strong></div>
          </div>

          <div className="empty-cta-row">
            <button type="button" className="generate-report" onClick={generate} disabled={generating}>
              <span>{generating ? 'Building report…' : 'Generate now →'}</span>
            </button>
            <Link to="/violations" className="empty-secondary-link">Open Violation Ledger →</Link>
          </div>
        </section>
      ) : (
        <section className="report-preview" id="traffic-report-preview">
          <header className="preview-header">
            <div>
              <p className="reports-eyebrow">GENERATED REPORT</p>
              <h2>Traffic enforcement report</h2>
              <p>
                {labels[period].label} · {dateInput} · Generated {reportData.report?.generatedAt || 'just now'}
              </p>
            </div>
            <div className="report-actions">
              <button type="button" onClick={() => download('/reports/export-csv', 'csv')}>↓ CSV</button>
              <button type="button" onClick={() => download('/reports/export-pdf', 'pdf')}>▧ PDF</button>
              <button type="button" onClick={downloadJson}>{'{}'} JSON</button>
              <button type="button" onClick={() => window.print()}>⎙ Print</button>
            </div>
          </header>

          {/* Summary KPIs */}
          <div className="report-summary">
            <article className="rep-kpi cyan">
              <span>Total incidents</span>
              <strong>{computedSummary.total ?? 0}</strong>
              <small>In selected scope</small>
            </article>
            <article className="rep-kpi rose">
              <span>High severity</span>
              <strong>{computedSummary.highSeverity ?? 0}</strong>
              <small>Priority follow-up</small>
            </article>
            <article className="rep-kpi emerald">
              <span>Verified cases</span>
              <strong>{computedSummary.verifiedCases ?? 0}</strong>
              <small>Operator confirmed</small>
            </article>
            <article className="rep-kpi amber">
              <span>Pending cases</span>
              <strong>{computedSummary.pendingCases ?? 0}</strong>
              <small>New or under review</small>
            </article>
          </div>

          {/* Case Review Progress */}
          <div className="report-table-section">
            <div className="table-heading">
              <div>
                <h3>Case review progress</h3>
                <p>Operator workflow for incidents in this reporting period.</p>
              </div>
              <span className="secure-chip">● {computedSummary.closedCases ?? 0} closed</span>
            </div>
            <div className="case-progress-row">
              <article><span className="case-dot verified" /><div><strong>{computedSummary.verifiedCases ?? 0}</strong><small>Verified</small></div></article>
              <article><span className="case-dot pending" /><div><strong>{computedSummary.pendingCases ?? 0}</strong><small>Pending review</small></div></article>
              <article><span className="case-dot closed" /><div><strong>{computedSummary.closedCases ?? 0}</strong><small>Closed</small></div></article>
            </div>
          </div>

          {/* Camera Health */}
          <div className="report-table-section">
            <div className="table-heading">
              <div>
                <h3>Camera health summary</h3>
                <p>{cameraHealth.online ?? 0} of {cameraHealth.total ?? 0} configured feeds are online.</p>
              </div>
              <span className={`camera-availability ${(cameraHealth.offline ?? 0) > 0 ? 'attention' : ''}`}>
                {cameraHealth.availability ?? 0}% available
              </span>
            </div>
            <div className="camera-health-grid">
              <article><span>Online feeds</span><strong className="ok-val">{cameraHealth.online ?? 0}</strong></article>
              <article><span>Offline feeds</span><strong className={(cameraHealth.offline ?? 0) > 0 ? 'danger-val' : ''}>{cameraHealth.offline ?? 0}</strong></article>
              <article><span>Availability</span><strong className="cyan-val">{cameraHealth.availability ?? 0}%</strong></article>
            </div>
            {cameraHealth.attention?.length > 0 && (
              <div className="camera-attention-list">
                {cameraHealth.attention.map((camera) => (
                  <div key={`${camera.name}-${camera.location}`}>
                    <i>!</i>
                    <span>
                      <strong>{camera.name}</strong>
                      <small>{camera.location} · {camera.reason}</small>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Breakdown */}
          <div className="report-table-section">
            <div className="table-heading">
              <div>
                <h3>Violation breakdown</h3>
                <p>Incidents grouped by category.</p>
              </div>
            </div>
            <div className="breakdown-row">
              {Object.entries(computedSummary.byType || {}).map(([type, count]) => (
                <div key={type}>
                  <span>{type}</span>
                  <strong>{count}</strong>
                </div>
              ))}
              {!Object.keys(computedSummary.byType || {}).length && (
                <p className="no-data">No violations were recorded in this scope.</p>
              )}
            </div>
          </div>

          {/* Incident Ledger */}
          <div className="report-table-section">
            <div className="table-heading">
              <div>
                <h3>Incident ledger</h3>
                <p>{filteredItems.length} event{filteredItems.length === 1 ? '' : 's'} in this report.</p>
              </div>
              <span className="secure-chip">● Source verified</span>
            </div>
            <div className="ledger-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Timestamp</th>
                    <th>Plate / Vehicle</th>
                    <th>Category</th>
                    <th>Location</th>
                    <th>Severity</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredItems.length ? filteredItems.map((item) => (
                    <tr key={item.id}>
                      <td className="mono-cell">{item.timestamp}</td>
                      <td>
                        <div className="rep-plate-cell">
                          {item.plateCropPath && (
                            <AuthenticatedMedia
                              path={item.plateCropPath}
                              alt={`Plate ${item.licensePlate || item.vehicle}`}
                              className="rep-plate-thumb"
                            />
                          )}
                          <strong>{item.licensePlate || item.vehicle}</strong>
                        </div>
                      </td>
                      <td><span className="violation-pill">{item.type}</span></td>
                      <td className="muted-cell">{item.location}</td>
                      <td>
                        <span className={`severity severity-${(item.severity || 'medium').toLowerCase()}`}>
                          {item.severity || 'Medium'}
                        </span>
                      </td>
                    </tr>
                  )) : (
                    <tr>
                      <td colSpan="5" className="no-data">No incidents logged in the selected range and filter.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}
    </main>
  );
}
