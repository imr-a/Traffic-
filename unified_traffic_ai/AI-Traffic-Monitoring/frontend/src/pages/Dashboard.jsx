import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../services/api';

const SEMANTIC_COLORS = {
  'Red Light Violation': '#F43F5E',
  'Wrong Way': '#FB923C',
  'Speed Violation': '#F59E0B',
  'Plate Detection': '#06D6E8',
  'Helmet Violation': '#A78BFA',
  'Triple Riding': '#E879F9',
};

const QUICK_ACTIONS = [
  { to: '/helmet-riding', title: 'Helmet & Triple Riding', sub: 'unified_traffic.pt', accent: '#A78BFA' },
  { to: '/traffic-rules', title: 'Speed & Signal Rules', sub: 'ByteTrack enforcement', accent: '#F59E0B' },
  { to: '/plate-detection', title: 'Plate Detection (ANPR)', sub: 'EasyOCR scanner', accent: '#06D6E8' },
  { to: '/challans', title: 'e-Challan Drafts', sub: 'MV Act billing', accent: '#10B981' },
];

const KpiIcon = ({ name }) => {
  const props = {
    width: 18,
    height: 18,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.9,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
  };
  switch (name) {
    case 'vehicle':
      return <svg {...props}><rect x="3" y="10" width="18" height="7" rx="2" /><path d="M5 10l2-4h10l2 4" /><circle cx="7.5" cy="17" r="1.5" /><circle cx="16.5" cy="17" r="1.5" /></svg>;
    case 'helmet':
      return <svg {...props}><path d="M4 13a8 8 0 0 1 16 0v3a2 2 0 0 1-2 2h-3l-2-3H4z" /><line x1="9" y1="18" x2="15" y2="18" /></svg>;
    case 'triple':
      return <svg {...props}><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /></svg>;
    case 'speed':
      return <svg {...props}><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" /></svg>;
    default:
      return null;
  }
};

const getTodayKey = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

function Dashboard() {
  const [cameras, setCameras] = useState([]);
  const [violations, setViolations] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(false);
  const [lastSynced, setLastSynced] = useState(null);
  const [dateRange, setDateRange] = useState('all'); // all | today | 7d | 30d
  const navigate = useNavigate();

  const load = async () => {
    setLoadError('');
    setLoading(true);
    try {
      const [cameraResult, violationResult, notificationResult] = await Promise.all([
        api.get('/cameras'),
        api.get('/violations'),
        api.get('/notifications?unread=true'),
      ]);
      setCameras(Array.isArray(cameraResult.data) ? cameraResult.data : []);
      setViolations(Array.isArray(violationResult.data) ? violationResult.data : []);
      setNotifications(Array.isArray(notificationResult.data) ? notificationResult.data : []);
      setLastSynced(new Date());
    } catch (requestError) {
      const status = requestError?.response?.status;
      setLoadError(
        status === 401 || status === 403
          ? 'Your session has expired. Please sign out and sign in again.'
          : 'Live operational data is temporarily unavailable. Check the backend on port 5001.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const todayCount = useMemo(() => {
    const todayKey = getTodayKey();
    return violations.filter((item) => item.date === todayKey).length;
  }, [violations]);

  const filteredViolations = useMemo(() => {
    if (dateRange === 'all') return violations;
    const now = new Date();
    const todayKey = getTodayKey();
    const cutoffMs = dateRange === '7d' ? 7 * 86400000 : dateRange === '30d' ? 30 * 86400000 : 0;
    return violations.filter((item) => {
      if (dateRange === 'today') return item.date === todayKey;
      const raw = String(item.timestamp || item.date || '');
      const parsed = new Date(raw.includes('T') ? raw : raw.replace(' ', 'T'));
      return !Number.isNaN(parsed.getTime()) && (now.getTime() - parsed.getTime()) <= cutoffMs;
    });
  }, [violations, dateRange]);

  const stats = useMemo(() => {
    const count = (name) => filteredViolations.filter((item) => item.type === name).length;
    const vehicles = new Set(filteredViolations.map((item) => item.licensePlate || item.vehicle).filter(Boolean)).size;
    return {
      vehicle: vehicles,
      helmet: count('Helmet Violation'),
      triple: count('Triple Riding'),
      speed: count('Speed Violation'),
    };
  }, [filteredViolations]);

  const chartBreakdown = useMemo(() => {
    const map = {};
    filteredViolations.forEach((v) => {
      const k = v.type || 'Other';
      map[k] = (map[k] || 0) + 1;
    });
    const total = filteredViolations.length;
    const maxVal = Math.max(1, ...Object.values(map));
    return Object.entries(map)
      .sort((a, b) => b[1] - a[1])
      .map(([label, count]) => ({
        label,
        count,
        sharePct: total ? Math.round((count / total) * 100) : 0,
        barPct: Math.round((count / maxVal) * 100),
        color: SEMANTIC_COLORS[label] || '#10B981',
      }));
  }, [filteredViolations]);

  const kpiCards = [
    { label: 'Unique vehicles', value: stats.vehicle, sub: 'Distinct plates / IDs in scope', icon: 'vehicle', accent: '#06D6E8', to: '/violations' },
    { label: 'Helmet violations', value: stats.helmet, sub: 'No-helmet detections logged', icon: 'helmet', accent: '#A78BFA', to: '/violations?search=Helmet%20Violation' },
    { label: 'Triple riding alerts', value: stats.triple, sub: 'Occupancy breaches logged', icon: 'triple', accent: '#E879F9', to: '/violations?search=Triple%20Riding' },
    { label: 'Speed threshold events', value: stats.speed, sub: 'Overspeed violations logged', icon: 'speed', accent: '#F59E0B', to: '/violations?search=Speed%20Violation' },
  ];

  const online = cameras.filter((item) => String(item.status).toLowerCase() === 'online').length;
  const offlineCount = Math.max(0, cameras.length - online);
  const availabilityPct = cameras.length ? Math.round((online / cameras.length) * 1000) / 10 : 0;
  const networkColor = availabilityPct >= 100 ? '#10B981' : availabilityPct > 0 ? '#F59E0B' : '#F43F5E';
  const networkLabel = availabilityPct >= 100
    ? 'All Feeds Online'
    : availabilityPct > 0
      ? `Network Degraded · ${offlineCount} offline`
      : 'Feeds Offline';
  const incidents = filteredViolations.slice(0, 6);
  const totalFiltered = filteredViolations.length;

  return (
    <div className="p-5 sm:p-6 lg:px-9 lg:py-6 space-y-4 max-w-7xl mx-auto font-sans text-[#F8FAFC]">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#253652]/80">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[#06D6E8] animate-pulse" />
            <span className="text-[11px] font-mono font-bold uppercase tracking-[0.14em] text-[#06D6E8]">
              Operations Center
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#F8FAFC] mt-1">
            Command Dashboard
          </h1>
          <p className="text-xs sm:text-sm text-[#94A3B8] mt-1">
            Connected camera health, real enforcement metrics, and instant workspace launch.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-xl text-xs font-semibold text-[#F8FAFC] bg-[#111C30] hover:bg-[#16243a] border border-[#253652] hover:border-[#06D6E8]/50 transition-all cursor-pointer"
          >
            <span className={loading ? 'animate-spin inline-block' : ''}>↻</span>
            <span>{loading ? 'Refreshing…' : 'Refresh'}</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/upload')}
            className="inline-flex items-center gap-2 h-10 px-5 rounded-xl text-xs font-extrabold text-[#070B16] bg-gradient-to-r from-[#06D6E8] to-[#398BFF] hover:brightness-110 shadow-lg shadow-cyan-500/20 transition-all active:scale-[0.98] cursor-pointer"
          >
            <span>Analyse Video Feed</span>
            <span>→</span>
          </button>
        </div>
      </header>

      {loadError && (
        <div role="alert" className="p-4 rounded-xl border border-[#F43F5E]/40 bg-[#F43F5E]/10 text-rose-200 text-xs flex items-center justify-between">
          <span>{loadError}</span>
          <button type="button" onClick={load} className="font-bold underline hover:text-white cursor-pointer">
            Retry
          </button>
        </div>
      )}

      {/* Network Health Strip (real Today vs Total split + availability bar) */}
      <section className="p-3.5 sm:px-5 sm:py-4 rounded-2xl border border-[#253652] bg-[#111C30]/85 backdrop-blur-xl flex flex-wrap items-center justify-between gap-5">
        <div className="flex items-center gap-3 min-w-[220px]">
          <div className="relative flex h-3 w-3 shrink-0">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full opacity-75" style={{ backgroundColor: networkColor }} />
            <span className="relative inline-flex rounded-full h-3 w-3" style={{ backgroundColor: networkColor }} />
          </div>
          <div className="flex-1">
            <div className="text-xs sm:text-sm font-bold text-[#F8FAFC] leading-tight">
              {networkLabel}
            </div>
            <div className="text-[11px] text-[#94A3B8] font-mono mt-0.5">
              {online}/{cameras.length} cameras · {availabilityPct}% availability
            </div>
            <div className="mt-1.5 h-1.5 w-36 rounded-full bg-[#070B16] overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{ width: `${availabilityPct}%`, backgroundColor: networkColor }}
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-6 sm:gap-8 font-mono">
          <div>
            <div className="text-[9.5px] text-[#94A3B8] uppercase tracking-wider">Active Feeds</div>
            <div className="text-base font-extrabold text-[#10B981]">{online}</div>
          </div>
          <div>
            <div className="text-[9.5px] text-[#94A3B8] uppercase tracking-wider">Events Today</div>
            <div className="text-base font-extrabold text-[#06D6E8]">{todayCount}</div>
          </div>
          <div>
            <div className="text-[9.5px] text-[#94A3B8] uppercase tracking-wider">Total Logged</div>
            <div className="text-base font-extrabold text-[#F8FAFC]">{violations.length}</div>
          </div>
          <div>
            <div className="text-[9.5px] text-[#94A3B8] uppercase tracking-wider">Unread Alerts</div>
            <div className="text-base font-extrabold text-[#F59E0B]">{notifications.length}</div>
          </div>
        </div>

        <div className="flex flex-col items-end gap-1">
          <Link to="/cameras" className="text-xs font-semibold text-[#06D6E8] hover:text-cyan-300 font-mono transition-colors">
            Camera Network →
          </Link>
          <span className="text-[10px] text-[#64748B] font-mono">
            {lastSynced ? `Synced ${lastSynced.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Syncing…'}
          </span>
        </div>
      </section>

      {/* 1-Click Quick-Action Launch Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3" aria-label="Quick module shortcuts">
        {QUICK_ACTIONS.map((item) => (
          <Link
            key={item.to}
            to={item.to}
            className="group flex items-center justify-between gap-2 px-4 py-2.5 rounded-xl border border-[#253652] bg-[#0B1528]/85 hover:bg-[#111C30] hover:border-[#06D6E8]/55 transition-all"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: item.accent, boxShadow: `0 0 8px ${item.accent}` }} />
                <span className="text-xs font-bold text-[#F8FAFC] truncate">{item.title}</span>
              </div>
              <div className="text-[10px] font-mono text-[#94A3B8] mt-0.5 pl-4 truncate">{item.sub}</div>
            </div>
            <span className="text-[#94A3B8] group-hover:text-[#06D6E8] group-hover:translate-x-1 transition-all text-sm font-bold shrink-0">→</span>
          </Link>
        ))}
      </section>

      {/* Clean Unified #111C30 KPI Cards with 2px Colored Top Accent Bars */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {kpiCards.map((item) => {
          const share = item.icon !== 'vehicle' && totalFiltered > 0
            ? Math.round((item.value / totalFiltered) * 100)
            : null;
          return (
            <Link
              key={item.label}
              to={item.to}
              className="group relative overflow-hidden p-4 rounded-2xl border border-[#253652] bg-[#111C30] hover:border-[#06D6E8]/50 transition-all hover:-translate-y-0.5 shadow-lg shadow-black/25"
            >
              <span
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-[2px]"
                style={{ background: item.accent }}
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#94A3B8] font-mono">{item.label}</span>
                <span
                  className="w-8 h-8 rounded-xl flex items-center justify-center border border-[#253652] bg-[#0B1528]"
                  style={{ color: item.accent }}
                >
                  <KpiIcon name={item.icon} />
                </span>
              </div>
              <div className="mt-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-3xl font-extrabold text-[#F8FAFC] font-mono tracking-tight leading-none">
                    {item.value}
                  </span>
                  {share != null && (
                    <span className="text-[11px] font-mono font-bold" style={{ color: item.accent }}>
                      {share}%
                    </span>
                  )}
                </div>
                {share != null && (
                  <div className="h-1 mt-2 rounded-full bg-[#070B16] overflow-hidden">
                    <div className="h-full rounded-full transition-all duration-500" style={{ width: `${share}%`, backgroundColor: item.accent }} />
                  </div>
                )}
                <div className="text-[11px] text-[#94A3B8] mt-1.5 group-hover:text-[#F8FAFC] transition-colors">
                  {item.sub} →
                </div>
              </div>
            </Link>
          );
        })}
      </section>

      {/* Date-Filtered Semantic Incident Distribution Chart */}
      <section className="p-4 sm:px-6 sm:py-4 rounded-2xl border border-[#253652] bg-[#111C30]/90 backdrop-blur-xl space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="text-[10.5px] font-mono font-bold uppercase tracking-[0.14em] text-[#06D6E8]">
              Incident Distribution
            </span>
            <div className="flex flex-wrap items-baseline gap-2.5">
              <h2 className="text-base font-bold text-[#F8FAFC]">
                Violations by Category ({filteredViolations.length} record{filteredViolations.length === 1 ? '' : 's'})
              </h2>
              <span className="text-[10.5px] font-mono text-[#64748B]">Click any bar to inspect →</span>
            </div>
          </div>
          <div className="inline-flex flex-wrap gap-1 p-1 rounded-xl bg-[#0B1528] border border-[#253652]" role="group" aria-label="Filter dashboard charts by date">
            {[
              { id: 'all', label: 'All Time' },
              { id: 'today', label: 'Today' },
              { id: '7d', label: 'Last 7 Days' },
              { id: '30d', label: 'Last 30 Days' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDateRange(opt.id)}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  dateRange === opt.id
                    ? 'bg-gradient-to-r from-[#06D6E8] to-[#398BFF] text-[#070B16] shadow-md'
                    : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {chartBreakdown.length === 0 ? (
          <p className="text-xs text-[#94A3B8] py-4">No violation records match the selected date window.</p>
        ) : (
          <div className="space-y-1.5">
            {chartBreakdown.map((bar) => (
              <Link
                key={bar.label}
                to={`/violations?search=${encodeURIComponent(bar.label)}`}
                className="group grid grid-cols-[155px_1fr_76px] sm:grid-cols-[195px_1fr_88px] gap-3 items-center text-xs py-1 px-2 -mx-2 rounded-lg hover:bg-[#0B1528]/85 transition-colors"
              >
                <span className="inline-flex items-center gap-2 font-semibold text-[#F8FAFC] group-hover:text-[#06D6E8] truncate transition-colors">
                  <i className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: bar.color }} />
                  <span className="truncate">{bar.label}</span>
                </span>
                <div className="h-2.5 rounded-full bg-[#070B16] border border-[#253652]/70 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{ width: `${Math.max(4, bar.barPct)}%`, backgroundColor: bar.color }}
                  />
                </div>
                <span className="text-right font-mono font-bold text-[#F8FAFC] whitespace-nowrap">
                  {bar.count} <span className="text-[#94A3B8] font-normal">({bar.sharePct}%)</span>
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Main 2-Column Layout */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 space-y-6">
          {/* Camera Health */}
          <div className="p-5 sm:p-6 rounded-2xl border border-[#253652] bg-[#111C30]/90">
            <div className="flex items-center justify-between mb-4">
              <div>
                <span className="text-[10.5px] font-mono font-bold uppercase tracking-[0.14em] text-[#06D6E8]">
                  Visual Feeds
                </span>
                <h2 className="text-base font-bold text-[#F8FAFC]">Live Camera Health</h2>
              </div>
              <Link to="/cameras" className="text-xs font-semibold text-[#06D6E8] hover:text-cyan-300 font-mono">
                View all →
              </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {cameras.slice(0, 4).map((cam, idx) => {
                const isOnline = String(cam.status).toLowerCase() === 'online';
                return (
                  <button
                    type="button"
                    key={cam.id || cam.name}
                    onClick={() => navigate('/camera')}
                    className="p-3.5 rounded-xl border border-[#253652] bg-[#0B1528] hover:border-[#06D6E8]/45 transition-all flex items-center justify-between text-left group cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-lg bg-[#111C30] border border-[#253652] flex items-center justify-center font-mono font-bold text-xs text-[#06D6E8] shrink-0">
                        C{idx + 1}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#F8FAFC] group-hover:text-[#06D6E8] truncate transition-colors">
                          {cam.name}
                        </div>
                        <div className="text-[10px] text-[#94A3B8] truncate">{cam.location}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold shrink-0">
                      <span className={`w-2 h-2 rounded-full ${isOnline ? 'bg-[#10B981] animate-pulse' : 'bg-[#F43F5E]'}`} />
                      <span className={isOnline ? 'text-[#10B981]' : 'text-[#F43F5E]'}>
                        {isOnline ? 'LIVE' : 'OFFLINE'}
                      </span>
                    </div>
                  </button>
                );
              })}
              {!cameras.length && (
                <p className="col-span-full rounded-xl border border-dashed border-[#253652] p-5 text-center text-xs text-[#94A3B8]">
                  No camera feeds are registered yet.
                </p>
              )}
            </div>
          </div>

          {/* Recent Violations (links directly to /violations/:id) */}
          <div className="p-5 sm:p-6 rounded-2xl border border-[#253652] bg-[#111C30]/90">
            <div className="flex items-center justify-between mb-4">
              <div>
                <span className="text-[10.5px] font-mono font-bold uppercase tracking-[0.14em] text-[#06D6E8]">
                  Audit Feed
                </span>
                <h2 className="text-base font-bold text-[#F8FAFC]">Recent Violations &amp; Evidence</h2>
              </div>
              <Link to="/violations" className="text-xs font-semibold text-[#06D6E8] hover:text-cyan-300 font-mono">
                Open ledger →
              </Link>
            </div>

            <div className="space-y-2">
              {incidents.map((item) => {
                const color = SEMANTIC_COLORS[item.type] || '#06D6E8';
                return (
                  <Link
                    key={item.id}
                    to={`/violations/${item.id}`}
                    className="w-full p-3 rounded-xl border border-[#253652] bg-[#0B1528] hover:border-[#06D6E8]/45 transition-all flex items-center justify-between gap-3 group"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="w-2 h-8 rounded-full shrink-0"
                        style={{ backgroundColor: color }}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#F8FAFC] group-hover:text-[#06D6E8] truncate transition-colors">
                          {item.type}
                        </div>
                        <div className="text-[11px] text-[#94A3B8] font-mono truncate">
                          {item.licensePlate || item.vehicle} · {item.location}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5 text-xs font-mono shrink-0">
                      <span className="hidden sm:inline text-[10px] text-[#94A3B8]">{item.date}</span>
                      <span className="px-2 py-0.5 rounded bg-[#F43F5E]/10 text-[#FDA4AF] border border-[#F43F5E]/30 text-[10px] font-bold">
                        {item.severity}
                      </span>
                    </div>
                  </Link>
                );
              })}
              {!incidents.length && (
                <p className="rounded-xl border border-dashed border-[#253652] p-5 text-center text-xs text-[#94A3B8]">
                  No violation records match this timeframe.
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Right Column */}
        <div className="lg:col-span-4 space-y-6">
          <div className="p-5 sm:p-6 rounded-2xl border border-[#06D6E8]/30 bg-[#111C30]">
            <span className="text-[10.5px] font-mono font-bold uppercase tracking-[0.14em] text-[#06D6E8]">
              Vision Core
            </span>
            <h2 className="text-base font-bold text-[#F8FAFC] mt-1">YOLOv8n + unified_traffic.pt</h2>
            <p className="text-xs text-[#94A3B8] mt-1 leading-relaxed">
              Local inference stack powering detection, ByteTrack, helmet compliance, ANPR, and benchmarks.
            </p>

            <div className="mt-4 space-y-2 font-mono text-xs">
              <div className="flex items-center justify-between p-2.5 rounded-lg bg-[#0B1528] border border-[#253652]">
                <span className="text-[#F8FAFC]">Vehicle &amp; ByteTrack</span>
                <span className="text-[#10B981] font-bold">● Ready</span>
              </div>
              <div className="flex items-center justify-between p-2.5 rounded-lg bg-[#0B1528] border border-[#253652]">
                <span className="text-[#F8FAFC]">Helmet &amp; Triple Riding</span>
                <span className="text-[#10B981] font-bold">● Ready</span>
              </div>
              <div className="flex items-center justify-between p-2.5 rounded-lg bg-[#0B1528] border border-[#253652]">
                <span className="text-[#F8FAFC]">ANPR / EasyOCR</span>
                <span className="text-[#10B981] font-bold">● Ready</span>
              </div>
            </div>

            <Link
              to="/research"
              className="mt-4 inline-flex items-center justify-center w-full py-2.5 rounded-xl font-bold text-xs text-[#06D6E8] bg-[#06D6E8]/10 border border-[#06D6E8]/35 hover:bg-[#06D6E8]/20 transition-colors"
            >
              Open Research &amp; Benchmarks →
            </Link>
          </div>

          <div className="p-5 sm:p-6 rounded-2xl border border-[#253652] bg-[#111C30]/90">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-[#F8FAFC]">Live Alerts</h2>
              <Link to="/notifications" className="text-xs font-semibold text-[#06D6E8] font-mono">
                View all →
              </Link>
            </div>

            <div className="space-y-2.5 text-xs">
              {notifications.slice(0, 4).map((notif) => (
                <div key={notif.id} className="p-3 rounded-xl bg-[#0B1528] border border-[#253652]">
                  <div className="font-bold text-[#F8FAFC]">{notif.title}</div>
                  <div className="text-[11px] text-[#94A3B8] mt-0.5">{notif.message}</div>
                </div>
              ))}
              {!notifications.length && (
                <p className="rounded-xl border border-dashed border-[#253652] p-4 text-center text-[11px] text-[#94A3B8]">
                  No unread operational alerts.
                </p>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

export default Dashboard;
