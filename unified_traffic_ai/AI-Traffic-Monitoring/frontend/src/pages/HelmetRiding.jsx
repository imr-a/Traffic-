import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { assetUrl } from '../services/api';
import useProcessingProgress from '../hooks/useProcessingProgress';
import './TrafficRules.css';

const IMAGE_EXTS = ['jpg', 'jpeg', 'png', 'webp'];
const VIDEO_EXTS = ['mp4', 'avi', 'mov', 'mkv', 'flv', 'wmv', 'webm'];

const CONF_PRESETS = [
  { label: 'Recall 15%', value: 0.15 },
  { label: 'Default 20%', value: 0.2 },
  { label: 'Balanced 35%', value: 0.35 },
  { label: 'Strict 55%', value: 0.55 },
];

const CLASS_ITEMS = [
  { id: 0, name: 'with_helmet', status: 'Compliant', color: '#10B981', group: 'helmet' },
  { id: 1, name: 'without_helmet', status: 'Violation', color: '#F43F5E', group: 'helmet' },
  { id: 2, name: 'single_rider', status: 'Allowed', color: '#06D6E8', group: 'triple' },
  { id: 3, name: 'double_rider', status: 'Allowed', color: '#F59E0B', group: 'triple' },
  { id: 4, name: 'triple_rider', status: 'Violation', color: '#e879f9', group: 'triple' },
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

const badgeClass = (type) => (type === 'Triple Riding' ? 'wrong' : 'red');

export default function HelmetRiding() {
  const inputRef = useRef(null);
  const [cameras, setCameras] = useState([]);
  const [modelStatus, setModelStatus] = useState(null);
  const [mediaFile, setMediaFile] = useState(null);
  const [isVideo, setIsVideo] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');
  const [dragOver, setDragOver] = useState(false);

  const [location, setLocation] = useState('');
  const [confidence, setConfidence] = useState(0.2);
  const [enableHelmet, setEnableHelmet] = useState(true);
  const [enableTriple, setEnableTriple] = useState(true);
  const [saveToLedger, setSaveToLedger] = useState(true);
  const [exportVideo, setExportVideo] = useState(true);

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

    api.get('/helmet-riding/status')
      .then((res) => setModelStatus(res.data))
      .catch(() => setModelStatus(null));
  }, []);

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const chooseFile = (file) => {
    if (!file) return;
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const videoFlag = VIDEO_EXTS.includes(ext);
    const imageFlag = IMAGE_EXTS.includes(ext);
    if (!videoFlag && !imageFlag) {
      setError('Unsupported file format. Upload JPG, PNG, WebP, MP4, AVI, MOV, MKV, FLV, WMV, or WebM.');
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setMediaFile(file);
    setIsVideo(videoFlag);
    setPreviewUrl(URL.createObjectURL(file));
    setStatus('ready');
    setUploadProgress(0);
    setResult(null);
    setError('');
  };

  const resetFile = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl('');
    setMediaFile(null);
    setIsVideo(false);
    setStatus('idle');
    setUploadProgress(0);
    setResult(null);
    setError('');
    if (inputRef.current) inputRef.current.value = '';
  };

  const runAnalysis = async () => {
    if (!mediaFile) return;
    if (!enableHelmet && !enableTriple) {
      setError('Enable Helmet detection, Triple Riding detection, or both.');
      return;
    }
    setStatus('uploading');
    setUploadProgress(0);
    setError('');
    setResult(null);

    const form = new FormData();
    form.append('file', mediaFile);
    form.append('location', location);
    form.append('confidence', String(confidence));
    form.append('enableHelmet', String(enableHelmet));
    form.append('enableTriple', String(enableTriple));
    form.append('saveToLedger', String(saveToLedger));
    form.append('exportVideo', String(exportVideo));

    try {
      const response = await api.post('/helmet-riding/analyze', form, {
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
          ? 'Helmet & Triple Riding API is unreachable on port 5001. Confirm the backend server is running.'
          : 'Detection failed. Please retry.')
      );
      setStatus('ready');
    }
  };

  const busy = status === 'uploading' || status === 'processing';
  const summary = result?.summary;
  const annotatedVideoUrl = result?.annotatedVideoUrl ? assetUrl(result.annotatedVideoUrl) : '';
  const breakdown = result?.classBreakdown || {};

  return (
    <div className="tr-page">
      <header className="tr-hero">
        <div>
          <span className="tr-eyebrow">
            <span className="tr-eyebrow-dot" />
            unified_traffic.pt · Custom Trained Model
          </span>
          <h1>Helmet &amp; Triple Riding Detection</h1>
          <p>
            Detect helmet compliance (<code>with_helmet</code>, <code>without_helmet</code>) and
            motorcycle occupancy (<code>single_rider</code>, <code>double_rider</code>, <code>triple_rider</code>)
            on any uploaded image or road video with automatic Violation Ledger storage.
          </p>
        </div>
        <div className="tr-engine-badges">
          <span className={`tr-engine-pill ${modelStatus?.modelAvailable ? 'is-ready' : ''}`}>
            {modelStatus?.modelAvailable ? `Model: ${modelStatus.modelName}` : 'Model check pending'}
          </span>
          <span
            className="tr-engine-pill"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              color: enableHelmet ? '#fda4af' : '#64748b',
              borderColor: enableHelmet ? 'rgba(244,63,94,0.42)' : '#253652',
              opacity: enableHelmet ? 1 : 0.65,
            }}
          >
            <i style={{ width: 6, height: 6, borderRadius: '50%', background: enableHelmet ? '#F43F5E' : '#475569' }} />
            Helmet (0, 1)
          </span>
          <span
            className="tr-engine-pill"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              color: enableTriple ? '#f0abfc' : '#64748b',
              borderColor: enableTriple ? 'rgba(232,121,249,0.42)' : '#253652',
              opacity: enableTriple ? 1 : 0.65,
            }}
          >
            <i style={{ width: 6, height: 6, borderRadius: '50%', background: enableTriple ? '#e879f9' : '#475569' }} />
            Riding (2, 3, 4)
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
        <div className="tr-panel" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {!mediaFile ? (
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
                  chooseFile(e.dataTransfer.files?.[0]);
                }}
              >
                <input
                  ref={inputRef}
                  type="file"
                  accept="image/*,video/*"
                  hidden
                  onChange={(e) => chooseFile(e.target.files?.[0])}
                />
                <div className="tr-drop-circle">
                  <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="17 8 12 3 7 8" />
                    <line x1="12" y1="3" x2="12" y2="15" />
                  </svg>
                </div>
                <h2>Upload Image or Video</h2>
                <p>
                  Drop a traffic photo or road video to run <code>unified_traffic.pt</code> for real-time helmet and triple riding detection.
                </p>
                <div className="tr-drop-chips">
                  <span>JPG · PNG · WEBP</span>
                  <span>MP4 · AVI · MOV · MKV · WEBM</span>
                  <span>ByteTrack Dedup</span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3.5 rounded-xl border border-[#253652] bg-[#0B1528]">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-[#10B981]">Active Model</div>
                  <div className="text-sm font-extrabold font-mono text-[#F8FAFC] mt-0.5 truncate">
                    {modelStatus?.modelName || 'unified_traffic.pt'}
                  </div>
                  <div className="text-[11px] text-[#94A3B8] mt-0.5">Custom 5-class YOLO</div>
                </div>
                <div className="p-3.5 rounded-xl border border-[#253652] bg-[#0B1528]">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-[#06D6E8]">Threshold</div>
                  <div className="text-sm font-extrabold font-mono text-[#06D6E8] mt-0.5">{Math.round(confidence * 100)}% conf</div>
                  <div className="text-[11px] text-[#94A3B8] mt-0.5">Lower boosts recall</div>
                </div>
                <div className="p-3.5 rounded-xl border border-[#253652] bg-[#0B1528]">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-[#e879f9]">Active Classes</div>
                  <div className="text-sm font-extrabold font-mono text-[#F8FAFC] mt-0.5">
                    {(enableHelmet ? 2 : 0) + (enableTriple ? 3 : 0)} / 5 classes
                  </div>
                  <div className="text-[11px] text-[#94A3B8] mt-0.5">
                    {enableHelmet && enableTriple ? 'Helmet + Riding' : enableHelmet ? 'Helmet only' : enableTriple ? 'Riding only' : 'None selected'}
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="tr-stage-wrap">
              <div className="tr-stage-frame">
                {isVideo ? (
                  <video src={previewUrl} controls muted playsInline className="tr-stage-video" />
                ) : (
                  <img src={previewUrl} alt="Uploaded traffic preview" className="tr-stage-video" />
                )}
              </div>

              <div className="tr-file-bar">
                <div className="tr-file-info">
                  <strong>{mediaFile.name}</strong>
                  <span>
                    {(mediaFile.size / (1024 * 1024)).toFixed(2)} MB · {isVideo ? 'Video' : 'Image'} ready for unified_traffic.pt
                  </span>
                </div>
                <button type="button" className="tr-btn-ghost" onClick={resetFile} disabled={busy}>
                  Change file
                </button>
              </div>

              {busy && (
                <div className="tr-progress" role="status" aria-live="polite">
                  <div className="tr-progress-head">
                    <strong>
                      {status === 'uploading'
                        ? 'Uploading media…'
                        : procProgress < 25
                          ? 'Loading unified_traffic.pt & extracting frames…'
                          : procProgress < 65
                            ? 'Detecting helmets & rider counts…'
                            : procProgress < 88
                              ? 'Tracking unique riders & saving snapshots…'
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

        <aside className="tr-panel tr-config" style={{ gap: 11, padding: '18px 20px' }}>
          <div>
            <span className="tr-eyebrow">Detection Config</span>
            <h2 className="tr-config-title">Model &amp; Class Rules</h2>
          </div>

          <div className="tr-signal-row">
            <button
              type="button"
              className={`tr-rule-chip ${enableHelmet ? 'is-active' : ''}`}
              onClick={() => setEnableHelmet((v) => !v)}
            >
              {enableHelmet ? '✓ ' : ''}Helmet (0, 1)
            </button>
            <button
              type="button"
              className={`tr-rule-chip ${enableTriple ? 'is-active' : ''}`}
              onClick={() => setEnableTriple((v) => !v)}
            >
              {enableTriple ? '✓ ' : ''}Triple Riding (2, 3, 4)
            </button>
          </div>

          <div className="tr-field">
            <label htmlFor="hr-camera">Camera / Location</label>
            <select id="hr-camera" value={location} onChange={(e) => setLocation(e.target.value)} style={{ height: 38 }}>
              {cameras.length === 0 && <option value="">Uploaded Media Source</option>}
              {cameras.map((cam) => (
                <option key={cam.id} value={cam.name}>{cam.name} — {cam.location}</option>
              ))}
            </select>
          </div>

          <div className="tr-field">
            <label htmlFor="hr-conf">
              <span>Confidence threshold</span>
              <span>{Math.round(confidence * 100)}%</span>
            </label>
            <input
              id="hr-conf"
              type="range"
              min="0.10"
              max="0.85"
              step="0.01"
              className="tr-range"
              style={{
                background: `linear-gradient(90deg, #06D6E8 0%, #398BFF ${Math.round(((confidence - 0.1) / 0.75) * 100)}%, #1e293b ${Math.round(((confidence - 0.1) / 0.75) * 100)}%, #1e293b 100%)`,
              }}
              value={confidence}
              onChange={(e) => setConfidence(Number(e.target.value))}
            />
            <div className="grid grid-cols-4 gap-1.5 mt-1.5">
              {CONF_PRESETS.map((p) => (
                <button
                  key={p.value}
                  type="button"
                  onClick={() => setConfidence(p.value)}
                  className={`py-1 rounded-md border text-[10px] font-mono font-bold transition-colors cursor-pointer ${
                    Math.abs(confidence - p.value) < 0.005
                      ? 'border-[#06D6E8]/55 bg-[#06D6E8]/15 text-[#06D6E8]'
                      : 'border-[#253652] bg-[#0B1528] text-[#94A3B8] hover:text-white'
                  }`}
                >
                  {p.label.split(' ')[1]}
                </button>
              ))}
            </div>
          </div>

          {/* Compact 2-Column Class Rules Grid (brings CTA above the fold!) */}
          <div className="grid grid-cols-2 gap-1.5">
            {CLASS_ITEMS.map((cls) => {
              const active = cls.group === 'helmet' ? enableHelmet : enableTriple;
              return (
                <div
                  key={cls.id}
                  className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-[10.5px] font-mono transition-opacity ${
                    cls.id === 4 ? 'col-span-2' : ''
                  } ${active ? 'border-[#253652] bg-[#0B1528] opacity-100' : 'border-slate-800/60 bg-[#070B16]/60 opacity-40'}`}
                >
                  <span className="inline-flex items-center gap-1.5 text-slate-200 truncate">
                    <i className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: cls.color }} />
                    <span className="truncate">{cls.id}·{cls.name}</span>
                  </span>
                  <strong className="shrink-0 text-[10px]" style={{ color: cls.color }}>{cls.status}</strong>
                </div>
              );
            })}
          </div>

          <div className="space-y-1.5">
            <ToggleRow label="Auto-save violations to Ledger" checked={saveToLedger} onChange={setSaveToLedger} />
            {isVideo && (
              <ToggleRow label="Render annotated H.264 video" checked={exportVideo} onChange={setExportVideo} />
            )}
          </div>

          <button
            type="button"
            className="tr-submit"
            disabled={!mediaFile || busy}
            onClick={runAnalysis}
          >
            {status === 'uploading'
              ? `Uploading (${uploadProgress}%)…`
              : status === 'processing'
                ? 'Detecting Riders & Helmets…'
                : 'Run Helmet & Riding Analysis →'}
          </button>
        </aside>
      </section>

      {result && summary && (
        <>
          <section className="tr-kpi-row">
            <article className="tr-kpi" style={{ '--kpi-accent': '#34d399' }}>
              <div className="tr-kpi-label">With Helmet</div>
              <div className="tr-kpi-val" style={{ color: '#6ee7b7' }}>{summary.withHelmetCount}</div>
              <div className="tr-kpi-sub">Class 0 · Compliant</div>
            </article>
            <article className="tr-kpi" style={{ '--kpi-accent': '#fb7185' }}>
              <div className="tr-kpi-label">No Helmet</div>
              <div className="tr-kpi-val" style={{ color: '#fda4af' }}>{summary.withoutHelmetCount}</div>
              <div className="tr-kpi-sub">Class 1 · Violation</div>
            </article>
            <article className="tr-kpi" style={{ '--kpi-accent': '#38bdf8' }}>
              <div className="tr-kpi-label">Single / Double</div>
              <div className="tr-kpi-val" style={{ color: '#7dd3fc' }}>
                {summary.singleRiderCount} / {summary.doubleRiderCount}
              </div>
              <div className="tr-kpi-sub">Classes 2 &amp; 3</div>
            </article>
            <article className="tr-kpi" style={{ '--kpi-accent': '#e879f9' }}>
              <div className="tr-kpi-label">Triple Riding</div>
              <div className="tr-kpi-val" style={{ color: '#f0abfc' }}>{summary.tripleRiderCount}</div>
              <div className="tr-kpi-sub">Class 4 · Violation</div>
            </article>
            <article className="tr-kpi" style={{ '--kpi-accent': '#fbbf24' }}>
              <div className="tr-kpi-label">Helmet Compliance</div>
              <div className="tr-kpi-val" style={{ color: '#fcd34d' }}>{summary.helmetCompliancePct}%</div>
              <div className="tr-kpi-sub">{result.savedToLedgerCount} saved to Ledger</div>
            </article>
          </section>

          <section className="tr-results-grid">
            <div className="tr-panel">
              <div className="tr-section-head">
                <div>
                  <span className="tr-eyebrow">Annotated Result</span>
                  <h2>{annotatedVideoUrl ? 'Tracked Video Output' : 'Annotated Frame'}</h2>
                </div>
                {annotatedVideoUrl ? (
                  <a href={annotatedVideoUrl} download className="tr-download-btn">Download MP4 ↓</a>
                ) : result.annotatedImageDataUrl ? (
                  <a href={result.annotatedImageDataUrl} download="helmet_riding_result.jpg" className="tr-download-btn">Download JPG ↓</a>
                ) : null}
              </div>
              {annotatedVideoUrl ? (
                <video src={annotatedVideoUrl} controls playsInline className="tr-annotated-video" />
              ) : result.annotatedImageDataUrl ? (
                <img src={result.annotatedImageDataUrl} alt="Annotated helmet and riding result" className="tr-annotated-video" style={{ objectFit: 'contain' }} />
              ) : (
                <p style={{ fontSize: 13, color: '#94a3b8' }}>No preview available.</p>
              )}
            </div>

            <aside className="tr-panel">
              <div className="tr-section-head">
                <div>
                  <span className="tr-eyebrow">Model Output</span>
                  <h2>Class Breakdown</h2>
                </div>
              </div>
              <div className="tr-meta-list">
                <div className="tr-meta-item"><span>Model</span><strong>{result.modelPath}</strong></div>
                <div className="tr-meta-item"><span>Tracker</span><strong>{summary.tracker}</strong></div>
                <div className="tr-meta-item"><span>Frames Processed</span><strong>{summary.framesProcessed}</strong></div>
                <div className="tr-meta-item"><span>with_helmet (0)</span><strong>{breakdown.with_helmet ?? 0}</strong></div>
                <div className="tr-meta-item"><span>without_helmet (1)</span><strong>{breakdown.without_helmet ?? 0}</strong></div>
                <div className="tr-meta-item"><span>single_rider (2)</span><strong>{breakdown.single_rider ?? 0}</strong></div>
                <div className="tr-meta-item"><span>double_rider (3)</span><strong>{breakdown.double_rider ?? 0}</strong></div>
                <div className="tr-meta-item"><span>triple_rider (4)</span><strong>{breakdown.triple_rider ?? 0}</strong></div>
                <div className="tr-meta-item"><span>Saved to Ledger</span><strong>{result.savedToLedgerCount}</strong></div>
              </div>
            </aside>
          </section>

          <section className="tr-panel">
            <div className="tr-section-head">
              <div>
                <span className="tr-eyebrow">Evidence Snapshots</span>
                <h2>Detected Violations ({result.violations.length})</h2>
              </div>
              <Link to="/violations" className="tr-download-btn">Open Ledger →</Link>
            </div>
            {result.violations.length === 0 ? (
              <p style={{ fontSize: 13, color: '#94a3b8', margin: 0 }}>
                No helmet or triple riding violations detected in this media at {Math.round(confidence * 100)}% confidence.
              </p>
            ) : (
              <div className="tr-viol-grid">
                {result.violations.map((item, idx) => (
                  <article className="tr-viol-card" key={`${item.type}-${item.trackId}-${idx}`}>
                    {item.previewDataUrl && (
                      <img src={item.previewDataUrl} alt={`${item.type} evidence`} className="tr-viol-img" />
                    )}
                    <div className="tr-viol-body">
                      <div className="tr-viol-top">
                        <span className={`tr-viol-badge ${badgeClass(item.type)}`}>{item.type}</span>
                        <span style={{ fontSize: 11, color: '#94a3b8', fontFamily: 'ui-monospace, monospace' }}>
                          {Math.round((item.confidence || 0) * 100)}% · {item.timestampSeconds}s
                        </span>
                      </div>
                      <h3>{item.vehicleLabel} · <code>{item.className}</code></h3>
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
        </>
      )}
    </div>
  );
}
