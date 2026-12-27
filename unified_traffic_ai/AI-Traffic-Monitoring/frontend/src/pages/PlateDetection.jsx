import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import useProcessingProgress from '../hooks/useProcessingProgress';

const SUPPORTED_EXTENSIONS = ['mp4', 'avi', 'mov', 'mkv', 'flv', 'wmv', 'webm', 'jpg', 'jpeg', 'png', 'webp'];
const isVideoFile = (file) => file?.type?.startsWith('video/')
  || /\.(mp4|avi|mov|mkv|flv|wmv|webm)$/i.test(file?.name || '');

export default function PlateDetection() {
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [status, setStatus] = useState('idle'); // idle | ready | uploading | scanning | done
  const [progress, setProgress] = useState(0);
  const { progress: scanProgress, elapsedSec } = useProcessingProgress(status === 'scanning', status === 'done');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [copiedPlate, setCopiedPlate] = useState('');
  const [zoomImage, setZoomImage] = useState(null);
  const [anprStatus, setAnprStatus] = useState(null);
  const [cameras, setCameras] = useState([]);
  const [location, setLocation] = useState('');
  const [saveToLedger, setSaveToLedger] = useState(true);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    let active = true;
    api.get('/anpr/status')
      .then((response) => active && setAnprStatus(response.data))
      .catch(() => active && setAnprStatus(null));
    api.get('/cameras')
      .then((response) => {
        if (!active) return;
        const list = Array.isArray(response.data) ? response.data : [];
        setCameras(list);
      })
      .catch(() => active && setCameras([]));
    return () => { active = false; };
  }, []);

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const chooseFile = (selected) => {
    if (!selected) return;
    const ext = selected.name.split('.').pop()?.toLowerCase() || '';
    if (!SUPPORTED_EXTENSIONS.includes(ext)) {
      setError('Unsupported file type. Select MP4, AVI, MOV, MKV, FLV, WMV, WebM, JPG, PNG, or WebP.');
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(selected);
    setPreviewUrl(URL.createObjectURL(selected));
    setStatus('ready');
    setProgress(0);
    setResult(null);
    setError('');
  };

  const reset = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(null);
    setPreviewUrl('');
    setStatus('idle');
    setProgress(0);
    setResult(null);
    setError('');
    if (inputRef.current) inputRef.current.value = '';
  };

  const detectPlates = async () => {
    if (!file) return;
    setStatus('uploading');
    setProgress(0);
    setResult(null);
    setError('');
    const form = new FormData();
    form.append('file', file);
    form.append('saveToLedger', String(saveToLedger));
    if (location.trim()) form.append('location', location.trim());
    try {
      const response = await api.post('/anpr/scan', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 0,
        onUploadProgress: (event) => {
          if (event.total) {
            const percent = Math.round((event.loaded / event.total) * 100);
            setProgress(percent);
            if (percent >= 100) setStatus('scanning');
          }
        },
      });
      setResult(response.data);
      setStatus('done');
    } catch (requestError) {
      const offline = !requestError.response;
      setError(
        requestError.response?.data?.error
          || (offline
            ? 'Plate detection service is offline. Confirm the backend is running on port 5001 and retry.'
            : 'Number plate detection failed. Please retry with another video or image.')
      );
      setStatus('ready');
    }
  };

  const copyPlate = async (plate) => {
    try {
      await navigator.clipboard.writeText(plate);
      setCopiedPlate(plate);
      setTimeout(() => setCopiedPlate((current) => (current === plate ? '' : current)), 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts; ignore silently.
    }
  };

  const fileIsVideo = isVideoFile(file);
  const plates = result?.plates || [];
  const validCount = plates.filter((item) => item.validFormat).length;
  const engineReady = Boolean(anprStatus?.dependenciesReady && (anprStatus?.production?.detectorReady || anprStatus?.demo?.weightsReady));

  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-8 max-w-7xl mx-auto font-sans text-slate-100">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-6 sm:px-7 rounded-2xl border border-[#253652] bg-gradient-to-br from-[#111C30] to-[#0B1528] shadow-xl">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[#10B981] shadow-[0_0_8px_rgba(16,185,129,0.8)]" />
            <span className="text-[11px] font-mono font-bold uppercase tracking-widest text-[#06D6E8]">
              ANPR Studio · Number Plate Reader
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#F8FAFC] mt-1.5">
            License Plate Detection
          </h1>
          <p className="text-xs sm:text-sm text-[#94A3B8] mt-1">
            Upload any road video or image to automatically detect, crop, and display every readable number plate.
          </p>
        </div>

        <div className="flex items-center gap-3 px-4 py-3 rounded-xl border border-[#253652] bg-[#070B16]/80 shrink-0">
          <span className={`w-2.5 h-2.5 rounded-full ${engineReady ? 'bg-[#10B981] shadow-[0_0_8px_rgba(16,185,129,0.85)]' : 'bg-[#F59E0B]'}`} />
          <div className="leading-tight">
            <div className="text-xs font-bold text-[#F8FAFC]">ANPR Engine</div>
            <div className="text-[11px] font-mono text-[#94A3B8]">
              {anprStatus ? (engineReady ? 'Plate detector + OCR ready' : 'Check model dependencies') : 'Checking status…'}
            </div>
          </div>
        </div>
      </header>

      {/* Error Alert */}
      {error && (
        <div role="alert" className="p-4 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-200 text-xs flex items-center justify-between gap-4">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} className="text-base font-bold text-rose-300 hover:text-white cursor-pointer">×</button>
        </div>
      )}

      {/* Upload Workspace */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-8 p-6 rounded-2xl border border-[#253652] bg-[#111C30] flex flex-col gap-5">
          <div
            role="button"
            tabIndex={0}
            onClick={() => inputRef.current?.click()}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') inputRef.current?.click();
            }}
            onDragOver={(event) => {
              event.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setIsDragging(false);
              chooseFile(event.dataTransfer.files?.[0]);
            }}
            className={`flex-1 min-h-[290px] rounded-2xl border border-dashed p-7 flex flex-col items-center justify-center text-center transition-all cursor-pointer ${
              file
                ? 'border-[#06D6E8]/70 bg-[#0B1528]'
                : isDragging
                  ? 'border-[#06D6E8] bg-[#06D6E8]/5 shadow-[inset_0_0_40px_rgba(6,214,232,0.08)]'
                  : 'border-slate-600/50 bg-[radial-gradient(circle_at_50%_38%,#111f38_0%,#080f1d_76%)] hover:border-[#06D6E8]/60'
            }`}
          >
            <input
              ref={inputRef}
              type="file"
              accept="video/*,image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(event) => chooseFile(event.target.files?.[0])}
            />
            {file ? (
              <div className="w-full space-y-4" onClick={(event) => event.stopPropagation()}>
                <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-950/80 border border-slate-800">
                  <div className="text-left min-w-0">
                    <div className="text-sm font-bold text-white truncate">{file.name}</div>
                    <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                      {(file.size / (1024 * 1024)).toFixed(2)} MB · {fileIsVideo ? 'VIDEO' : 'IMAGE'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => inputRef.current?.click()}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-200 border border-slate-700 hover:bg-slate-800 cursor-pointer"
                    >
                      Replace
                    </button>
                    <button
                      type="button"
                      onClick={reset}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-300 border border-rose-500/30 hover:bg-rose-500/10 cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                </div>
                {previewUrl && (
                  fileIsVideo ? (
                    <video
                      controls
                      src={previewUrl}
                      className="w-full max-h-[340px] rounded-xl bg-black border border-slate-800"
                    />
                  ) : (
                    <img
                      src={previewUrl}
                      alt="Uploaded source preview"
                      className="w-full max-h-[340px] object-contain rounded-xl bg-black border border-slate-800"
                    />
                  )
                )}
              </div>
            ) : (
              <>
                <div className={`w-20 h-20 rounded-full flex items-center justify-center mb-5 transition-all ${
                  isDragging ? 'bg-[#06D6E8]/20 text-[#06D6E8] ring-4 ring-[#06D6E8]/20' : 'bg-[#1c2536] text-[#4a86f7]'
                }`}>
                  <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="17 8 12 3 7 8" />
                    <line x1="12" y1="3" x2="12" y2="15" />
                  </svg>
                </div>
                <h2 className="text-xl font-bold text-[#F8FAFC]">Drop any traffic video or photo here</h2>
                <p className="text-sm text-[#94A3B8] mt-1.5">or click to browse from your computer</p>
                <div className="flex flex-wrap justify-center gap-2.5 mt-5">
                  <span className="px-3 py-1 rounded-full border border-[#253652] bg-[#0B1528] text-[10px] font-mono text-slate-300 tracking-wider">
                    VIDEO · MP4 · AVI · MOV · MKV · WEBM
                  </span>
                  <span className="px-3 py-1 rounded-full border border-[#253652] bg-[#0B1528] text-[10px] font-mono text-[#06D6E8]/90 tracking-wider">
                    IMAGE · JPG · PNG · WEBP
                  </span>
                </div>
              </>
            )}
          </div>

          {/* Balanced Capability Strip (fills lower space cleanly) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-xl border border-[#253652] bg-[#0B1528]">
              <div className="text-[10px] font-mono uppercase tracking-wider text-[#06D6E8]">YOLO Detector</div>
              <div className="text-sm font-bold text-[#F8FAFC] mt-1">1280px Scan</div>
              <div className="text-[11px] text-[#94A3B8] mt-0.5">Tight plate region cropping</div>
            </div>
            <div className="p-3.5 rounded-xl border border-[#253652] bg-[#0B1528]">
              <div className="text-[10px] font-mono uppercase tracking-wider text-[#398BFF]">EasyOCR Reader</div>
              <div className="text-sm font-bold text-[#F8FAFC] mt-1">Multi-Frame Vote</div>
              <div className="text-[11px] text-[#94A3B8] mt-0.5">Scores confidence per read</div>
            </div>
            <div className="p-3.5 rounded-xl border border-[#253652] bg-[#0B1528]">
              <div className="text-[10px] font-mono uppercase tracking-wider text-[#10B981]">Violation Ledger</div>
              <div className="text-sm font-bold text-[#F8FAFC] mt-1">Auto-Sync</div>
              <div className="text-[11px] text-[#94A3B8] mt-0.5">Saves crop + evidence frame</div>
            </div>
          </div>

          {(status === 'uploading' || status === 'scanning') && (
            <div className="p-4 rounded-xl border border-cyan-500/30 bg-cyan-950/20 space-y-2.5" role="status" aria-live="polite">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-cyan-200">
                  {status === 'uploading'
                    ? 'Uploading media…'
                    : scanProgress < 25
                      ? 'Extracting frames for plate detection…'
                      : scanProgress < 65
                        ? 'Scanning frames & locating license plates…'
                        : scanProgress < 88
                          ? 'Cropping plates & running EasyOCR…'
                          : 'Saving verified plate results to Ledger…'}
                </span>
                <span className="font-mono text-cyan-400 font-bold">
                  {status === 'uploading'
                    ? `${progress}%`
                    : `${Math.round(scanProgress)}% · ${elapsedSec}s`}
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full bg-gradient-to-r from-[#06D6E8] to-[#398BFF] ${
                    status === 'scanning' ? 'progress-shimmer' : 'transition-all duration-300'
                  }`}
                  style={{ width: `${status === 'uploading' ? progress : scanProgress}%` }}
                />
              </div>
              <p className="text-[11px] text-slate-400">
                {status === 'scanning'
                  ? 'High-resolution 4K videos take ~15–25 seconds on CPU. Results with cropped plate images will appear automatically.'
                  : 'Sending file to the local ANPR service.'}
              </p>
            </div>
          )}
        </div>

        {/* Side Action Panel */}
        <aside className="lg:col-span-4 p-6 rounded-2xl border border-[#253652] bg-[#111C30] flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <span className="text-[11px] font-mono font-bold uppercase tracking-widest text-[#06D6E8]">
              Detection Pipeline
            </span>
            <h2 className="text-base font-bold text-[#F8FAFC]">Extract number plate images</h2>
            <ol className="space-y-2.5 text-xs">
              <li className={`flex gap-3 p-3 rounded-xl border ${file ? 'border-[#10B981]/35 bg-[#10B981]/10' : 'border-[#253652] bg-[#0B1528]'}`}>
                <span className="font-mono font-bold text-[#06D6E8]">01</span>
                <div>
                  <div className="font-bold text-slate-100">Upload video or photo</div>
                  <div className="text-[#94A3B8] mt-0.5">Works with any traffic clip or vehicle image.</div>
                </div>
              </li>
              <li className={`flex gap-3 p-3 rounded-xl border ${status === 'scanning' || status === 'done' ? 'border-[#10B981]/35 bg-[#10B981]/10' : 'border-[#253652] bg-[#0B1528]'}`}>
                <span className="font-mono font-bold text-[#06D6E8]">02</span>
                <div>
                  <div className="font-bold text-slate-100">Detect &amp; crop plates</div>
                  <div className="text-[#94A3B8] mt-0.5">YOLO locates plates at 1280px and crops each region.</div>
                </div>
              </li>
              <li className={`flex gap-3 p-3 rounded-xl border ${status === 'done' ? 'border-[#10B981]/35 bg-[#10B981]/10' : 'border-[#253652] bg-[#0B1528]'}`}>
                <span className="font-mono font-bold text-[#06D6E8]">03</span>
                <div>
                  <div className="font-bold text-slate-100">Show crop &amp; OCR result</div>
                  <div className="text-[#94A3B8] mt-0.5">Displays zoomed plate image, frame box, and plate text.</div>
                </div>
              </li>
            </ol>
          </div>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <label htmlFor="plate-location" className="block text-[11px] font-mono uppercase tracking-wider text-[#94A3B8]">
                Camera / Location (optional)
              </label>
              <div className="grid grid-cols-1 gap-2">
                {cameras.length > 0 && (
                  <select
                    aria-label="Select registered camera"
                    value={cameras.some((c) => c.name === location) ? location : ''}
                    onChange={(event) => event.target.value && setLocation(event.target.value)}
                    className="w-full px-3 py-2 rounded-xl text-xs text-slate-200 bg-[#0B1528] border border-[#253652] focus:border-[#06D6E8] focus:outline-none [color-scheme:dark]"
                  >
                    <option value="">Pick registered camera…</option>
                    {cameras.map((cam) => (
                      <option key={cam.id} value={cam.name}>{cam.name}</option>
                    ))}
                  </select>
                )}
                <input
                  id="plate-location"
                  list="plate-camera-list"
                  value={location}
                  onChange={(event) => setLocation(event.target.value)}
                  placeholder="Or type custom location…"
                  className="w-full px-3 py-2 rounded-xl text-xs text-white bg-[#0B1528] border border-[#253652] focus:border-[#06D6E8] focus:outline-none"
                />
              </div>
              <datalist id="plate-camera-list">
                {cameras.map((cam) => (
                  <option key={cam.id} value={cam.name}>{cam.location}</option>
                ))}
              </datalist>
            </div>

            <label className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border border-[#253652] bg-[#0B1528] text-xs text-slate-200 cursor-pointer select-none">
              <span>Auto-save to Violation Ledger</span>
              <input
                type="checkbox"
                checked={saveToLedger}
                onChange={(event) => setSaveToLedger(event.target.checked)}
                className="sr-only"
              />
              <span className={`relative inline-flex h-5 w-9 shrink-0 rounded-full border transition-colors ${
                saveToLedger ? 'bg-[#06D6E8]/25 border-[#06D6E8]' : 'bg-slate-800 border-slate-600'
              }`}>
                <span className={`inline-block h-3.5 w-3.5 rounded-full my-auto transition-transform ${
                  saveToLedger ? 'translate-x-4 bg-[#06D6E8] shadow-[0_0_8px_rgba(6,214,232,0.85)]' : 'translate-x-0.5 bg-slate-400'
                }`} />
              </span>
            </label>

            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="w-full py-2.5 rounded-xl text-xs font-semibold text-slate-200 border border-[#253652] bg-[#0B1528] hover:border-[#06D6E8]/50 hover:text-white transition-colors cursor-pointer"
            >
              Choose video / image
            </button>
            <button
              type="button"
              onClick={detectPlates}
              disabled={!file || status === 'uploading' || status === 'scanning'}
              className="w-full py-3 rounded-xl text-xs font-extrabold border border-[#06D6E8]/45 text-[#070B16] bg-gradient-to-r from-[#06D6E8] to-[#398BFF] hover:brightness-105 shadow-md shadow-[#06D6E8]/20 disabled:bg-none disabled:bg-[#162338] disabled:text-[#64748b] disabled:border-[#253652] disabled:shadow-none disabled:cursor-not-allowed transition-all cursor-pointer"
            >
              {status === 'uploading'
                ? `Uploading (${progress}%)…`
                : status === 'scanning'
                  ? 'Detecting Plates…'
                  : 'Detect Number Plates →'}
            </button>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <Link to="/results" className="text-center py-2 rounded-lg border border-[#253652] bg-[#0B1528] text-[11px] font-semibold text-[#94A3B8] hover:text-[#06D6E8] hover:border-[#06D6E8]/40 transition-colors">
                Detection Results →
              </Link>
              <Link to="/violations" className="text-center py-2 rounded-lg border border-[#253652] bg-[#0B1528] text-[11px] font-semibold text-[#94A3B8] hover:text-[#06D6E8] hover:border-[#06D6E8]/40 transition-colors">
                Violation Ledger →
              </Link>
            </div>

            <p className="text-[11px] text-[#64748b] leading-relaxed">
              OCR results are automated candidates — verify visually against the cropped plate image before enforcement use.
            </p>
          </div>
        </aside>
      </section>

      {/* Results Section */}
      {result && (
        <section className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <span className="text-xs font-mono font-semibold uppercase tracking-wider text-cyan-400">
                Detection Results
              </span>
              <h2 className="text-xl font-extrabold text-white mt-0.5">
                {result.found ? `${result.platesDetected} Number Plate${result.platesDetected === 1 ? '' : 's'} Found` : 'No Readable Plates Detected'}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">{result.message}</p>
              {result.savedToLedgerCount > 0 && (
                <div className="mt-2 inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-[11px] font-mono text-emerald-300">
                  <span>✓ Saved {result.savedToLedgerCount} record{result.savedToLedgerCount === 1 ? '' : 's'} to Violation Ledger</span>
                  <Link to="/violations" className="underline font-bold hover:text-white">Open Ledger →</Link>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono">
              <div className="px-3.5 py-2 rounded-xl border border-slate-800 bg-slate-900/70">
                <div className="text-[10px] text-slate-400 uppercase">Plates</div>
                <div className="text-base font-bold text-cyan-400">{result.platesDetected}</div>
              </div>
              <div className="px-3.5 py-2 rounded-xl border border-slate-800 bg-slate-900/70">
                <div className="text-[10px] text-slate-400 uppercase">Valid Format</div>
                <div className="text-base font-bold text-emerald-400">{validCount}</div>
              </div>
              <div className="px-3.5 py-2 rounded-xl border border-slate-800 bg-slate-900/70">
                <div className="text-[10px] text-slate-400 uppercase">Frames</div>
                <div className="text-base font-bold text-white">{result.framesScanned}</div>
              </div>
              <div className="px-3.5 py-2 rounded-xl border border-slate-800 bg-slate-900/70">
                <div className="text-[10px] text-slate-400 uppercase">Duration</div>
                <div className="text-base font-bold text-slate-200">
                  {result.sourceType === 'video' ? `${Number(result.durationSeconds || 0).toFixed(1)}s` : 'Image'}
                </div>
              </div>
            </div>
          </div>

          {plates.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {plates.map((item) => (
                <article
                  key={`${item.plate}-${item.frameNumber}`}
                  className="rounded-2xl border border-slate-800 bg-slate-900/60 overflow-hidden shadow-xl flex flex-col"
                >
                  {/* Annotated Vehicle Frame Preview */}
                  {item.framePreviewDataUrl && (
                    <button
                      type="button"
                      onClick={() => setZoomImage({ src: item.framePreviewDataUrl, title: `${item.plate} · Frame #${item.frameNumber}` })}
                      className="relative group bg-black border-b border-slate-800 overflow-hidden cursor-zoom-in"
                    >
                      <img
                        src={item.framePreviewDataUrl}
                        alt={`Detected frame for ${item.plate}`}
                        className="w-full h-60 object-contain transition-transform duration-300 group-hover:scale-[1.02]"
                      />
                      <span className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-slate-950/85 border border-cyan-500/40 text-[10px] font-mono font-bold text-cyan-300">
                        {result.sourceType === 'video' ? `${item.timestampSeconds}s · Frame #${item.frameNumber}` : 'Source Frame'}
                      </span>
                      <span className="absolute bottom-3 right-3 px-2 py-1 rounded-md bg-slate-950/80 text-[10px] text-slate-200 opacity-0 group-hover:opacity-100 transition-opacity">
                        Click to expand
                      </span>
                    </button>
                  )}

                  {/* Cropped Plate Image + OCR Details */}
                  <div className="p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                          Detected Plate Number
                        </div>
                        <div className="flex items-center gap-2.5 mt-1">
                          <span className="text-2xl font-black font-mono tracking-wider text-white">
                            {item.plate}
                          </span>
                          <button
                            type="button"
                            onClick={() => copyPlate(item.plate)}
                            className="px-2 py-1 rounded-lg border border-slate-700 bg-slate-950 text-[10px] font-mono text-slate-300 hover:text-cyan-300 hover:border-cyan-500/40 cursor-pointer"
                          >
                            {copiedPlate === item.plate ? 'Copied ✓' : 'Copy'}
                          </button>
                        </div>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-full text-[10px] font-mono font-bold border ${
                          item.validFormat
                            ? 'text-emerald-300 bg-emerald-500/10 border-emerald-500/40'
                            : 'text-amber-300 bg-amber-500/10 border-amber-500/40'
                        }`}
                      >
                        {item.validFormat ? 'Indian Format Valid' : 'Needs Manual Review'}
                      </span>
                    </div>

                    {/* Prominent Zoomed Cropped Plate Image */}
                    {item.cropDataUrl && (
                      <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                        <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 uppercase tracking-wider">
                          <span>Cropped Number Plate Image</span>
                          <span>Raw OCR: {item.rawText || item.plate}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setZoomImage({ src: item.cropDataUrl, title: `Plate crop · ${item.plate}` })}
                          className="w-full flex items-center justify-center rounded-lg bg-black/70 p-2 cursor-zoom-in"
                        >
                          <img
                            src={item.cropDataUrl}
                            alt={`Cropped number plate ${item.plate}`}
                            className="max-h-28 w-auto object-contain rounded border border-cyan-500/30"
                          />
                        </button>
                      </div>
                    )}

                    <div className="grid grid-cols-3 gap-2.5 font-mono text-xs">
                      <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800">
                        <div className="text-[10px] text-slate-400">Confidence</div>
                        <div className="text-sm font-bold text-cyan-300 mt-0.5">
                          {Math.round(Number(item.confidence || 0) * 100)}%
                        </div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800">
                        <div className="text-[10px] text-slate-400">Frame Reads</div>
                        <div className="text-sm font-bold text-white mt-0.5">{item.votes}</div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800">
                        <div className="text-[10px] text-slate-400">Timestamp</div>
                        <div className="text-sm font-bold text-slate-200 mt-0.5">
                          {result.sourceType === 'video' ? `${item.timestampSeconds}s` : 'Image'}
                        </div>
                      </div>
                    </div>
                    {item.violationId && (
                      <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-xs font-mono">
                        <span className="text-emerald-300">✓ Ledger Record #{item.violationId}</span>
                        <Link to={`/violations/${item.violationId}`} className="text-cyan-400 font-bold hover:text-cyan-300">
                          Open Evidence →
                        </Link>
                      </div>
                    )}
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="p-10 rounded-2xl border border-dashed border-slate-700 bg-slate-900/30 text-center space-y-2">
              <div className="text-base font-bold text-slate-200">No readable license plates were found</div>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Try a clearer clip where vehicles are closer to the camera, or upload a zoomed-in photo of the license plate.
              </p>
            </div>
          )}
        </section>
      )}

      {/* Lightbox Zoom Modal */}
      {zoomImage && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setZoomImage(null)}
        >
          <div
            className="max-w-4xl w-full rounded-2xl border border-slate-700 bg-slate-950 overflow-hidden shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800">
              <span className="text-xs font-mono font-bold text-cyan-300">{zoomImage.title}</span>
              <button
                type="button"
                onClick={() => setZoomImage(null)}
                className="px-2.5 py-1 rounded-lg text-xs font-bold text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                Close ×
              </button>
            </div>
            <div className="p-4 bg-black flex items-center justify-center">
              <img src={zoomImage.src} alt={zoomImage.title} className="max-h-[75vh] w-auto object-contain rounded-lg" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
