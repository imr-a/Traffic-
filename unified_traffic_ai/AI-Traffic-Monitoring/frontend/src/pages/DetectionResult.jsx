import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../services/api';
import AuthenticatedMedia from '../components/AuthenticatedMedia';
import './DetectionResult.css';

const BAR_COLORS = {
  'Plate Detection': '#38bdf8',
  'Speed Violation': '#fbbf24',
  'Wrong Way': '#fb923c',
  'Red Light Violation': '#f43f5e',
  'Helmet Violation': '#fb7185',
  'Triple Riding': '#a78bfa',
  Other: '#34d399',
};

const confTier = (value) => {
  if (value == null || Number.isNaN(value)) return 'muted';
  const pct = Math.round(value * 100);
  if (pct >= 75) return 'high';
  if (pct >= 45) return 'mid';
  return 'low';
};

const shortSource = (text = '') => {
  if (text.length <= 28) return text;
  if (/^ANPR\s*Scan\s*[·-]\s*/i.test(text)) {
    const rest = text.replace(/^ANPR\s*Scan\s*[·-]\s*/i, '');
    const extMatch = rest.match(/(\.[a-z0-9]{2,4})$/i);
    const ext = extMatch ? extMatch[1] : '';
    return `ANPR · ${rest.slice(0, 12).replace(/[_-]+$/, '')}…${ext}`;
  }
  return `${text.slice(0, 25)}…`;
};

const IconVehicles = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 17h14M6 12l2-5h8l2 5" />
    <rect x="3" y="12" width="18" height="6" rx="2" />
    <circle cx="7.5" cy="18.5" r="1.5" />
    <circle cx="16.5" cy="18.5" r="1.5" />
  </svg>
);

const IconPlate = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="7" width="18" height="10" rx="2" />
    <path d="M7 12h10" />
  </svg>
);

const IconAlert = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
    <path d="M12 9v4M12 17h.01" />
  </svg>
);

const IconGauge = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m12 14 4-4" />
    <path d="M3.34 19a10 10 0 1 1 17.32 0" />
  </svg>
);

const IconRefresh = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
    <path d="M21 3v5h-5" />
  </svg>
);

export default function DetectionResult() {
  const [tab, setTab] = useState('overview');
  const [detections, setDetections] = useState([]);
  const [stream, setStream] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshedAt, setRefreshedAt] = useState(null);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('All');
  const navigate = useNavigate();

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [records, health] = await Promise.all([
        api.get('/violations', { params: { _refresh: Date.now() } }),
        api.get('/detection/stream-status'),
      ]);
      setDetections(Array.isArray(records.data) ? records.data : []);
      setStream(health.data);
      setRefreshedAt(new Date());
    } catch (reason) {
      setError(reason.response?.data?.error || 'Unable to load detection records.');
    } finally {
      setLoading(false);
    }
  };

  const fullRefresh = () => {
    setLoading(true);
    setError('');
    setSearch('');
    setTypeFilter('All');
    setTab('overview');
    setDetections([]);
    setStream(null);
    window.location.reload();
  };

  useEffect(() => {
    load();
  }, []);

  const metrics = useMemo(() => {
    const vehicles = new Set(detections.map((item) => item.licensePlate || item.vehicle).filter(Boolean)).size;
    const plates = detections.filter((item) => item.type === 'Plate Detection' || item.licensePlate).length;
    const helmet = detections.filter((item) => item.type === 'Helmet Violation').length;
    const triple = detections.filter((item) => item.type === 'Triple Riding').length;
    const speed = detections.filter((item) => item.type === 'Speed Violation').length;
    const wrongWay = detections.filter((item) => item.type === 'Wrong Way').length;
    const redLight = detections.filter((item) => item.type === 'Red Light Violation').length;
    const safetyAlerts = helmet + triple + speed + wrongWay + redLight;
    const confValues = detections
      .map((item) => item.plateConfidence)
      .filter((value) => typeof value === 'number' && !Number.isNaN(value));
    const avgConfidence = confValues.length
      ? Math.round((confValues.reduce((sum, value) => sum + value, 0) / confValues.length) * 100)
      : null;

    return { vehicles, plates, helmet, triple, speed, safetyAlerts, avgConfidence };
  }, [detections]);

  const breakdown = useMemo(() => {
    const counts = {
      'Plate Detection': 0,
      'Speed Violation': 0,
      'Wrong Way': 0,
      'Red Light Violation': 0,
      'Helmet Violation': 0,
      'Triple Riding': 0,
    };
    detections.forEach((item) => {
      if (Object.prototype.hasOwnProperty.call(counts, item.type)) {
        counts[item.type] += 1;
      } else {
        counts.Other = (counts.Other || 0) + 1;
      }
    });
    const total = detections.length;
    return Object.entries(counts).map(([label, count]) => ({
      label,
      count,
      percent: total ? Math.round((count / total) * 100) : 0,
      color: BAR_COLORS[label] || '#38bdf8',
    }));
  }, [detections]);

  const availableTypes = useMemo(
    () => ['All', ...new Set(detections.map((item) => item.type).filter(Boolean))],
    [detections]
  );

  const filteredRows = useMemo(() => (
    detections.filter((item) => {
      const q = search.trim().toLowerCase();
      const matchesSearch = !q
        || `${item.vehicle || ''} ${item.licensePlate || ''} ${item.location || ''} ${item.type || ''}`
          .toLowerCase()
          .includes(q);
      const matchesType = typeFilter === 'All' || item.type === typeFilter;
      return matchesSearch && matchesType;
    })
  ), [detections, search, typeFilter]);

  const latest = useMemo(() => detections[0] || null, [detections]);
  const recentPreviews = useMemo(
    () => detections.filter((item) => item.evidencePath || item.plateCropPath).slice(0, 3),
    [detections]
  );

  const downloadCsv = () => {
    const content = [
      ['Record ID', 'Plate / Vehicle', 'Type', 'Location', 'Confidence', 'Status', 'Timestamp'],
      ...detections.map((item) => [
        item.id,
        item.licensePlate || item.vehicle || '',
        item.type || '',
        item.location || '',
        item.plateConfidence != null ? `${Math.round(item.plateConfidence * 100)}%` : 'N/A',
        item.caseStatus || 'New',
        item.timestamp || item.date || '',
      ]),
    ]
      .map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(','))
      .join('\n');
    const url = URL.createObjectURL(new Blob([content], { type: 'text/csv' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'traffic_detection_records.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <main className="results-page">
      {/* Header */}
      <header className="results-head">
        <div>
          <span className="results-eyebrow">Evidence Workspace</span>
          <h1>Detection results</h1>
          <p>Review real-time detections, inspect captured plate images, and export verified records.</p>
        </div>
        <div className="results-head-actions">
          <button type="button" className="btn-ghost" onClick={fullRefresh} disabled={loading}>
            <span className={`btn-ico ${loading ? 'spin' : ''}`}><IconRefresh /></span>
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
          <button type="button" className="btn-primary" onClick={() => navigate('/upload')}>
            Analyse new video →
          </button>
        </div>
      </header>

      {error && (
        <div className="results-error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={load}>Retry</button>
        </div>
      )}

      {/* Sync Banner */}
      <section className="results-summary">
        <div className="summary-intro">
          <span className="summary-icon" aria-hidden="true">✦</span>
          <div>
            <strong>
              {loading
                ? 'Synchronising evidence ledger…'
                : `${detections.length} record${detections.length === 1 ? '' : 's'} ready for review`}
            </strong>
            <small>
              {latest
                ? `Latest event: ${latest.type} · ${latest.licensePlate || latest.vehicle || 'Vehicle'} · ${latest.location || 'Location pending'}`
                : 'No detection records have been logged yet.'}
            </small>
          </div>
        </div>
        <div className="summary-status">
          <span className="sync-pill">
            <i className="sync-dot" aria-hidden="true" />
            {refreshedAt
              ? `Synced ${refreshedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
              : 'Syncing ledger…'}
          </span>
          <Link to="/violations" className="summary-action-link">
            Open ledger →
          </Link>
        </div>
      </section>

      {/* KPI Cards */}
      <section className="result-metric-grid">
        <article className="kpi-card cyan">
          <div className="kpi-top">
            <span className="kpi-icon" aria-hidden="true"><IconVehicles /></span>
            <small>Unique vehicles</small>
          </div>
          <strong>{metrics.vehicles}</strong>
          <p className="kpi-meta neutral">Across {detections.length} logged record{detections.length === 1 ? '' : 's'}</p>
        </article>

        <article className="kpi-card emerald">
          <div className="kpi-top">
            <span className="kpi-icon" aria-hidden="true"><IconPlate /></span>
            <small>Plate detections</small>
          </div>
          <strong>{metrics.plates}</strong>
          <p className="kpi-meta positive">
            {metrics.plates ? 'Captured with crop preview' : 'Run Plate Detection to log'}
          </p>
        </article>

        <article className={`kpi-card ${metrics.safetyAlerts > 0 ? 'rose' : 'slate'}`}>
          <div className="kpi-top">
            <span className="kpi-icon" aria-hidden="true"><IconAlert /></span>
            <small>Safety alerts</small>
          </div>
          <strong>{metrics.safetyAlerts}</strong>
          <div className="kpi-meter" aria-label="Safety alerts share">
            <span className="rose" style={{ width: `${detections.length ? Math.round((metrics.safetyAlerts / detections.length) * 100) : 0}%` }} />
          </div>
          <p className={`kpi-meta ${metrics.safetyAlerts > 0 ? 'warn' : 'muted'}`}>
            {metrics.safetyAlerts > 0
              ? `${detections.length ? Math.round((metrics.safetyAlerts / detections.length) * 100) : 0}% require review`
              : 'No safety alerts'}
          </p>
        </article>

        <article className="kpi-card blue">
          <div className="kpi-top">
            <span className="kpi-icon" aria-hidden="true"><IconGauge /></span>
            <small>Avg confidence</small>
          </div>
          <strong>{metrics.avgConfidence != null ? `${metrics.avgConfidence}%` : '—'}</strong>
          <div className="kpi-meter" aria-label="Average OCR confidence">
            <span className="blue" style={{ width: `${metrics.avgConfidence ?? 0}%` }} />
          </div>
          <p className="kpi-meta neutral">
            {metrics.avgConfidence != null ? 'Across OCR detections' : 'Awaiting OCR data'}
          </p>
        </article>
      </section>

      {/* Main Workspace */}
      <section className="results-workspace">
        <div className="results-panel">
          <div className="results-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'overview'}
              className={tab === 'overview' ? 'active' : ''}
              onClick={() => setTab('overview')}
            >
              Evidence overview
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'records'}
              className={tab === 'records' ? 'active' : ''}
              onClick={() => setTab('records')}
            >
              Detection records
              {detections.length > 0 && <span className="tab-count">{detections.length}</span>}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'breakdown'}
              className={tab === 'breakdown' ? 'active' : ''}
              onClick={() => setTab('breakdown')}
            >
              Incident mix
            </button>
          </div>

          {/* Overview Tab */}
          {tab === 'overview' && (
            <div className="overview-panel">
              {recentPreviews.length > 0 ? (
                <div className="recent-evidence-section">
                  <div className="section-subhead">
                    <div>
                      <span className="results-eyebrow">Latest Captures</span>
                      <h2>Recent detection evidence</h2>
                    </div>
                    <button type="button" className="text-link-btn" onClick={() => setTab('records')}>
                      View all {detections.length} →
                    </button>
                  </div>
                  <div className="evidence-preview-grid">
                    {recentPreviews.map((item) => {
                      const tier = confTier(item.plateConfidence);
                      const confPct = item.plateConfidence != null ? Math.round(item.plateConfidence * 100) : null;
                      return (
                        <Link key={item.id} to={`/violations/${item.id}`} className="evidence-mini-card">
                          <div className="evidence-mini-media">
                            <AuthenticatedMedia
                              path={item.evidencePath || item.plateCropPath}
                              alt={`Detection ${item.licensePlate || item.vehicle}`}
                              className="evidence-mini-img"
                            />
                            <span className="evidence-mini-id">#{item.id}</span>
                            <span className="evidence-mini-hover-tag">Inspect →</span>
                          </div>
                          <div className="evidence-mini-body">
                            <div className="evidence-mini-row">
                              <strong>{item.licensePlate || item.vehicle || 'Unidentified'}</strong>
                              {confPct != null && (
                                <span
                                  className={`conf-badge tier-${tier}`}
                                  title={tier === 'low' ? 'Low OCR confidence — please verify manually' : 'OCR confidence'}
                                >
                                  {confPct}%
                                </span>
                              )}
                            </div>
                            <small title={item.location || ''}>{shortSource(item.location || 'Recorded source')}</small>
                            <div className="evidence-mini-foot">
                              <span>{item.type}</span>
                              <span className={`mini-status ${String(item.caseStatus || 'New').toLowerCase().replaceAll(' ', '-')}`}>
                                {item.caseStatus || 'New'}
                              </span>
                            </div>
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="empty-video">
                  <div className="empty-play" aria-hidden="true">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <polygon points="5 3 19 12 5 21 5 3" />
                    </svg>
                  </div>
                  <div>
                    <span className="results-eyebrow">Evidence intake</span>
                    <h2>Begin with a verifiable source video</h2>
                    <p>Upload a road video or scan license plates to populate this workspace with real annotated frames and cropped plate images.</p>
                    <div className="intake-links">
                      <Link to="/upload">Upload video →</Link>
                      <Link to="/plate-detection">Plate Detection →</Link>
                      <Link to="/heatmap">Traffic Heatmap →</Link>
                    </div>
                  </div>
                </div>
              )}

              {/* Evidence Chain Timeline */}
              <div className="evidence-chain">
                <div className="chain-step">
                  <span className="chain-num">01</span>
                  <div className="chain-copy">
                    <strong>Source capture</strong>
                    <span>
                      {latest
                        ? `${latest.location || 'Recorded source'} · ${latest.timestamp || latest.date || 'Time pending'}`
                        : 'No source event available yet.'}
                    </span>
                  </div>
                </div>
                <div className="chain-step">
                  <span className="chain-num">02</span>
                  <div className="chain-copy">
                    <strong>Model review</strong>
                    <span>
                      {stream?.averageFps
                        ? `${stream.averageFps} FPS reported by the active stream.`
                        : 'On-demand YOLO & ANPR engines ready for analysis.'}
                    </span>
                  </div>
                </div>
                <div className="chain-step">
                  <span className="chain-num">03</span>
                  <div className="chain-copy">
                    <strong>Operator action</strong>
                    <span>Verify cropped plate images and evidence frames, then export only the records needed for the case.</span>
                  </div>
                </div>
              </div>

              <div className="overview-lower">
                <div>
                  <small>Evidence records</small>
                  <strong>{detections.length}</strong>
                  <p>Available for controlled review</p>
                </div>
                <div>
                  <small>Active stream</small>
                  <strong>{stream?.averageFps ? `${stream.averageFps} FPS` : 'Idle'}</strong>
                  <p>Live rate when camera connected</p>
                </div>
                <div>
                  <small>Audit state</small>
                  <strong className="accent-emerald">Traceable</strong>
                  <p>Time, plate &amp; location logged</p>
                </div>
              </div>
            </div>
          )}

          {/* Records Tab */}
          {tab === 'records' && (
            <div className="records-section">
              <div className="records-toolbar">
                <input
                  type="text"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search plate, location, or type…"
                />
                <select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}>
                  {availableTypes.map((name) => (
                    <option key={name} value={name}>{name}</option>
                  ))}
                </select>
              </div>
              <div className="records-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Record</th>
                      <th>Event</th>
                      <th>Plate / Vehicle</th>
                      <th>Confidence</th>
                      <th>Location</th>
                      <th>Status</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRows.length ? filteredRows.map((item) => {
                      const status = item.caseStatus || 'New';
                      return (
                        <tr key={item.id}>
                          <td className="mono-cell">#{item.id}</td>
                          <td><span className="event-pill">{item.type}</span></td>
                          <td>
                            <div className="table-plate-cell">
                              {item.plateCropPath && (
                                <AuthenticatedMedia
                                  path={item.plateCropPath}
                                  alt={`Plate ${item.licensePlate || item.vehicle}`}
                                  className="table-plate-thumb"
                                />
                              )}
                              <b>{item.licensePlate || item.vehicle || 'Unknown'}</b>
                            </div>
                          </td>
                          <td className="mono-cell">
                            {item.plateConfidence != null ? `${Math.round(item.plateConfidence * 100)}%` : '—'}
                          </td>
                          <td className="muted-cell">{item.location || '—'}</td>
                          <td>
                            <span className={`mini-status ${status.toLowerCase().replaceAll(' ', '-')}`}>
                              {status}
                            </span>
                          </td>
                          <td>
                            <Link to={`/violations/${item.id}`} className="row-view-link">
                              View →
                            </Link>
                          </td>
                        </tr>
                      );
                    }) : (
                      <tr>
                        <td colSpan="7" className="no-records">
                          No detection records match the current filter.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Incident Mix Tab */}
          {tab === 'breakdown' && (
            <div className="breakdown">
              {breakdown.map((item) => (
                <div key={item.label} className="breakdown-row">
                  <div className="breakdown-meta">
                    <span className="breakdown-label">
                      <i style={{ backgroundColor: item.color }} />
                      {item.label}
                    </span>
                    <span className="breakdown-values">
                      <strong>{item.count}</strong>
                      <small>{item.percent}%</small>
                    </span>
                  </div>
                  <div className="breakdown-track">
                    <div
                      className="breakdown-fill"
                      style={{ width: `${item.percent}%`, backgroundColor: item.color }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right Sidebar */}
        <aside className="results-side">
          <div className="export-panel">
            <span className="results-eyebrow">Case Export</span>
            <h2>Share controlled evidence</h2>
            <p>Export the current ledger for supervisor review, compliance reporting, or evidence hand-off.</p>
            <button type="button" className="export-primary" onClick={downloadCsv} disabled={!detections.length}>
              Download case CSV ↓
            </button>
            <button type="button" className="export-secondary" onClick={() => window.print()}>
              Print review brief
            </button>
          </div>

          <div className="quick-tools-panel">
            <span className="results-eyebrow">Quick Tools</span>
            <Link to="/plate-detection">Open Plate Detection <span>→</span></Link>
            <Link to="/heatmap">Live Traffic Heatmap <span>→</span></Link>
            <Link to="/violations">Full Violation Ledger <span>→</span></Link>
            <Link to="/challans">e-Challan Drafts <span>→</span></Link>
          </div>

          <div className="tip-panel">
            <span className="tip-icon" aria-hidden="true">i</span>
            <div>
              <strong>Evidence handling note</strong>
              <p>Detection records are review aids. Confirm the annotated frame and cropped plate image before any enforcement decision.</p>
              <Link to="/upload">Analyse source footage →</Link>
            </div>
          </div>
        </aside>
      </section>
    </main>
  );
}
