import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { assetUrl } from '../services/api';
import useProcessingProgress from '../hooks/useProcessingProgress';
import './TrafficRules.css';

const SUPPORTED_EXTS = ['mp4', 'avi', 'mov', 'mkv', 'flv', 'wmv', 'webm'];

const DIRECTION_OPTIONS = [
  { id: 'DOWN', label: '↓ Down' },
  { id: 'UP', label: '↑ Up' },
  { id: 'RIGHT', label: '→ Right' },
  { id: 'LEFT', label: '← Left' },
];

const SPEED_PRESETS = [
  { label: 'School 20', value: 20 },
  { label: 'City 40', value: 40 },
  { label: 'Highway 80', value: 80 },
];

const ToggleRow = ({ label, checked, onChange }) => (
  <label className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl border border-[#253652] bg-[#0B1528] text-xs text-slate-200 cursor-pointer select-none">
    <span>{label}</span>
    <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="sr-only" />
    <span className={`relative inline-flex h-5 w-9 shrink-0 rounded-full border transition-colors ${
      checked ? 'bg-[#06D6E8]/25 border-[#06D6E8]' : 'bg-slate-800 border-slate-600'
    }`}>
      <span className={`inline-block h-3.5 w-3.5 rounded-full my-auto transition-transform ${
        checked ? 'translate-x-4 bg-[#06D6E8] shadow-[0_0_8px_rgba(6,214,232,0.85)]' : 'translate-x-0.5 bg-slate-400'
      }`} />
    </span>
  </label>
);

const badgeClass = (type) => {
  if (type === 'Wrong Way') return 'wrong';
  if (type === 'Red Light Violation') return 'red';
  return 'speed';
};

export default function TrafficRules() {
  const inputRef = useRef(null);
  const [cameras, setCameras] = useState([]);
  const [videoFile, setVideoFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [dragOver, setDragOver] = useState(false);

  // Rule configuration
  const [location, setLocation] = useState('');
  const [enableSpeed, setEnableSpeed] = useState(true);
  const [enableWrongWay, setEnableWrongWay] = useState(true);
  const [enableRedLight, setEnableRedLight] = useState(true);
  const [speedLimit, setSpeedLimit] = useState(40);
  const [pixelsPerMeter, setPixelsPerMeter] = useState(12);
  const [expectedDirection, setExpectedDirection] = useState('DOWN');
  const [signalState, setSignalState] = useState('RED');
  const [stopLineRatio, setStopLineRatio] = useState(0.62);
  const [saveToLedger, setSaveToLedger] = useState(true);
  const [exportVideo, setExportVideo] = useState(true);

  // Processing state
  const [status, setStatus] = useState('idle'); // idle | ready | uploading | processing | done
  const [uploadProgress, setUploadProgress] = useState(0);
  const { progress: procProgress, elapsedSec } = useProcessingProgress(status === 'processing', status === 'done');
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  useEffect(() => {
    api.get('/cameras')
      .then((res) => {
        const list = Array.isArray(res.data) ? res.data : [];
        setCameras(list);
        if (list.length > 0) setLocation(list[0].name);
      })
      .catch(() => setCameras([]));
  }, []);

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const chooseVideo = (file) => {
    if (!file) return;
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (!SUPPORTED_EXTS.includes(ext)) {
      setError('Unsupported video format. Upload MP4, AVI, MOV, MKV, FLV, WMV, or WebM.');
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setVideoFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    setStatus('ready');
    setUploadProgress(0);
    setResult(null);
    setError('');
  };

  const resetVideo = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl('');
    setVideoFile(null);
    setStatus('idle');
    setUploadProgress(0);
    setResult(null);
    setError('');
    if (inputRef.current) inputRef.current.value = '';
  };

  const isVerticalMode = expectedDirection === 'DOWN' || expectedDirection === 'UP';
  const flowArrowText = useMemo(() => (
    DIRECTION_OPTIONS.find((item) => item.id === expectedDirection)?.label || '↓ Down'
  ), [expectedDirection]);

  const runAnalysis = async () => {
    if (!videoFile) return;
    if (!enableSpeed && !enableWrongWay && !enableRedLight) {
      setError('Enable at least one enforcement rule before starting analysis.');
      return;
    }
    setStatus('uploading');
    setUploadProgress(0);
    setError('');
    setResult(null);

    const form = new FormData();
    form.append('file', videoFile);
    form.append('location', location);
    form.append('speedLimit', String(speedLimit));
    form.append('pixelsPerMeter', String(pixelsPerMeter));
    form.append('expectedDirection', expectedDirection);
    form.append('signalState', signalState);
    form.append('stopLineRatio', String(stopLineRatio));
    form.append('enableSpeed', String(enableSpeed));
    form.append('enableWrongWay', String(enableWrongWay));
    form.append('enableRedLight', String(enableRedLight));
    form.append('saveToLedger', String(saveToLedger));
    form.append('exportVideo', String(exportVideo));

    try {
      const response = await api.post('/traffic-rules/analyze', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 0,
        onUploadProgress: (event) => {
          if (event.total) {
            const pct = Math.round((event.loaded / event.total) * 100);
            setUploadProgress(pct);
            if (pct >= 100) setStatus('processing');
          }
        },
      });
      setResult(response.data);
      setStatus('done');
    } catch (err) {
      const offline = !err.response;
      setError(
        err.response?.data?.error
        || (offline
          ? 'Traffic Rules API is unreachable on port 5001. Confirm the backend server is running.'
          : 'Traffic rules analysis failed. Please retry.')
      );
      setStatus('ready');
    }
  };

  const busy = status === 'uploading' || status === 'processing';
  const summary = result?.summary;
  const annotatedVideoUrl = result?.annotatedVideoUrl ? assetUrl(result.annotatedVideoUrl) : '';

  return (
    <div className="tr-page">
      <header className="tr-hero">
        <div>
          <span className="tr-eyebrow">
            <span className="tr-eyebrow-dot" />
            Enforcement AI Engine · Real-Time Video Tracking
          </span>
          <h1>Speed, Wrong-Way &amp; Red-Light Rules</h1>
          <p>
            Run persistent YOLOv8n + ByteTrack analysis on any road video to estimate vehicle speeds,
            catch wrong-way driving, and flag red-light stop-line crossings straight into the Violation Ledger.
          </p>
        </div>
        <div className="tr-engine-badges">
          <span
            className="tr-engine-pill"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              color: enableSpeed ? '#fcd34d' : '#64748b',
              borderColor: enableSpeed ? 'rgba(245,158,11,0.4)' : '#253652',
              opacity: enableSpeed ? 1 : 0.65,
            }}
          >
            <i style={{ width: 6, height: 6, borderRadius: '50%', background: enableSpeed ? '#F59E0B' : '#475569' }} />
            Speed Estimation
          </span>
          <span
            className="tr-engine-pill"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              color: enableWrongWay ? '#fdba74' : '#64748b',
              borderColor: enableWrongWay ? 'rgba(251,146,60,0.4)' : '#253652',
              opacity: enableWrongWay ? 1 : 0.65,
            }}
          >
            <i style={{ width: 6, height: 6, borderRadius: '50%', background: enableWrongWay ? '#fb923c' : '#475569' }} />
            Wrong-Way Flow
          </span>
          <span
            className="tr-engine-pill"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              color: enableRedLight ? '#fda4af' : '#64748b',
              borderColor: enableRedLight ? 'rgba(244,63,94,0.42)' : '#253652',
              opacity: enableRedLight ? 1 : 0.65,
            }}
          >
            <i style={{ width: 6, height: 6, borderRadius: '50%', background: enableRedLight ? '#F43F5E' : '#475569' }} />
            Red-Light Signal
          </span>
        </div>
      </header>

      {error && (
        <div role="alert" className="tr-error">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} aria-label="Dismiss error">×</button>
        </div>
      )}

      <section className="tr-workspace">
        {/* Video Upload / Interactive Stop-Line Preview */}
        <div className="tr-panel" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {!videoFile ? (
            <>
              <div
                role="button"
                tabIndex={0}
                className={`tr-dropzone ${dragOver ? 'is-dragover' : ''}`}
                style={{ minHeight: 270, flex: '1 1 auto' }}
                onClick={() => inputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click();
                }}
                onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  chooseVideo(e.dataTransfer.files?.[0]);
                }}
              >
                <input
                  ref={inputRef}
                  type="file"
                  accept="video/*"
                  hidden
                  onChange={(e) => chooseVideo(e.target.files?.[0])}
                />
                <div className="tr-drop-circle">
                  <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="17 8 12 3 7 8" />
                    <line x1="12" y1="3" x2="12" y2="15" />
                  </svg>
                </div>
                <h2>Upload Road Video</h2>
                <p>
                  Drop a traffic video here to calibrate the virtual stop line, lane direction, and speed limit before running AI tracking.
                </p>
                <div className="tr-drop-chips">
                  <span>MP4 · AVI · MOV · MKV · WEBM</span>
                  <span>YOLOv8n · ByteTrack</span>
                  <span>H.264 Evidence Export</span>
                </div>
              </div>

              {/* Live Schematic Calibration Preview (eliminates dead bottom space!) */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center p-4 rounded-xl border border-[#253652] bg-[#0B1528]">
                <div className="md:col-span-5 relative h-28 rounded-lg border border-slate-700/70 bg-[#070B16] overflow-hidden">
                  <div className="absolute inset-0 opacity-25" style={{ backgroundImage: 'linear-gradient(#1e293b 1px, transparent 1px), linear-gradient(90deg, #1e293b 1px, transparent 1px)', backgroundSize: '18px 18px' }} />
                  {enableRedLight && isVerticalMode && (
                    <div
                      className={`absolute inset-x-0 border-t-2 border-dashed transition-all ${signalState === 'RED' ? 'border-[#F43F5E]' : 'border-[#10B981]'}`}
                      style={{ top: `${Math.round(stopLineRatio * 100)}%` }}
                    >
                      <span className={`absolute right-1.5 -top-4 text-[9px] font-mono font-bold px-1 rounded ${signalState === 'RED' ? 'bg-rose-500/20 text-rose-300' : 'bg-emerald-500/20 text-emerald-300'}`}>
                        {signalState} · {Math.round(stopLineRatio * 100)}%
                      </span>
                    </div>
                  )}
                  {enableRedLight && !isVerticalMode && (
                    <div
                      className={`absolute inset-y-0 border-l-2 border-dashed transition-all ${signalState === 'RED' ? 'border-[#F43F5E]' : 'border-[#10B981]'}`}
                      style={{ left: `${Math.round(stopLineRatio * 100)}%` }}
                    />
                  )}
                  <div className="absolute inset-0 flex items-center justify-center">
                    <span className="px-2.5 py-1 rounded-full bg-[#111C30]/90 border border-[#06D6E8]/40 text-[11px] font-mono font-bold text-[#06D6E8]">
                      Flow: {flowArrowText}
                    </span>
                  </div>
                </div>

                <div className="md:col-span-7 grid grid-cols-3 gap-2.5">
                  <div className="p-2.5 rounded-lg border border-[#253652] bg-[#111C30]">
                    <div className="text-[9px] font-mono uppercase text-[#94A3B8]">Speed Limit</div>
                    <div className="text-sm font-extrabold font-mono text-[#F59E0B] mt-0.5">{enableSpeed ? `${speedLimit} km/h` : 'Off'}</div>
                    <div className="text-[10px] font-mono text-[#64748b]">{pixelsPerMeter} px/m</div>
                  </div>
                  <div className="p-2.5 rounded-lg border border-[#253652] bg-[#111C30]">
                    <div className="text-[9px] font-mono uppercase text-[#94A3B8]">Lane Flow</div>
                    <div className="text-sm font-extrabold font-mono text-[#06D6E8] mt-0.5">{enableWrongWay ? flowArrowText : 'Off'}</div>
                    <div className="text-[10px] font-mono text-[#64748b]">Wrong-way</div>
                  </div>
                  <div className="p-2.5 rounded-lg border border-[#253652] bg-[#111C30]">
                    <div className="text-[9px] font-mono uppercase text-[#94A3B8]">Stop Line</div>
                    <div className={`text-sm font-extrabold font-mono mt-0.5 ${enableRedLight ? (signalState === 'RED' ? 'text-[#F43F5E]' : 'text-[#10B981]') : 'text-slate-500'}`}>
                      {enableRedLight ? `${Math.round(stopLineRatio * 100)}%` : 'Off'}
                    </div>
                    <div className="text-[10px] font-mono text-[#64748b]">{signalState} state</div>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="tr-stage-wrap">
              <div className="tr-stage-frame">
                <video
                  src={previewUrl}
                  controls
                  muted
                  playsInline
                  className="tr-stage-video"
                />
                <div className="tr-stop-overlay">
                  {enableRedLight && isVerticalMode && (
                    <div
                      className={`tr-stop-line-h ${signalState === 'RED' ? 'is-red' : 'is-green'}`}
                      style={{ top: `${stopLineRatio * 100}%` }}
                    >
                      <span
                        className={`tr-stop-tag ${signalState === 'RED' ? 'is-red' : 'is-green'}`}
                        style={{ left: 12, top: -26 }}
                      >
                        STOP LINE · {signalState} ({Math.round(stopLineRatio * 100)}%)
                      </span>
                    </div>
                  )}
                  {enableRedLight && !isVerticalMode && (
                    <div
                      className={`tr-stop-line-v ${signalState === 'RED' ? 'is-red' : 'is-green'}`}
                      style={{ left: `${stopLineRatio * 100}%` }}
                    >
                      <span
                        className={`tr-stop-tag ${signalState === 'RED' ? 'is-red' : 'is-green'}`}
                        style={{ left: 10, top: 12 }}
                      >
                        STOP · {signalState}
                      </span>
                    </div>
                  )}
                  {enableWrongWay && (
                    <span className="tr-flow-badge">Expected flow: {flowArrowText}</span>
                  )}
                </div>
              </div>

              <div className="tr-file-bar">
                <div className="tr-file-info">
                  <strong>{videoFile.name}</strong>
                  <span>{(videoFile.size / (1024 * 1024)).toFixed(2)} MB · Ready for rule analysis</span>
                </div>
                <button type="button" className="tr-btn-ghost" onClick={resetVideo} disabled={busy}>
                  Change video
                </button>
              </div>

              {busy && (
                <div className="tr-progress" role="status" aria-live="polite">
                  <div className="tr-progress-head">
                    <strong>
                      {status === 'uploading'
                        ? 'Uploading road footage…'
                        : procProgress < 25
                          ? 'Extracting video frames…'
                          : procProgress < 65
                            ? 'Tracking vehicles & estimating speed…'
                            : procProgress < 88
                              ? 'Evaluating wrong-way & red-light rules…'
                              : 'Finalizing H.264 MP4 export…'}
                    </strong>
                    <span>
                      {status === 'uploading'
                        ? `${uploadProgress}%`
                        : `${Math.round(procProgress)}% · ${elapsedSec}s`}
                    </span>
                  </div>
                  <div className="tr-progress-track">
                    <div
                      className={`tr-progress-bar ${status === 'processing' ? 'is-processing' : ''}`}
                      style={{ width: `${status === 'uploading' ? uploadProgress : procProgress}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Rule Calibration Panel (compact so CTA fits above the fold!) */}
        <aside className="tr-panel tr-config" style={{ gap: 11, padding: '18px 20px' }}>
          <div>
            <span className="tr-eyebrow">Calibration</span>
            <h2 className="tr-config-title">Configure Enforcement Rules</h2>
          </div>

          <div className="tr-rule-toggles">
            <button
              type="button"
              className={`tr-rule-chip ${enableSpeed ? 'is-active' : ''}`}
              onClick={() => setEnableSpeed((v) => !v)}
            >
              {enableSpeed ? '✓ ' : ''}Speed
            </button>
            <button
              type="button"
              className={`tr-rule-chip ${enableWrongWay ? 'is-active' : ''}`}
              onClick={() => setEnableWrongWay((v) => !v)}
            >
              {enableWrongWay ? '✓ ' : ''}Wrong-Way
            </button>
            <button
              type="button"
              className={`tr-rule-chip ${enableRedLight ? 'is-active' : ''}`}
              onClick={() => setEnableRedLight((v) => !v)}
            >
              {enableRedLight ? '✓ ' : ''}Red-Light
            </button>
          </div>

          <div className="tr-field">
            <label htmlFor="tr-camera">Camera / Location</label>
            <select id="tr-camera" value={location} onChange={(e) => setLocation(e.target.value)} style={{ height: 38 }}>
              {cameras.length === 0 && <option value="">Uploaded Video Source</option>}
              {cameras.map((cam) => (
                <option key={cam.id} value={cam.name}>{cam.name} — {cam.location}</option>
              ))}
            </select>
          </div>

          <div className="tr-grid-2">
            <div className="tr-field">
              <label htmlFor="tr-speed-limit">Speed limit (km/h)</label>
              <input
                id="tr-speed-limit"
                type="number"
                min="5"
                max="200"
                style={{ height: 38 }}
                value={speedLimit}
                disabled={!enableSpeed}
                onChange={(e) => setSpeedLimit(Number(e.target.value) || 40)}
              />
            </div>
            <div className="tr-field">
              <label htmlFor="tr-ppm" title="Approximate pixel distance representing 1 real-world meter on screen">Pixels / meter</label>
              <input
                id="tr-ppm"
                type="number"
                min="1"
                max="200"
                step="0.5"
                style={{ height: 38 }}
                value={pixelsPerMeter}
                disabled={!enableSpeed}
                onChange={(e) => setPixelsPerMeter(Number(e.target.value) || 12)}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 -mt-1">
            <div className="flex items-center gap-1.5">
              {SPEED_PRESETS.map((p) => (
                <button
                  key={p.value}
                  type="button"
                  disabled={!enableSpeed}
                  onClick={() => setSpeedLimit(p.value)}
                  className={`px-2 py-0.5 rounded-md border text-[10px] font-mono font-bold transition-colors cursor-pointer disabled:opacity-40 ${
                    speedLimit === p.value
                      ? 'border-[#F59E0B]/50 bg-[#F59E0B]/15 text-[#fcd34d]'
                      : 'border-[#253652] bg-[#0B1528] text-[#94A3B8] hover:text-white'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <span className="text-[10px] font-mono text-[#64748b]">12 px/m ≈ pole cam</span>
          </div>

          <div className="tr-field">
            <label>Expected lane direction</label>
            <div className="tr-seg-row">
              {DIRECTION_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`tr-seg-btn ${expectedDirection === opt.id ? 'is-active' : ''}`}
                  onClick={() => setExpectedDirection(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="tr-field">
            <label>Traffic signal state</label>
            <div className="tr-signal-row">
              <button
                type="button"
                className={`tr-signal-btn ${signalState === 'RED' ? 'is-red' : ''}`}
                disabled={!enableRedLight}
                onClick={() => setSignalState('RED')}
              >
                ● RED (Stop)
              </button>
              <button
                type="button"
                className={`tr-signal-btn ${signalState === 'GREEN' ? 'is-green' : ''}`}
                disabled={!enableRedLight}
                onClick={() => setSignalState('GREEN')}
              >
                ● GREEN (Go)
              </button>
            </div>
          </div>

          <div className="tr-field">
            <label htmlFor="tr-stopline">
              <span>Stop-line position ({isVerticalMode ? 'Y-axis' : 'X-axis'})</span>
              <span>{Math.round(stopLineRatio * 100)}%</span>
            </label>
            <input
              id="tr-stopline"
              type="range"
              min="0.15"
              max="0.90"
              step="0.01"
              className="tr-range"
              disabled={!enableRedLight}
              value={stopLineRatio}
              onChange={(e) => setStopLineRatio(Number(e.target.value))}
            />
          </div>

          <div className="space-y-1.5">
            <ToggleRow label="Auto-save violations to Ledger" checked={saveToLedger} onChange={setSaveToLedger} />
            <ToggleRow label="Render annotated H.264 video" checked={exportVideo} onChange={setExportVideo} />
          </div>

          <button
            type="button"
            className="tr-submit"
            disabled={!videoFile || busy}
            onClick={runAnalysis}
          >
            {status === 'uploading'
              ? `Uploading (${uploadProgress}%)…`
              : status === 'processing'
                ? 'Analyzing Traffic Rules…'
                : 'Run Traffic Rules Analysis →'}
          </button>
        </aside>
      </section>

      {/* ==================== RESULTS ==================== */}
      {result && summary && (
        <>
          <section className="tr-kpi-row">
            <article className="tr-kpi" style={{ '--kpi-accent': '#38bdf8' }}>
              <div className="tr-kpi-label">Tracked Vehicles</div>
              <div className="tr-kpi-val">{summary.totalVehicles}</div>
              <div className="tr-kpi-sub">{summary.tracker} · {summary.framesProcessed} frames</div>
            </article>
            <article className="tr-kpi" style={{ '--kpi-accent': '#fbbf24' }}>
              <div className="tr-kpi-label">Overspeed Alerts</div>
              <div className="tr-kpi-val" style={{ color: '#fcd34d' }}>{summary.overspeedCount}</div>
              <div className="tr-kpi-sub">Limit {result.config.speedLimitKmh} km/h</div>
            </article>
            <article className="tr-kpi" style={{ '--kpi-accent': '#fb923c' }}>
              <div className="tr-kpi-label">Wrong-Way Alerts</div>
              <div className="tr-kpi-val" style={{ color: '#fdba74' }}>{summary.wrongWayCount}</div>
              <div className="tr-kpi-sub">Expected {result.config.expectedDirection}</div>
            </article>
            <article className="tr-kpi" style={{ '--kpi-accent': '#fb7185' }}>
              <div className="tr-kpi-label">Red-Light Violations</div>
              <div className="tr-kpi-val" style={{ color: '#fda4af' }}>{summary.redLightCount}</div>
              <div className="tr-kpi-sub">Signal {result.config.signalState}</div>
            </article>
            <article className="tr-kpi" style={{ '--kpi-accent': '#34d399' }}>
              <div className="tr-kpi-label">Avg / Max Speed</div>
              <div className="tr-kpi-val" style={{ fontSize: '1.25rem', color: '#6ee7b7' }}>
                {summary.avgSpeedKmh} / {summary.maxSpeedKmh}
              </div>
              <div className="tr-kpi-sub">km/h · {result.savedToLedgerCount} saved</div>
            </article>
          </section>

          <section className="tr-results-grid">
            <div className="tr-panel">
              <div className="tr-section-head">
                <div>
                  <span className="tr-eyebrow">Annotated Output</span>
                  <h2>Tracked Video Playback</h2>
                </div>
                {annotatedVideoUrl && (
                  <a href={annotatedVideoUrl} download className="tr-download-btn">
                    Download MP4 ↓
                  </a>
                )}
              </div>
              {annotatedVideoUrl ? (
                <video src={annotatedVideoUrl} controls playsInline className="tr-annotated-video" />
              ) : result.samplePreviewUrl ? (
                <img src={result.samplePreviewUrl} alt="Sample annotated frame" className="tr-annotated-video" />
              ) : (
                <p style={{ fontSize: 13, color: '#94a3b8' }}>Video export was disabled for this run.</p>
              )}
            </div>

            <aside className="tr-panel">
              <div className="tr-section-head">
                <div>
                  <span className="tr-eyebrow">Run Telemetry</span>
                  <h2>Analysis Summary</h2>
                </div>
              </div>
              <div className="tr-meta-list">
                <div className="tr-meta-item"><span>Location</span><strong>{result.location}</strong></div>
                <div className="tr-meta-item"><span>Tracker Engine</span><strong>{summary.tracker}</strong></div>
                <div className="tr-meta-item"><span>Source FPS / Step</span><strong>{summary.sourceFps} fps / ×{summary.frameStep}</strong></div>
                <div className="tr-meta-item"><span>Clip Duration</span><strong>{summary.durationSeconds}s</strong></div>
                <div className="tr-meta-item"><span>Calibration</span><strong>{result.config.pixelsPerMeter} px/m</strong></div>
                <div className="tr-meta-item"><span>Total Violations</span><strong>{summary.totalViolations}</strong></div>
                <div className="tr-meta-item"><span>Saved to Ledger</span><strong>{result.savedToLedgerCount}</strong></div>
                {Object.entries(result.classCounts || {}).map(([cls, count]) => (
                  <div className="tr-meta-item" key={cls}><span>{cls}</span><strong>{count}</strong></div>
                ))}
              </div>
            </aside>
          </section>

          {/* Detected Violation Evidence Cards */}
          <section className="tr-panel" style={{ marginBottom: 24 }}>
            <div className="tr-section-head">
              <div>
                <span className="tr-eyebrow">Evidence Snapshots</span>
                <h2>Detected Violations ({result.violations.length})</h2>
              </div>
              <Link to="/violations" className="tr-download-btn">Open Ledger →</Link>
            </div>
            {result.violations.length === 0 ? (
              <p style={{ fontSize: 13, color: '#94a3b8', margin: 0 }}>
                No speed, wrong-way, or red-light violations crossed your active thresholds in this video.
                Try lowering the speed limit, shifting the stop-line position, or toggling the expected lane direction to match the camera angle.
              </p>
            ) : (
              <div className="tr-viol-grid">
                {result.violations.map((item, index) => (
                  <article className="tr-viol-card" key={`${item.type}-${item.trackId}-${index}`}>
                    {item.previewDataUrl && (
                      <img src={item.previewDataUrl} alt={`${item.type} evidence`} className="tr-viol-img" />
                    )}
                    <div className="tr-viol-body">
                      <div className="tr-viol-top">
                        <span className={`tr-viol-badge ${badgeClass(item.type)}`}>{item.type}</span>
                        <span style={{ fontSize: 11, color: '#94a3b8', fontFamily: 'ui-monospace, monospace' }}>
                          {item.timestampSeconds}s
                        </span>
                      </div>
                      <h3>{item.vehicleClass} #{item.trackId} · {item.speedText}</h3>
                      <p>{item.detail}</p>
                      <div className="tr-viol-foot">
                        <span style={{ color: '#6ee7b7' }}>
                          {item.violationId ? `Saved · #${item.violationId}` : 'Preview only'}
                        </span>
                        {item.violationId && (
                          <Link to={`/violations/${item.violationId}`}>Open Evidence →</Link>
                        )}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* Tracked Vehicle Speed Table */}
          <section className="tr-panel">
            <div className="tr-section-head">
              <div>
                <span className="tr-eyebrow">Speed Estimation</span>
                <h2>Tracked Vehicle Telemetry ({result.vehicleSpeeds.length})</h2>
              </div>
            </div>
            <div className="tr-table-wrap">
              <table className="tr-table">
                <thead>
                  <tr>
                    <th>Track ID</th>
                    <th>Vehicle</th>
                    <th>Avg Speed</th>
                    <th>Peak Speed</th>
                    <th>Frames</th>
                    <th>Window</th>
                    <th>Flags</th>
                  </tr>
                </thead>
                <tbody>
                  {result.vehicleSpeeds.map((v) => (
                    <tr key={v.trackId}>
                      <td style={{ fontFamily: 'ui-monospace, monospace', color: '#7dd3fc' }}>#{v.trackId}</td>
                      <td><strong>{v.vehicleClass}</strong></td>
                      <td style={{ fontFamily: 'ui-monospace, monospace' }}>{v.avgSpeedKmh} km/h</td>
                      <td style={{ fontFamily: 'ui-monospace, monospace', color: v.peakSpeedKmh > result.config.speedLimitKmh ? '#fcd34d' : '#e2e8f0' }}>
                        {v.peakSpeedKmh} km/h
                      </td>
                      <td style={{ fontFamily: 'ui-monospace, monospace' }}>{v.framesSeen}</td>
                      <td style={{ fontFamily: 'ui-monospace, monospace' }}>{v.firstSeenSec}s – {v.lastSeenSec}s</td>
                      <td>
                        {v.flags.length === 0 ? (
                          <span style={{ color: '#64748b' }}>Compliant</span>
                        ) : (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                            {v.flags.map((flag) => (
                              <span key={flag} className={`tr-viol-badge ${badgeClass(flag)}`}>{flag}</span>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
