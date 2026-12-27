import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { useAuthContext } from '../hooks/useAuthContext';
import useProcessingProgress from '../hooks/useProcessingProgress';

const SUPPORTED_VIDEO_EXTS = ['mp4', 'avi', 'mov', 'mkv', 'flv', 'wmv', 'webm'];

const LEVEL_STYLES = {
  CRITICAL: {
    badge: 'text-rose-300 bg-rose-500/15 border-rose-500/40',
    dot: '#fb7185',
    glow: 'rgba(244,63,94,0.52)',
  },
  HIGH: {
    badge: 'text-orange-300 bg-orange-500/15 border-orange-500/40',
    dot: '#fb923c',
    glow: 'rgba(249,115,22,0.46)',
  },
  MODERATE: {
    badge: 'text-amber-300 bg-amber-500/15 border-amber-500/40',
    dot: '#fbbf24',
    glow: 'rgba(251,191,36,0.38)',
  },
  LOW: {
    badge: 'text-emerald-300 bg-emerald-500/15 border-emerald-500/40',
    dot: '#34d399',
    glow: 'rgba(16,185,129,0.28)',
  },
};

const COLORMAPS = [
  { id: 'turbo', label: 'Turbo' },
  { id: 'inferno', label: 'Inferno' },
  { id: 'jet', label: 'Jet' },
  { id: 'hot', label: 'Hot' },
];

const CATEGORY_COLORS = {
  'Red Light Violation': '#F43F5E',
  'Helmet Violation': '#e879f9',
  'Speed Violation': '#F59E0B',
  'Wrong Way': '#fb923c',
  'Plate Detection': '#06D6E8',
  'Triple Riding': '#A78BFA',
};

const getCatColor = (type = '') => {
  const key = Object.keys(CATEGORY_COLORS).find((k) => type.includes(k.replace(' Violation', '')));
  return key ? CATEGORY_COLORS[key] : '#10B981';
};

const LEVEL_RANK = { LOW: 0, MODERATE: 1, HIGH: 2, CRITICAL: 3 };

const isScanZone = (zone) => /anpr\s*scan|\.mp4|\.mov|\.avi|\.mkv|\.webm/i.test(zone?.name || '');

const shortZoneLabel = (name = '') => {
  if (name.length <= 24) return name;
  if (/^ANPR\s*Scan\s*[·-]\s*/i.test(name)) {
    const rest = name.replace(/^ANPR\s*Scan\s*[·-]\s*/i, '');
    const extMatch = rest.match(/(\.[a-z0-9]{2,4})$/i);
    const ext = extMatch ? extMatch[1] : '';
    const stem = rest.slice(0, Math.max(6, 10)).replace(/[_-]+$/, '');
    return `ANPR · ${stem}…${ext}`;
  }
  return `${name.slice(0, 21)}…`;
};

const clamp = (val, min, max) => Math.max(min, Math.min(max, Number(val) || 50));

const heatColor = (score) => {
  if (score >= 75) return 'rgba(244, 63, 94, 0.78)';
  if (score >= 50) return 'rgba(249, 115, 22, 0.65)';
  if (score >= 25) return 'rgba(251, 191, 36, 0.50)';
  if (score > 0) return 'rgba(56, 189, 248, 0.35)';
  return 'rgba(30, 41, 59, 0.45)';
};

export default function TrafficHeatmap() {
  const { user } = useAuthContext();
  const canGenerateVideo = ['Admin', 'Operator'].includes(user?.role);

  const [tab, setTab] = useState('live'); // live | video
  const [zoneFilter, setZoneFilter] = useState('all'); // all | cameras | scans
  const [liveData, setLiveData] = useState(null);
  const [selectedZoneId, setSelectedZoneId] = useState('');
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [loadingLive, setLoadingLive] = useState(true);
  const [refreshingLive, setRefreshingLive] = useState(false);
  const [liveError, setLiveError] = useState('');
  const [lastSynced, setLastSynced] = useState(null);

  // Video heatmap state
  const inputRef = useRef(null);
  const [videoFile, setVideoFile] = useState(null);
  const [colormap, setColormap] = useState('turbo');
  const [videoStatus, setVideoStatus] = useState('idle'); // idle | ready | uploading | processing | done
  const [uploadProgress, setUploadProgress] = useState(0);
  const { progress: procProgress, elapsedSec } = useProcessingProgress(videoStatus === 'processing', videoStatus === 'done');
  const [videoResult, setVideoResult] = useState(null);
  const [videoError, setVideoError] = useState('');
  const [activePreview, setActivePreview] = useState('overlay'); // overlay | thermal | base

  const loadLiveZones = useCallback(async (showSpinner = false) => {
    if (showSpinner) setRefreshingLive(true);
    setLiveError('');
    try {
      const response = await api.get('/heatmap/zones');
      setLiveData(response.data);
      setLastSynced(new Date());
      setSelectedZoneId((current) => {
        const zones = response.data?.zones || [];
        if (current && zones.some((z) => z.id === current)) return current;
        return zones[0]?.id || '';
      });
    } catch (err) {
      setLiveError(err.response?.data?.error || 'Unable to load live traffic heatmap data.');
    } finally {
      setLoadingLive(false);
      if (showSpinner) setTimeout(() => setRefreshingLive(false), 260);
    }
  }, []);

  useEffect(() => {
    loadLiveZones(true);
  }, [loadLiveZones]);

  useEffect(() => {
    if (!autoRefresh || tab !== 'live') return undefined;
    const timer = setInterval(() => loadLiveZones(false), 10000);
    return () => clearInterval(timer);
  }, [autoRefresh, tab, loadLiveZones]);

  const chooseVideo = (selected) => {
    if (!selected) return;
    const ext = selected.name.split('.').pop()?.toLowerCase() || '';
    if (!SUPPORTED_VIDEO_EXTS.includes(ext)) {
      setVideoError('Unsupported video format. Choose MP4, AVI, MOV, MKV, FLV, WMV, or WebM.');
      return;
    }
    setVideoFile(selected);
    setVideoStatus('ready');
    setUploadProgress(0);
    setVideoResult(null);
    setVideoError('');
  };

  const resetVideo = () => {
    setVideoFile(null);
    setVideoStatus('idle');
    setUploadProgress(0);
    setVideoResult(null);
    setVideoError('');
    if (inputRef.current) inputRef.current.value = '';
  };

  const generateHeatmap = async () => {
    if (!videoFile || !canGenerateVideo) return;
    setVideoStatus('uploading');
    setUploadProgress(0);
    setVideoError('');
    setVideoResult(null);
    const form = new FormData();
    form.append('file', videoFile);
    try {
      const response = await api.post(`/heatmap/video?colormap=${colormap}`, form, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 0,
        onUploadProgress: (event) => {
          if (event.total) {
            const pct = Math.round((event.loaded / event.total) * 100);
            setUploadProgress(pct);
            if (pct >= 100) setVideoStatus('processing');
          }
        },
      });
      setVideoResult(response.data);
      setActivePreview('overlay');
      setVideoStatus('done');
    } catch (err) {
      const offline = !err.response;
      setVideoError(
        err.response?.data?.error
          || (offline
            ? 'Heatmap backend is unreachable on port 5001. Confirm the server is running and retry.'
            : 'Video heatmap generation failed. Please retry.')
      );
      setVideoStatus('ready');
    }
  };

  const downloadImage = (dataUrl, suffix) => {
    if (!dataUrl) return;
    const link = document.createElement('a');
    link.href = dataUrl;
    const baseName = videoFile ? videoFile.name.replace(/\.[^.]+$/, '') : 'traffic';
    link.download = `${baseName}_${suffix}_heatmap.jpg`;
    link.click();
  };

  const allZones = liveData?.zones || [];
  const camZonesCount = allZones.filter((z) => !isScanZone(z)).length;
  const scanZonesCount = allZones.filter((z) => isScanZone(z)).length;
  const zones = allZones
    .filter((z) => (zoneFilter === 'cameras' ? !isScanZone(z) : zoneFilter === 'scans' ? isScanZone(z) : true))
    .map((z) => ({
      ...z,
      isScan: isScanZone(z),
      sx: clamp(z.x, 15, 85),
      sy: clamp(z.y, 14, 78),
    }));

  const summary = liveData?.summary || {};
  const hourlyActivity = liveData?.hourlyActivity || [];
  const maxHourCount = Math.max(1, ...hourlyActivity.map((item) => item.count));
  const selectedZone = zones.find((z) => z.id === selectedZoneId) || zones[0] || null;

  // Honest network heat level reflecting peak hotspot severity (never masks CRITICAL behind averages)
  const peakZone = allZones.reduce((best, z) => {
    if (!best) return z;
    if ((z.violationCount || 0) !== (best.violationCount || 0)) {
      return (z.violationCount || 0) > (best.violationCount || 0) ? z : best;
    }
    return (z.intensity || 0) > (best.intensity || 0) ? z : best;
  }, null);
  const backendLevel = summary.overallLevel || 'LOW';
  const peakLevel = peakZone?.level || 'LOW';
  const overallLevel = (LEVEL_RANK[peakLevel] ?? 0) > (LEVEL_RANK[backendLevel] ?? 0) ? peakLevel : backendLevel;
  const overallAccent = overallLevel === 'CRITICAL' ? '#F43F5E' : overallLevel === 'HIGH' ? '#fb923c' : overallLevel === 'MODERATE' ? '#F59E0B' : '#10B981';
  const totalMapped = summary.totalViolations || 0;
  const hotspotSharePct = totalMapped > 0 && peakZone ? Math.round(((peakZone.violationCount || 0) / totalMapped) * 100) : 0;
  const sortedBreakdown = selectedZone
    ? Object.entries(selectedZone.typeCounts || {}).sort((a, b) => b[1] - a[1])
    : [];
  const maxBreakdown = sortedBreakdown.length ? Math.max(1, sortedBreakdown[0][1]) : 1;

  const activePreviewUrl = videoResult
    ? (activePreview === 'thermal'
        ? videoResult.thermalDataUrl
        : activePreview === 'base'
          ? videoResult.baseFrameDataUrl
          : videoResult.overlayDataUrl)
    : '';
  const peakTimeline = videoResult ? Math.max(1, ...videoResult.timeline.map((p) => p.count)) : 1;

  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-7 max-w-7xl mx-auto font-sans text-slate-100">
      {/* Page Header */}
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-800/80">
        <div>
          <div className="flex items-center gap-2">
            <span className={`w-2 h-2 rounded-full ${autoRefresh && tab === 'live' ? 'bg-emerald-400 animate-pulse' : 'bg-cyan-400'}`} />
            <span className="text-xs font-mono font-semibold uppercase tracking-wider text-cyan-400">
              Spatial Congestion Intelligence
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white mt-1">
            Live Traffic Heatmap
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Real-time camera zone incident density and YOLOv8n spatial congestion mapping for uploaded road videos.
          </p>
        </div>

        {/* Mode Switcher */}
        <div className="inline-flex p-1 rounded-xl border border-slate-800 bg-slate-900/80">
          <button
            type="button"
            onClick={() => setTab('live')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              tab === 'live'
                ? 'bg-gradient-to-r from-cyan-400 to-blue-500 text-slate-950 shadow-md'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Live Zone Heatmap
          </button>
          <button
            type="button"
            onClick={() => setTab('video')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              tab === 'video'
                ? 'bg-gradient-to-r from-cyan-400 to-blue-500 text-slate-950 shadow-md'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Video Density Heatmap
          </button>
        </div>
      </header>

      {/* ==================== TAB 1: LIVE ZONE HEATMAP ==================== */}
      {tab === 'live' && (
        <div className="space-y-6">
          {/* Controls & Live Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl border border-slate-800/80 bg-slate-900/50">
            <div className="flex flex-wrap items-center gap-4 text-xs font-mono">
              <span className="text-slate-300">
                <strong className="text-emerald-400">{summary.onlineCameras || 0}</strong>/{summary.totalCameras || 0} cameras online
              </span>
              <span className="text-slate-600">·</span>
              <span className="text-slate-300">
                <strong className="text-cyan-400">{summary.totalViolations || 0}</strong> incidents mapped
              </span>
              <span className="text-slate-600">·</span>
              <span className="text-slate-400">
                {lastSynced ? `Synced ${lastSynced.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}` : 'Syncing…'}
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setAutoRefresh((v) => !v)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-mono font-bold border transition-colors cursor-pointer ${
                  autoRefresh
                    ? 'text-emerald-300 bg-emerald-500/10 border-emerald-500/40'
                    : 'text-slate-400 bg-slate-950 border-slate-700'
                }`}
              >
                {autoRefresh ? '● Live 10s' : '○ Paused'}
              </button>
              <button
                type="button"
                onClick={() => loadLiveZones(true)}
                disabled={refreshingLive}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-mono font-bold text-slate-200 bg-slate-950 border border-slate-700 hover:border-cyan-500/40 disabled:opacity-60 cursor-pointer"
              >
                <span className={refreshingLive ? 'inline-block animate-spin' : 'inline-block'}>↻</span>
                {refreshingLive ? 'Syncing…' : 'Refresh'}
              </button>
            </div>
          </div>

          {liveError && (
            <div role="alert" className="p-4 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-200 text-xs">
              {liveError}
            </div>
          )}

          {/* KPI Strip */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <article className="relative overflow-hidden p-4 rounded-2xl border border-[#253652] bg-[#111C30]">
              <span className="absolute inset-x-0 top-0 h-[2px]" style={{ background: `linear-gradient(90deg, ${overallAccent}, transparent)` }} />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">Network Heat Level</span>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={overallAccent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 2c.5 4 4 6 4 10a4 4 0 1 1-8 0c0-2 1-3.5 2-5" />
                </svg>
              </div>
              <div className="mt-2.5 flex items-center gap-2">
                <span className={`px-2.5 py-1 rounded-full text-xs font-mono font-bold border ${(LEVEL_STYLES[overallLevel] || LEVEL_STYLES.LOW).badge}`}>
                  {overallLevel}
                </span>
              </div>
              <p className="mt-2 text-[11px] text-slate-400">
                {peakZone && totalMapped > 0 ? `Peak hotspot at ${hotspotSharePct}% share` : 'Monitoring all zones'}
              </p>
            </article>

            <article className="relative overflow-hidden p-4 rounded-2xl border border-[#253652] bg-[#111C30]">
              <span className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#06D6E8] to-transparent" />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">Primary Hotspot</span>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#06D6E8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="9" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              </div>
              <div className="mt-2 text-sm font-bold text-white truncate" title={summary.hotspotZone || ''}>
                {summary.hotspotZone || peakZone?.name || 'None'}
              </div>
              <p className="mt-1.5 text-[11px] font-mono text-slate-400">
                {peakZone ? `${peakZone.violationCount || 0} of ${totalMapped} incidents (${hotspotSharePct}%)` : 'No incidents yet'}
              </p>
            </article>

            <article className="relative overflow-hidden p-4 rounded-2xl border border-[#253652] bg-[#111C30]">
              <span className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#398BFF] to-transparent" />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">Active Zones</span>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#398BFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="3" y="3" width="7" height="7" rx="1" />
                  <rect x="14" y="3" width="7" height="7" rx="1" />
                  <rect x="3" y="14" width="7" height="7" rx="1" />
                  <rect x="14" y="14" width="7" height="7" rx="1" />
                </svg>
              </div>
              <div className="mt-1.5 text-2xl font-extrabold font-mono text-[#06D6E8] leading-none">{summary.totalZones || allZones.length}</div>
              <p className="mt-2 text-[11px] font-mono text-slate-400">
                {camZonesCount} camera{camZonesCount === 1 ? '' : 's'} · {scanZonesCount} scan{scanZonesCount === 1 ? '' : 's'}
              </p>
            </article>

            <article className="relative overflow-hidden p-4 rounded-2xl border border-[#253652] bg-[#111C30]">
              <span className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#F59E0B] to-transparent" />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">Peak Incident Hour</span>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#F59E0B" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 7v5l3 2" />
                </svg>
              </div>
              <div className="mt-1.5 text-2xl font-extrabold font-mono text-[#F59E0B] leading-none">{summary.peakHour || 'N/A'}</div>
              <p className="mt-2 text-[11px] text-slate-400">Highest logged traffic window</p>
            </article>
          </section>

          {/* Main Interactive Thermal Radar + Zone Inspector */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Tactical Heatmap Canvas */}
            <div className="lg:col-span-8 rounded-2xl border border-[#253652] bg-[#060b16] overflow-hidden flex flex-col">
              <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-800/80">
                <div>
                  <span className="text-[10px] font-mono uppercase tracking-wider text-cyan-400">Tactical Map</span>
                  <h2 className="text-sm font-bold text-white">Camera &amp; Zone Incident Density</h2>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="inline-flex p-0.5 rounded-lg bg-[#0B1528] border border-[#253652] text-[10px] font-mono">
                    {[
                      { id: 'all', label: `All ${allZones.length}` },
                      { id: 'cameras', label: `Cameras ${camZonesCount}` },
                      { id: 'scans', label: `Scans ${scanZonesCount}` },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setZoneFilter(opt.id)}
                        className={`px-2 py-1 rounded-md font-bold transition-colors cursor-pointer ${
                          zoneFilter === opt.id ? 'bg-[#06D6E8]/15 text-[#06D6E8]' : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <div className="hidden sm:flex items-center gap-2.5 text-[10px] font-mono text-slate-400">
                    <span className="flex items-center gap-1"><i className="w-2 h-2 rounded-full bg-emerald-400 inline-block" /> Low</span>
                    <span className="flex items-center gap-1"><i className="w-2 h-2 rounded-full bg-amber-400 inline-block" /> Mod</span>
                    <span className="flex items-center gap-1"><i className="w-2 h-2 rounded-full bg-orange-400 inline-block" /> High</span>
                    <span className="flex items-center gap-1"><i className="w-2 h-2 rounded-full bg-rose-500 inline-block" /> Critical</span>
                  </div>
                </div>
              </div>

              <div className="relative h-[420px] sm:h-[450px] w-full select-none overflow-hidden">
                {/* Road-grid background SVG */}
                <svg className="absolute inset-0 w-full h-full opacity-45" viewBox="0 0 100 100" preserveAspectRatio="none">
                  <defs>
                    <pattern id="grid" width="10" height="10" patternUnits="userSpaceOnUse">
                      <path d="M 10 0 L 0 0 0 10" fill="none" stroke="#1e293b" strokeWidth="0.35" />
                    </pattern>
                    <filter id="heatBlur">
                      <feGaussianBlur stdDeviation="5.5" />
                    </filter>
                  </defs>
                  <rect width="100" height="100" fill="url(#grid)" />
                  {zones.map((zone, idx) => {
                    const next = zones[(idx + 1) % zones.length];
                    if (!next || zones.length < 2) return null;
                    return (
                      <line
                        key={`edge-${zone.id}`}
                        x1={zone.sx}
                        y1={zone.sy}
                        x2={next.sx}
                        y2={next.sy}
                        stroke="#334155"
                        strokeWidth="0.6"
                        strokeDasharray="1.8 1.4"
                      />
                    );
                  })}
                  <g filter="url(#heatBlur)">
                    {zones.map((zone) => {
                      const style = LEVEL_STYLES[zone.level] || LEVEL_STYLES.LOW;
                      const radius = 9 + (zone.intensity / 100) * 14;
                      return (
                        <circle
                          key={`glow-${zone.id}`}
                          cx={zone.sx}
                          cy={zone.sy}
                          r={radius}
                          fill={style.glow}
                        />
                      );
                    })}
                  </g>
                </svg>

                {/* Interactive Zone Pins */}
                {loadingLive && !zones.length ? (
                  <div className="absolute inset-0 flex items-center justify-center text-xs text-slate-400 font-mono">
                    Loading live heatmap zones…
                  </div>
                ) : zones.length === 0 ? (
                  <div className="absolute inset-0 flex items-center justify-center text-xs text-slate-400">
                    No matching zones in this filter.
                  </div>
                ) : (
                  zones.map((zone) => {
                    const style = LEVEL_STYLES[zone.level] || LEVEL_STYLES.LOW;
                    const isSelected = selectedZone?.id === zone.id;
                    return (
                      <button
                        key={zone.id}
                        type="button"
                        onClick={() => setSelectedZoneId(zone.id)}
                        title={`${zone.name} (${zone.violationCount} incidents, ${zone.intensity}% heat)`}
                        style={{ left: `${zone.sx}%`, top: `${zone.sy}%` }}
                        className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center group cursor-pointer focus:outline-none ${isSelected ? 'z-20' : 'z-10'}`}
                      >
                        <span className="relative flex h-7 w-7 items-center justify-center">
                          {isSelected && (
                            <span
                              className="absolute inline-flex h-8 w-8 rounded-full border-2"
                              style={{ borderColor: style.dot, opacity: 0.75 }}
                            />
                          )}
                          <span
                            className="absolute inline-flex h-full w-full rounded-full opacity-55 animate-ping"
                            style={{ backgroundColor: style.dot, animationDuration: zone.level === 'CRITICAL' ? '1.3s' : '2.4s' }}
                          />
                          <span
                            className={`relative inline-flex h-4 w-4 rounded-full border-2 transition-transform ${
                              isSelected ? 'scale-125 border-white shadow-lg' : 'border-slate-950 group-hover:scale-110'
                            }`}
                            style={{ backgroundColor: style.dot }}
                          />
                        </span>
                        <div className={`mt-1.5 px-2.5 py-1 rounded-lg border text-left backdrop-blur-md transition-all max-w-[195px] ${
                          isSelected
                            ? 'bg-slate-900/95 border-[#06D6E8]/80 shadow-lg shadow-cyan-950/50'
                            : 'bg-slate-950/85 border-slate-700/80 group-hover:border-slate-500'
                        }`}>
                          <div className="flex items-center gap-1.5">
                            <span className={`px-1 py-[1px] rounded text-[8px] font-mono font-bold uppercase ${
                              zone.isScan ? 'bg-violet-500/20 text-violet-300' : 'bg-cyan-500/20 text-cyan-300'
                            }`}>
                              {zone.isScan ? 'SCAN' : 'CAM'}
                            </span>
                            <span className="text-[11px] font-bold text-white whitespace-nowrap truncate leading-tight">
                              {shortZoneLabel(zone.name)}
                            </span>
                          </div>
                          <div className="text-[10px] font-mono text-slate-300 whitespace-nowrap mt-0.5">
                            {zone.violationCount} inc · {zone.intensity}% heat
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Selected Zone Inspector */}
            <aside className="lg:col-span-4 p-5 rounded-2xl border border-[#253652] bg-[#111C30] flex flex-col justify-between gap-5">
              {selectedZone ? (
                <>
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[10px] font-mono uppercase tracking-wider text-cyan-400">Zone Inspector</span>
                        <h3 className="text-base font-bold text-white mt-0.5">{selectedZone.name}</h3>
                        <p className="text-xs text-slate-400">{selectedZone.location}</p>
                      </div>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border ${(LEVEL_STYLES[selectedZone.level] || LEVEL_STYLES.LOW).badge}`}>
                        {selectedZone.level}
                      </span>
                    </div>

                    {/* Heat Intensity Bar */}
                    <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2">
                      <div className="flex items-center justify-between text-xs font-mono">
                        <span className="text-slate-400">Heat Intensity</span>
                        <span className="font-bold text-white">{selectedZone.intensity}%</span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{
                            width: `${selectedZone.intensity}%`,
                            backgroundColor: (LEVEL_STYLES[selectedZone.level] || LEVEL_STYLES.LOW).dot,
                          }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 pt-1">
                        <span>Status: <strong className={selectedZone.status === 'online' ? 'text-emerald-400' : 'text-slate-300'}>{selectedZone.status}</strong></span>
                        <span>{selectedZone.violationCount} violations</span>
                      </div>
                    </div>

                    {/* Violation Type Breakdown — sorted highest-first with semantic bars */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">Violation Breakdown</span>
                        <span className="text-[10px] font-mono text-slate-500">Highest first</span>
                      </div>
                      {sortedBreakdown.length > 0 ? (
                        <div className="space-y-1.5">
                          {sortedBreakdown.map(([type, count]) => {
                            const barColor = getCatColor(type);
                            const barPct = Math.round((count / maxBreakdown) * 100);
                            return (
                              <Link
                                key={type}
                                to={`/violations?search=${encodeURIComponent(type)}`}
                                className="block px-3 py-2 rounded-lg bg-[#0B1528] border border-[#253652] hover:border-[#06D6E8]/50 transition-colors"
                              >
                                <div className="flex items-center justify-between text-xs gap-2">
                                  <span className="inline-flex items-center gap-2 text-slate-200 min-w-0 truncate">
                                    <i className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: barColor }} />
                                    <span className="truncate">{type}</span>
                                  </span>
                                  <span className="font-mono font-bold tabular-nums shrink-0" style={{ color: barColor }}>{count}</span>
                                </div>
                                <div className="mt-1.5 h-1 rounded-full bg-slate-800/90 overflow-hidden">
                                  <div className="h-full rounded-full" style={{ width: `${barPct}%`, backgroundColor: barColor }} />
                                </div>
                              </Link>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="text-xs text-slate-500 px-3 py-2 rounded-lg border border-dashed border-slate-800">
                          No violations recorded in this zone.
                        </p>
                      )}
                    </div>

                    {/* Recent Incidents */}
                    {selectedZone.recentViolations?.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">Recent Events</div>
                        <div className="space-y-1.5">
                          {selectedZone.recentViolations.slice(0, 3).map((ev) => (
                            <Link
                              key={ev.id}
                              to={`/violations/${ev.id}`}
                              className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#0B1528] border border-[#253652] hover:border-cyan-500/40 text-xs transition-colors"
                            >
                              <div className="min-w-0">
                                <div className="font-semibold text-slate-200 truncate">{ev.type}</div>
                                <div className="text-[10px] font-mono text-slate-400">{ev.vehicle}</div>
                              </div>
                              <span className="text-[10px] font-mono text-[#06D6E8] shrink-0">View →</span>
                            </Link>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 pt-3 border-t border-[#253652]">
                    <Link
                      to={`/violations?search=${encodeURIComponent(selectedZone.name)}`}
                      className="text-center py-2.5 rounded-xl text-xs font-bold text-[#070B16] bg-gradient-to-r from-[#06D6E8] to-[#398BFF] hover:brightness-110 transition-all"
                    >
                      Inspect Zone →
                    </Link>
                    <Link
                      to="/camera"
                      className="text-center py-2.5 rounded-xl text-xs font-semibold text-slate-200 bg-[#0B1528] border border-[#253652] hover:border-[#06D6E8]/50 transition-colors"
                    >
                      Live Feed
                    </Link>
                  </div>
                </>
              ) : (
                <p className="text-xs text-slate-400">Select a zone pin to inspect live telemetry.</p>
              )}
            </aside>
          </section>

          {/* 24-Hour Incident Intensity Matrix */}
          <section className="p-5 rounded-2xl border border-slate-800 bg-slate-900/50 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-wider text-cyan-400">Temporal Heatmap</span>
                <h2 className="text-sm font-bold text-white">24-Hour Incident Activity</h2>
              </div>
              <span className="text-[11px] font-mono text-slate-400">Based on logged violation timestamps</span>
            </div>
            <div className="grid grid-cols-6 sm:grid-cols-12 lg:grid-cols-24 gap-1.5">
              {hourlyActivity.map((bucket) => {
                const intensity = Math.round((bucket.count / maxHourCount) * 100);
                return (
                  <div
                    key={bucket.hour}
                    title={`${String(bucket.hour).padStart(2, '0')}:00 — ${bucket.count} incident(s)`}
                    className="flex flex-col items-center gap-1"
                  >
                    <div
                      className="w-full h-10 rounded-md border border-slate-800/80 flex items-center justify-center text-[10px] font-mono font-bold text-white transition-transform hover:scale-105"
                      style={{ backgroundColor: bucket.count > 0 ? heatColor(intensity) : 'rgba(15,23,42,0.75)' }}
                    >
                      {bucket.count > 0 ? bucket.count : ''}
                    </div>
                    <span className="text-[9px] font-mono text-slate-500">
                      {String(bucket.hour).padStart(2, '0')}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* ==================== TAB 2: VIDEO DENSITY HEATMAP ==================== */}
      {tab === 'video' && (
        <div className="space-y-6">
          {videoError && (
            <div role="alert" className="p-4 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-200 text-xs flex items-center justify-between">
              <span>{videoError}</span>
              <button type="button" onClick={() => setVideoError('')} className="font-bold text-base cursor-pointer">×</button>
            </div>
          )}

          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Upload Drop Zone (matching clean dark circular design) */}
            <div className="lg:col-span-8">
              <div
                role="button"
                tabIndex={0}
                onClick={() => inputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click();
                }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  chooseVideo(e.dataTransfer.files?.[0]);
                }}
                className={`min-h-[300px] rounded-2xl border border-dashed p-8 flex flex-col items-center justify-center text-center transition-all cursor-pointer ${
                  videoFile
                    ? 'border-blue-500/70 bg-[#0b1326]'
                    : 'border-slate-600/50 bg-[radial-gradient(circle_at_50%_35%,#0e172a_0%,#080d18_75%)] hover:border-blue-500/60'
                }`}
              >
                <input
                  ref={inputRef}
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={(e) => chooseVideo(e.target.files?.[0])}
                />
                {videoFile ? (
                  <div className="w-full max-w-lg space-y-4" onClick={(e) => e.stopPropagation()}>
                    <div className="flex items-center justify-between gap-3 p-4 rounded-xl bg-slate-950/90 border border-slate-700">
                      <div className="text-left min-w-0">
                        <div className="text-sm font-bold text-white truncate">{videoFile.name}</div>
                        <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                          {(videoFile.size / (1024 * 1024)).toFixed(2)} MB · Ready for spatial heatmap
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={resetVideo}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-300 border border-rose-500/30 hover:bg-rose-500/10 cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="w-20 h-20 rounded-full bg-[#1c2536] text-[#4a86f7] flex items-center justify-center mb-5">
                      <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                        <polyline points="17 8 12 3 7 8" />
                        <line x1="12" y1="3" x2="12" y2="15" />
                      </svg>
                    </div>
                    <h2 className="text-xl font-bold text-white">Upload Video File</h2>
                    <p className="text-sm text-slate-400 mt-2 max-w-md leading-relaxed">
                      Drag and drop or click to upload a traffic video to generate a real YOLOv8n vehicle-density heatmap.
                    </p>
                    <div className="flex flex-wrap justify-center gap-3 mt-5">
                      <span className="px-3.5 py-1.5 rounded-full text-xs text-slate-400 bg-[#121b2c] border border-slate-700/50">
                        MP4 · AVI · MOV · MKV · WEBM
                      </span>
                      <span className="px-3.5 py-1.5 rounded-full text-xs text-slate-400 bg-[#121b2c] border border-slate-700/50">
                        YOLOv8n Density Map
                      </span>
                    </div>
                  </>
                )}
              </div>

              {(videoStatus === 'uploading' || videoStatus === 'processing') && (
                <div className="mt-4 p-4 rounded-xl border border-cyan-500/30 bg-cyan-950/20 space-y-2" role="status" aria-live="polite">
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className="font-bold text-cyan-200">
                      {videoStatus === 'uploading'
                        ? 'Uploading video…'
                        : procProgress < 30
                          ? 'Sampling video frames…'
                          : procProgress < 70
                            ? 'Detecting vehicles with YOLOv8n…'
                            : 'Building Gaussian density heatmap…'}
                    </span>
                    <span className="text-cyan-400 font-bold">
                      {videoStatus === 'uploading'
                        ? `${uploadProgress}%`
                        : `${Math.round(procProgress)}% · ${elapsedSec}s`}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r from-[#06D6E8] via-[#398BFF] to-[#F43F5E] ${
                        videoStatus === 'processing' ? 'progress-shimmer' : 'transition-all duration-300'
                      }`}
                      style={{ width: `${videoStatus === 'uploading' ? uploadProgress : procProgress}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Heatmap Generator Controls */}
            <aside className="lg:col-span-4 p-6 rounded-2xl border border-slate-800 bg-slate-900/50 flex flex-col justify-between gap-5">
              <div className="space-y-4">
                <span className="text-[10px] font-mono uppercase tracking-wider text-cyan-400">Thermal Settings</span>
                <h2 className="text-base font-bold text-white">Generate congestion map</h2>
                <div className="space-y-2">
                  <label className="block text-xs text-slate-400 font-mono">Color palette</label>
                  <div className="grid grid-cols-2 gap-2">
                    {COLORMAPS.map((cm) => (
                      <button
                        key={cm.id}
                        type="button"
                        onClick={() => setColormap(cm.id)}
                        className={`py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                          colormap === cm.id
                            ? 'text-cyan-300 bg-cyan-500/15 border-cyan-400/60'
                            : 'text-slate-400 bg-slate-950/60 border-slate-800 hover:text-white'
                        }`}
                      >
                        {cm.label}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Samples frames across the video using YOLOv8n (`car`, `motorcycle`, `bus`, `truck`, `bicycle`), accumulates vehicle positions, and outputs a smooth Gaussian congestion heatmap.
                </p>
              </div>

              <div className="space-y-2.5">
                {!canGenerateVideo && (
                  <p className="text-[11px] text-amber-300 font-mono">Viewer access: Operator/Admin role required to upload videos.</p>
                )}
                <button
                  type="button"
                  onClick={generateHeatmap}
                  disabled={!videoFile || !canGenerateVideo || videoStatus === 'uploading' || videoStatus === 'processing'}
                  className="w-full py-3 rounded-xl text-xs font-bold text-slate-950 bg-gradient-to-r from-cyan-400 to-blue-400 hover:from-cyan-300 hover:to-blue-300 disabled:opacity-40 disabled:cursor-not-allowed shadow-md shadow-cyan-500/20 cursor-pointer"
                >
                  {videoStatus === 'uploading'
                    ? `Uploading (${uploadProgress}%)…`
                    : videoStatus === 'processing'
                      ? 'Building Heatmap…'
                      : 'Generate Traffic Heatmap →'}
                </button>
              </div>
            </aside>
          </section>

          {/* Video Heatmap Results */}
          {videoResult && (
            <section className="space-y-6">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <article className="p-4 rounded-2xl border border-slate-800 bg-slate-900/60">
                  <div className="text-[10px] font-mono uppercase text-slate-400">Congestion Level</div>
                  <span className={`inline-block mt-2 px-2.5 py-1 rounded-full text-xs font-mono font-bold border ${(LEVEL_STYLES[videoResult.summary.congestionLevel] || LEVEL_STYLES.LOW).badge}`}>
                    {videoResult.summary.congestionLevel}
                  </span>
                </article>
                <article className="p-4 rounded-2xl border border-slate-800 bg-slate-900/60">
                  <div className="text-[10px] font-mono uppercase text-slate-400">Avg Vehicles / Frame</div>
                  <div className="text-2xl font-extrabold font-mono text-cyan-400 mt-1">{videoResult.summary.avgVehiclesPerFrame}</div>
                </article>
                <article className="p-4 rounded-2xl border border-slate-800 bg-slate-900/60">
                  <div className="text-[10px] font-mono uppercase text-slate-400">Peak Frame Count</div>
                  <div className="text-2xl font-extrabold font-mono text-rose-400 mt-1">{videoResult.summary.peakVehiclesPerFrame}</div>
                </article>
                <article className="p-4 rounded-2xl border border-slate-800 bg-slate-900/60">
                  <div className="text-[10px] font-mono uppercase text-slate-400">Total Detections</div>
                  <div className="text-2xl font-extrabold font-mono text-white mt-1">{videoResult.summary.totalVehicleDetections}</div>
                </article>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Heatmap Viewer */}
                <div className="lg:col-span-8 rounded-2xl border border-slate-800 bg-slate-900/60 overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-800">
                    <div className="inline-flex p-1 rounded-lg bg-slate-950 border border-slate-800 text-[11px] font-mono">
                      {[
                        { id: 'overlay', label: 'Road Overlay' },
                        { id: 'thermal', label: 'Thermal Only' },
                        { id: 'base', label: 'Peak Frame' },
                      ].map((mode) => (
                        <button
                          key={mode.id}
                          type="button"
                          onClick={() => setActivePreview(mode.id)}
                          className={`px-3 py-1 rounded-md font-bold cursor-pointer ${
                            activePreview === mode.id ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {mode.label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => downloadImage(activePreviewUrl, activePreview)}
                      className="px-3 py-1.5 rounded-lg text-[11px] font-bold text-slate-950 bg-cyan-400 hover:bg-cyan-300 cursor-pointer"
                    >
                      Download Image ↓
                    </button>
                  </div>
                  <div className="bg-black flex items-center justify-center p-2">
                    <img
                      src={activePreviewUrl}
                      alt={`Traffic heatmap ${activePreview} view`}
                      className="w-full max-h-[520px] object-contain rounded-lg"
                    />
                  </div>
                </div>

                {/* 3x3 Road Grid + Vehicle Class Mix */}
                <div className="lg:col-span-4 space-y-5">
                  <article className="p-5 rounded-2xl border border-slate-800 bg-slate-900/60 space-y-3">
                    <div>
                      <span className="text-[10px] font-mono uppercase text-cyan-400">Spatial Zones</span>
                      <h3 className="text-sm font-bold text-white">3×3 Lane Density Grid</h3>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {videoResult.gridZones.map((cell) => (
                        <div
                          key={cell.label}
                          className="p-2.5 rounded-xl border border-slate-800 text-center"
                          style={{ backgroundColor: heatColor(cell.peakScore * 0.65 + cell.densityScore * 0.35) }}
                        >
                          <div className="text-[9px] font-mono text-white/90 truncate">{cell.label}</div>
                          <div className="text-sm font-black font-mono text-white mt-0.5">{Math.round(cell.peakScore)}%</div>
                        </div>
                      ))}
                    </div>
                  </article>

                  <article className="p-5 rounded-2xl border border-slate-800 bg-slate-900/60 space-y-3">
                    <div>
                      <span className="text-[10px] font-mono uppercase text-cyan-400">Vehicle Mix</span>
                      <h3 className="text-sm font-bold text-white">Detected Classes</h3>
                    </div>
                    {Object.keys(videoResult.classCounts || {}).length > 0 ? (
                      <div className="space-y-2">
                        {Object.entries(videoResult.classCounts).map(([label, count]) => (
                          <div key={label} className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-950/70 border border-slate-800 text-xs">
                            <span className="text-slate-200">{label}</span>
                            <span className="font-mono font-bold text-cyan-300">{count}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400">No road vehicles detected in sampled frames.</p>
                    )}
                  </article>
                </div>
              </div>

              {/* Density Timeline */}
              {videoResult.timeline?.length > 0 && (
                <article className="p-5 rounded-2xl border border-slate-800 bg-slate-900/60 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="text-[10px] font-mono uppercase text-cyan-400">Flow Timeline</span>
                      <h3 className="text-sm font-bold text-white">Vehicles per Sampled Frame</h3>
                    </div>
                    <span className="text-[11px] font-mono text-slate-400">{videoResult.summary.framesScanned} frames · {videoResult.summary.durationSeconds}s</span>
                  </div>
                  <div className="flex items-end gap-1.5 h-28 pt-2">
                    {videoResult.timeline.map((point) => (
                      <div
                        key={point.frame}
                        title={`${point.time}s — ${point.count} vehicle(s)`}
                        className="flex-1 flex flex-col items-center justify-end gap-1 h-full"
                      >
                        <div
                          className="w-full rounded-t-sm bg-gradient-to-t from-cyan-500 to-rose-400 transition-all"
                          style={{ height: `${Math.max(4, Math.round((point.count / peakTimeline) * 100))}%` }}
                        />
                        <span className="text-[9px] font-mono text-slate-500 hidden sm:inline">
                          {point.time}s
                        </span>
                      </div>
                    ))}
                  </div>
                </article>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
