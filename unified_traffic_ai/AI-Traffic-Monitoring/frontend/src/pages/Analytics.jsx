import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import './Analytics.css';

const CATEGORY_COLORS = {
  'Plate Detection': '#06D6E8',
  'Speed Violation': '#F59E0B',
  'Wrong Way': '#fb923c',
  'Red Light Violation': '#F43F5E',
  'Helmet Violation': '#e879f9',
  'Triple Riding': '#A78BFA',
  Other: '#10B981',
};

const RANGE_OPTIONS = [
  { key: 'all', label: 'All' },
  { key: 'today', label: 'Today' },
  { key: 'week', label: '7d' },
  { key: 'month', label: '30d' },
];

const categorize = (value = '') => {
  if (value === 'Plate Detection') return 'Plate Detection';
  if (value.includes('Red Light')) return 'Red Light Violation';
  if (value.includes('Wrong Way')) return 'Wrong Way';
  if (value.includes('Helmet')) return 'Helmet Violation';
  if (value.includes('Speed')) return 'Speed Violation';
  if (value.includes('Triple')) return 'Triple Riding';
  return 'Other';
};

const parseEventDate = (item) => {
  const raw = item?.timestamp || item?.date || '';
  if (!raw) return null;
  const normalized = raw.includes('T') ? raw : raw.replace(' ', 'T');
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const localDateKey = (date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const IconVehicles = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 17h14M6 12l2-5h8l2 5" />
    <rect x="3" y="12" width="18" height="6" rx="2" />
    <circle cx="7.5" cy="18.5" r="1.5" />
    <circle cx="16.5" cy="18.5" r="1.5" />
  </svg>
);

const IconAlert = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
    <path d="M12 9v4M12 17h.01" />
  </svg>
);

const IconCameraCheck = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
    <path d="m9 13 2 2 4-4" />
  </svg>
);

const IconVerified = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    <path d="m9 12 2 2 4-4" />
  </svg>
);

const IconRefresh = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
    <path d="M21 3v5h-5" />
  </svg>
);

export default function Analytics() {
  const [range, setRange] = useState('all'); // all | today | week | month
  const [cameraScope, setCameraScope] = useState('all');
  const [violations, setViolations] = useState([]);
  const [cameras, setCameras] = useState([]);
  const [hoveredCategory, setHoveredCategory] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [syncedAt, setSyncedAt] = useState(null);

  const load = useCallback(async () => {
    setError('');
    try {
      const [vRes, cRes] = await Promise.all([
        api.get('/violations', { params: { _refresh: Date.now() } }),
        api.get('/cameras'),
      ]);
      setViolations(Array.isArray(vRes.data) ? vRes.data : []);
      setCameras(Array.isArray(cRes.data) ? cRes.data : []);
      setSyncedAt(new Date());
    } catch {
      setError('Live analytics could not be loaded. Confirm the backend is running on port 5001.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setTimeout(() => setRefreshing(false), 300);
  };

  const hasFilters = range !== 'all' || cameraScope !== 'all';
  const resetFilters = () => {
    setRange('all');
    setCameraScope('all');
  };

  const filtered = useMemo(() => {
    const now = new Date();
    const todayKey = localDateKey(now);
    const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    return violations.filter((item) => {
      if (cameraScope !== 'all') {
        const loc = String(item.location || '').toLowerCase();
        if (!loc.includes(cameraScope.toLowerCase())) return false;
      }
      if (range === 'all') return true;
      const dt = parseEventDate(item);
      if (!dt) return false;
      if (range === 'today') return localDateKey(dt) === todayKey;
      if (range === 'week') return dt >= weekAgo;
      if (range === 'month') return dt >= monthAgo;
      return true;
    });
  }, [violations, range, cameraScope]);

  const stats = useMemo(() => {
    const total = filtered.length;
    const uniqueVehicles = new Set(filtered.map((item) => item.licensePlate || item.vehicle).filter(Boolean)).size;
    const verified = filtered.filter((item) => (item.caseStatus || 'New') === 'Verified').length;
    const verifiedRate = total ? Math.round((verified / total) * 100) : 0;
    const pendingReview = filtered.filter((item) => ['New', 'Under review'].includes(item.caseStatus || 'New')).length;
    const confValues = filtered
      .map((item) => item.plateConfidence)
      .filter((val) => typeof val === 'number' && !Number.isNaN(val));
    const avgConfidence = confValues.length
      ? Math.round((confValues.reduce((sum, val) => sum + val, 0) / confValues.length) * 1000) / 10
      : null;

    const onlineCameras = cameras.filter((cam) => String(cam.status).toLowerCase() === 'online').length;
    const availability = cameras.length ? Math.round((onlineCameras / cameras.length) * 100) : 0;

    return {
      total,
      uniqueVehicles,
      verified,
      verifiedRate,
      pendingReview,
      avgConfidence,
      confCount: confValues.length,
      onlineCameras,
      availability,
    };
  }, [filtered, cameras]);

  const ocrTier = useMemo(() => {
    if (stats.avgConfidence == null) return { label: 'Awaiting OCR', cls: 'muted' };
    if (stats.avgConfidence >= 75) return { label: 'High quality', cls: 'high' };
    if (stats.avgConfidence >= 45) return { label: 'Moderate', cls: 'moderate' };
    return { label: 'Low signal', cls: 'low' };
  }, [stats.avgConfidence]);

  const distribution = useMemo(() => {
    const counts = {
      'Plate Detection': 0,
      'Speed Violation': 0,
      'Wrong Way': 0,
      'Red Light Violation': 0,
      'Helmet Violation': 0,
      'Triple Riding': 0,
      Other: 0,
    };
    filtered.forEach((item) => {
      counts[categorize(item.type)] += 1;
    });
    const total = filtered.length;
    return Object.entries(counts)
      .filter(([name, value]) => name !== 'Other' || value > 0)
      .map(([name, value]) => ({
        name,
        value,
        percentage: total ? Math.round((value / total) * 100) : 0,
        color: CATEGORY_COLORS[name],
      }))
      .sort((a, b) => b.value - a.value);
  }, [filtered]);

  const conicGradient = useMemo(() => {
    if (!filtered.length) {
      return 'conic-gradient(#1e293b 0% 100%)';
    }
    let cursor = 0;
    const parts = distribution
      .filter((item) => item.value > 0)
      .map((item) => {
        const start = cursor;
        cursor += (item.value / filtered.length) * 100;
        return `${item.color} ${start.toFixed(2)}% ${cursor.toFixed(2)}%`;
      });
    return `conic-gradient(${parts.join(', ')})`;
  }, [distribution, filtered.length]);

  const activeSlice = hoveredCategory
    ? distribution.find((item) => item.name === hoveredCategory) || null
    : null;

  const dailyFlow = useMemo(() => {
    const days = [];
    const now = new Date();
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      days.push({
        key: localDateKey(d),
        label: d.toLocaleDateString([], { weekday: 'short' }),
        shortDate: d.toLocaleDateString([], { month: 'short', day: 'numeric' }),
        count: 0,
      });
    }
    const map = Object.fromEntries(days.map((d) => [d.key, d]));
    filtered.forEach((item) => {
      const dt = parseEventDate(item);
      if (dt) {
        const k = localDateKey(dt);
        if (map[k]) map[k].count += 1;
      }
    });
    const maxCount = Math.max(1, ...days.map((d) => d.count));
    const peak = [...days].sort((a, b) => b.count - a.count)[0];
    const sum = days.reduce((acc, d) => acc + d.count, 0);
    return { days, maxCount, peak, average: (sum / 7).toFixed(1) };
  }, [filtered]);

  const hourlyBars = useMemo(() => {
    const buckets = Array.from({ length: 24 }, (_, hour) => ({ hour, count: 0 }));
    filtered.forEach((item) => {
      const dt = parseEventDate(item);
      if (dt) buckets[dt.getHours()].count += 1;
    });
    const maxCount = Math.max(1, ...buckets.map((b) => b.count));
    const peakHour = [...buckets].sort((a, b) => b.count - a.count)[0];
    return { buckets, maxCount, peakHour: peakHour?.count > 0 ? `${String(peakHour.hour).padStart(2, '0')}:00` : 'N/A' };
  }, [filtered]);

  const locationCounts = useMemo(() => {
    const map = new Map();
    filtered.forEach((item) => {
      const key = item.location || 'Unspecified';
      map.set(key, (map.get(key) || 0) + 1);
    });
    return [...map.entries()]
      .map(([location, count]) => ({ location, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
  }, [filtered]);

  const exportCsv = () => {
    const rows = [
      ['Metric', 'Value'],
      ['Reporting period', range],
      ['Camera scope', cameraScope === 'all' ? 'All cameras' : cameraScope],
      ['Unique vehicles', stats.uniqueVehicles],
      ['Logged events', stats.total],
      ['Verified cases', stats.verified],
      ['Avg OCR confidence', stats.avgConfidence != null ? `${stats.avgConfidence}%` : 'N/A'],
      ['OCR scored records', stats.confCount],
      ['Online cameras', `${stats.onlineCameras}/${cameras.length}`],
      ...distribution.map((item) => [item.name, item.value]),
    ];
    const csv = rows.map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `traffic-analytics-${localDateKey(new Date())}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <main className="analytics-page">
      {/* Hero */}
      <section className="analytics-hero">
        <div>
          <p className="analytics-eyebrow">
            <span className="analytics-dot" aria-hidden="true" />
            OPERATIONS INTELLIGENCE
          </p>
          <h1>Analytics that make traffic clearer.</h1>
          <p>100% live metrics calculated directly from stored detections, OCR confidence scores, and connected camera feeds.</p>
        </div>

        <div className="hero-accuracy">
          <div className="hero-acc-top">
            <span>Avg OCR confidence</span>
            <b className={`ocr-tier ${ocrTier.cls}`}>{ocrTier.label}</b>
          </div>
          <strong>
            {stats.avgConfidence != null ? (
              <>
                {stats.avgConfidence.toFixed(1)}
                <small>%</small>
              </>
            ) : (
              '—'
            )}
          </strong>
          <div className="hero-ocr-bar" aria-label="Average OCR confidence gauge">
            <span
              className={ocrTier.cls}
              style={{ width: `${stats.avgConfidence != null ? Math.min(100, stats.avgConfidence) : 0}%` }}
            />
          </div>
          <em>
            <i className={ocrTier.cls} />
            {stats.confCount > 0
              ? `From ${stats.confCount} OCR-scored event${stats.confCount === 1 ? '' : 's'}`
              : 'Awaiting OCR detections'}
          </em>
        </div>
      </section>

      {/* Filters & Controls */}
      <section className="analytics-controls">
        <div className="control-group">
          <div className="control-field">
            <span className="control-label">Reporting period</span>
            <div className="period-pills" role="group" aria-label="Reporting period">
              {RANGE_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  className={range === opt.key ? 'active' : ''}
                  onClick={() => setRange(opt.key)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <label className="control-field">
            <span className="control-label">Camera scope</span>
            <select value={cameraScope} onChange={(e) => setCameraScope(e.target.value)}>
              <option value="all">All cameras ({cameras.length})</option>
              {cameras.map((cam) => (
                <option key={cam.id} value={cam.name}>{cam.name}</option>
              ))}
            </select>
          </label>

          {hasFilters && (
            <button type="button" className="analytics-reset-btn" onClick={resetFilters}>
              Reset filters
            </button>
          )}
        </div>

        <div className="analytics-actions">
          {syncedAt && (
            <span className="analytics-sync">
              <i className={refreshing ? 'is-syncing' : ''} aria-hidden="true" />
              Synced {syncedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
          )}
          <button type="button" className="analytics-ghost" onClick={exportCsv} disabled={!filtered.length && !cameras.length}>
            ↓ Export CSV
          </button>
          <button type="button" className="analytics-primary" onClick={refresh} disabled={refreshing || loading}>
            <span className={refreshing ? 'ana-spin' : ''}><IconRefresh /></span>
            {refreshing ? 'Syncing…' : 'Refresh data'}
          </button>
        </div>
      </section>

      {error && (
        <div className="analytics-error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} aria-label="Dismiss error">×</button>
        </div>
      )}

      {/* Real KPI Cards */}
      <section className="analytics-kpis">
        <article className="ana-kpi cyan">
          <div className="ana-kpi-top">
            <span className="ana-kpi-icon"><IconVehicles /></span>
            <small>Unique vehicles</small>
          </div>
          <strong>{stats.uniqueVehicles}</strong>
          <p>Distinct plates in selected range</p>
        </article>

        <Link to="/violations" className="ana-kpi rose is-link">
          <div className="ana-kpi-top">
            <span className="ana-kpi-icon"><IconAlert /></span>
            <small>Events logged</small>
          </div>
          <strong>{stats.total}</strong>
          <p>{stats.pendingReview ? `${stats.pendingReview} pending review →` : 'All caught up →'}</p>
        </Link>

        <article className="ana-kpi emerald">
          <div className="ana-kpi-top">
            <span className="ana-kpi-icon"><IconCameraCheck /></span>
            <small>Camera availability</small>
          </div>
          <strong>{stats.availability}%</strong>
          <div className="ana-kpi-meter" aria-label={`${stats.availability}% cameras online`}>
            <span className="emerald" style={{ width: `${stats.availability}%` }} />
          </div>
          <p>{stats.onlineCameras} of {cameras.length} cameras online</p>
        </article>

        <article className="ana-kpi amber">
          <div className="ana-kpi-top">
            <span className="ana-kpi-icon"><IconVerified /></span>
            <small>Verified cases</small>
          </div>
          <strong>{stats.verified}</strong>
          <div className="ana-kpi-meter" aria-label={`${stats.verifiedRate}% verified`}>
            <span className="amber" style={{ width: `${stats.verifiedRate}%` }} />
          </div>
          <p>{stats.total ? `${stats.verifiedRate}% verified rate` : 'No events yet'}</p>
        </article>
      </section>

      {/* Main Charts Grid */}
      <section className="analytics-grid">
        {/* 7-Day Real Activity Bar Chart */}
        <article className="analytics-panel traffic-panel">
          <header>
            <div>
              <p className="panel-kicker">VOLUME</p>
              <h2>7-day detection activity</h2>
            </div>
            <span className={`panel-pill ${dailyFlow.peak?.count > 0 ? 'positive' : ''}`}>
              {dailyFlow.peak?.count > 0 ? `Peak: ${dailyFlow.peak.count}` : 'Live timestamps'}
            </span>
          </header>

          <div className="bar-chart-wrap">
            <div className="bar-gridlines" aria-hidden="true">
              <span />
              <span />
              <span />
            </div>
            <div className="bar-chart">
              {dailyFlow.days.map((day) => {
                const heightPct = day.count > 0 ? Math.max(10, Math.round((day.count / dailyFlow.maxCount) * 100)) : 2;
                const isPeak = day.count > 0 && day.key === dailyFlow.peak?.key;
                return (
                  <div className={`bar-slot ${isPeak ? 'is-peak' : ''}`} key={day.key} title={`${day.shortDate}: ${day.count} event(s)`}>
                    <span className={`bar-value ${day.count > 0 ? 'active' : ''}`}>{day.count}</span>
                    <div className="bar-track">
                      <i
                        className={day.count > 0 ? 'has-data' : ''}
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <b>{day.label}</b>
                    <small className="bar-date">{day.shortDate}</small>
                  </div>
                );
              })}
            </div>
          </div>

          <footer>
            <div>
              <span>Peak day</span>
              <strong>{dailyFlow.peak?.count > 0 ? `${dailyFlow.peak.shortDate} · ${dailyFlow.peak.count}` : 'No data yet'}</strong>
            </div>
            <div>
              <span>Daily average</span>
              <strong>{dailyFlow.average} events</strong>
            </div>
          </footer>
        </article>

        {/* Real Incident Mix Donut */}
        <article className="analytics-panel distribution-panel">
          <header>
            <div>
              <p className="panel-kicker">INCIDENT MIX</p>
              <h2>Detection distribution</h2>
            </div>
            <span className="panel-pill">{stats.total} record{stats.total === 1 ? '' : 's'}</span>
          </header>

          <div className="distribution-body">
            <div className="donut" style={{ background: conicGradient }}>
              <div className="donut-hole">
                <strong style={activeSlice ? { color: activeSlice.color } : undefined}>
                  {activeSlice ? activeSlice.value : stats.total}
                </strong>
                <span>{activeSlice ? `${activeSlice.percentage}% share` : 'Total'}</span>
              </div>
            </div>

            <div className="distribution-list">
              {distribution.map((item) => (
                <Link
                  key={item.name}
                  to={`/violations?search=${encodeURIComponent(item.name)}`}
                  className={`dist-item ${hoveredCategory === item.name ? 'is-hovered' : ''}`}
                  onMouseEnter={() => setHoveredCategory(item.name)}
                  onMouseLeave={() => setHoveredCategory(null)}
                >
                  <div className="dist-row-head">
                    <span className="dist-left">
                      <i style={{ backgroundColor: item.color }} />
                      <span className="dist-name">{item.name}</span>
                    </span>
                    <span className="dist-right">
                      <small>{item.value}</small>
                      <strong>{item.percentage}%</strong>
                    </span>
                  </div>
                  <div className="dist-bar">
                    <span style={{ width: `${item.percentage}%`, backgroundColor: item.color }} />
                  </div>
                </Link>
              ))}
            </div>
          </div>

          <footer>
            <div>
              <span>Highest category</span>
              <strong>{distribution[0]?.value > 0 ? distribution[0].name : 'No data'}</strong>
            </div>
            <div>
              <span>Scope</span>
              <strong>{cameraScope === 'all' ? 'Network-wide' : cameraScope}</strong>
            </div>
          </footer>
        </article>

        {/* Real Hourly Activity Bar Chart */}
        <article className="analytics-panel hourly-panel">
          <header>
            <div>
              <p className="panel-kicker">TEMPORAL DISTRIBUTION</p>
              <h2>Hourly detection load</h2>
            </div>
            <span className="panel-pill positive">Peak: {hourlyBars.peakHour}</span>
          </header>

          <div className="hourly-chart">
            {hourlyBars.buckets.map((bucket) => {
              const pct = bucket.count > 0 ? Math.max(12, Math.round((bucket.count / hourlyBars.maxCount) * 100)) : 4;
              return (
                <div
                  key={bucket.hour}
                  className="hour-col"
                  title={`${String(bucket.hour).padStart(2, '0')}:00 — ${bucket.count} event(s)`}
                >
                  <div className="hour-track">
                    <i className={bucket.count > 0 ? 'has-data' : ''} style={{ height: `${pct}%` }} />
                  </div>
                  <span>{bucket.hour % 3 === 0 ? String(bucket.hour).padStart(2, '0') : ''}</span>
                </div>
              );
            })}
          </div>

          <div className="accuracy-score">
            <div>
              <span>Avg OCR confidence</span>
              <strong>{stats.avgConfidence != null ? `${stats.avgConfidence}%` : '—'}</strong>
            </div>
            <div>
              <span>Pending review</span>
              <strong>{stats.pendingReview}</strong>
            </div>
            <div>
              <span>Peak hour</span>
              <strong className="accent-cyan">{hourlyBars.peakHour}</strong>
            </div>
          </div>
        </article>

        {/* Real Camera Breakdown & Actions */}
        <article className="analytics-panel insight-panel">
          <header>
            <div>
              <p className="panel-kicker">TOP LOCATIONS</p>
              <h2>Camera &amp; zone activity</h2>
            </div>
            <Link to="/heatmap" className="panel-link">Heatmap →</Link>
          </header>

          <div className="location-list">
            {locationCounts.length > 0 ? locationCounts.map((loc) => (
              <div key={loc.location} className="location-row">
                <div className="location-meta">
                  <span>{loc.location}</span>
                  <strong>{loc.count}</strong>
                </div>
                <div className="location-track">
                  <i style={{ width: `${Math.round((loc.count / locationCounts[0].count) * 100)}%` }} />
                </div>
              </div>
            )) : (
              <p className="location-empty">
                No detections logged yet for this filter. Run <Link to="/plate-detection">Plate Detection</Link> to populate live analytics.
              </p>
            )}
          </div>

          <div className="insight-actions">
            <Link to="/violations" className="view-violations">
              Open Violation Ledger →
            </Link>
            <Link to="/plate-detection" className="view-secondary">
              Run Plate Detection
            </Link>
          </div>
        </article>
      </section>
    </main>
  );
}
