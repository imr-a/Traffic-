import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import './LiveCamera.css';

const formatDuration = (seconds) => {
  const mins = String(Math.floor(seconds / 60)).padStart(2, '0');
  const secs = String(seconds % 60).padStart(2, '0');
  return `${mins}:${secs}`;
};

export default function LiveCamera() {
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  const [cameras, setCameras] = useState([]);
  const [selectedCamId, setSelectedCamId] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [mirrored, setMirrored] = useState(false);
  const stageRef = useRef(null);
  const [status, setStatus] = useState('Standby · camera is not connected');
  const [error, setError] = useState('');
  const [capturedFrames, setCapturedFrames] = useState([]);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [scanningId, setScanningId] = useState(null);

  useEffect(() => {
    let active = true;
    api.get('/cameras')
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res.data) ? res.data : [];
        setCameras(list);
        if (list.length) setSelectedCamId(String(list[0].id));
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!isStreaming) {
      setElapsedSeconds(0);
      return undefined;
    }
    const timer = setInterval(() => setElapsedSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [isStreaming]);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setIsStreaming(false);
    setStatus('Standby · camera is not connected');
  };

  const startCamera = async () => {
    setError('');
    stopCamera();
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Camera access is not supported here. Use a modern browser on localhost or HTTPS.');
      return;
    }
    setIsConnecting(true);
    setStatus('Connecting · requesting live camera feed…');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      videoRef.current.srcObject = stream;
      await videoRef.current.play();
      setIsStreaming(true);
      setStatus('Live · device stream is active');
    } catch (cameraError) {
      setError(
        cameraError.name === 'NotAllowedError'
          ? 'Camera permission was denied. Allow camera access in the browser, then start again.'
          : `Unable to start camera: ${cameraError.message}`
      );
      setStatus('Error · unable to connect camera feed');
    } finally {
      setIsConnecting(false);
    }
  };

  const capture = () => {
    if (!videoRef.current?.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = videoRef.current.videoWidth;
    canvas.height = videoRef.current.videoHeight;
    canvas.getContext('2d').drawImage(videoRef.current, 0, 0);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
    const id = Date.now();
    const capturedAt = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setCapturedFrames((prev) => [{ id, dataUrl, capturedAt, ocrResult: null, ocrError: '' }, ...prev].slice(0, 8));
    setStatus('Evidence frame captured and added to gallery');
  };

  const downloadFrame = (frame) => {
    const link = document.createElement('a');
    link.download = `traffic_capture_${frame.id}.jpg`;
    link.href = frame.dataUrl;
    link.click();
  };

  const removeFrame = (id) => setCapturedFrames((prev) => prev.filter((item) => item.id !== id));

  const runPlateOcr = async (frame) => {
    setScanningId(frame.id);
    setCapturedFrames((prev) => prev.map((f) => (f.id === frame.id ? { ...f, ocrError: '' } : f)));
    try {
      const blob = await (await fetch(frame.dataUrl)).blob();
      const form = new FormData();
      form.append('file', blob, `live_frame_${frame.id}.jpg`);
      form.append('saveToLedger', 'true');
      const selectedCam = cameras.find((c) => String(c.id) === selectedCamId);
      if (selectedCam?.name) form.append('location', selectedCam.name);
      const res = await api.post('/anpr/scan', form, { timeout: 0 });
      const plate = res.data?.plates?.[0]?.plate || '';
      const violationId = res.data?.plates?.[0]?.violationId || null;
      setCapturedFrames((prev) => prev.map((f) => (
        f.id === frame.id
          ? { ...f, ocrResult: plate ? { plate, violationId } : { plate: '', message: 'No plate found' } }
          : f
      )));
    } catch (err) {
      setCapturedFrames((prev) => prev.map((f) => (
        f.id === frame.id ? { ...f, ocrError: err.response?.data?.error || 'OCR scan failed.' } : f
      )));
    } finally {
      setScanningId(null);
    }
  };

  useEffect(() => {
    const onKey = (event) => {
      if (event.key.toLowerCase() === 'c' && isStreaming && document.activeElement?.tagName !== 'INPUT') {
        event.preventDefault();
        if (!videoRef.current?.videoWidth) return;
        const canvas = document.createElement('canvas');
        canvas.width = videoRef.current.videoWidth;
        canvas.height = videoRef.current.videoHeight;
        canvas.getContext('2d').drawImage(videoRef.current, 0, 0);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
        const id = Date.now();
        const capturedAt = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        setCapturedFrames((prev) => [{ id, dataUrl, capturedAt, ocrResult: null, ocrError: '' }, ...prev].slice(0, 8));
        setStatus('Evidence frame captured via shortcut (C)');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isStreaming]);

  const toggleFullscreen = () => {
    if (!stageRef.current) return;
    if (document.fullscreenElement) {
      document.exitFullscreen?.();
    } else {
      stageRef.current.requestFullscreen?.();
    }
  };

  useEffect(() => () => stopCamera(), []);

  const selectedCam = cameras.find((c) => String(c.id) === selectedCamId) || cameras[0] || null;
  const camIndex = Math.max(0, cameras.findIndex((c) => String(c.id) === selectedCamId));
  const camCode = selectedCam ? `CAM-${String(camIndex + 1).padStart(2, '0')}` : 'CAM-01';
  const onlineCount = cameras.filter((c) => String(c.status).toLowerCase() === 'online').length;
  const availPct = cameras.length ? Math.round((onlineCount / cameras.length) * 100) : 0;

  return (
    <main className="live-camera-page">
      {/* Hero */}
      <header className="live-camera-head">
        <div>
          <span className="lc-eyebrow">
            <i className={`lc-pulse ${isStreaming ? 'is-live' : ''}`} aria-hidden="true" />
            TRAFFIC OPERATIONS · LIVE DESK
          </span>
          <h1>Junction monitoring console</h1>
          <p>Bring a local camera online, capture evidence frames, and run instant license plate OCR into the ledger.</p>
        </div>

        <div className={`lc-hero-state ${isStreaming ? 'online' : ''}`}>
          <span className={`feed-dot ${isStreaming ? 'online' : 'offline'}`} />
          <div>
            <strong>{isStreaming ? 'Live feed active' : 'Camera awaiting connection'}</strong>
            <small>{isStreaming ? `Streaming · REC ${formatDuration(elapsedSeconds)}` : 'No active local stream'}</small>
          </div>
        </div>
      </header>

      {/* Top-Accented KPI Context Strip */}
      <section className="operations-strip" aria-label="Operational context">
        <article className="lc-kpi cyan">
          <div className="lc-kpi-head">
            <span>Active site</span>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#06D6E8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
              <circle cx="12" cy="10" r="3" />
            </svg>
          </div>
          {cameras.length > 0 ? (
            <select
              className="site-select"
              value={selectedCamId}
              onChange={(event) => setSelectedCamId(event.target.value)}
              aria-label="Select camera site"
            >
              {cameras.map((cam) => (
                <option key={cam.id} value={String(cam.id)}>{cam.name}</option>
              ))}
            </select>
          ) : (
            <strong>Local Desk</strong>
          )}
          <small>{selectedCam?.location || 'Browser camera preview'}</small>
        </article>

        <article className="lc-kpi emerald">
          <div className="lc-kpi-head">
            <span>Network health</span>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#10B981" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M5 12.55a11 11 0 0 1 14.08 0" />
              <path d="M1.42 9a16 16 0 0 1 21.16 0" />
              <path d="M8.53 16.11a6 6 0 0 1 6.95 0" />
              <line x1="12" y1="20" x2="12.01" y2="20" />
            </svg>
          </div>
          <strong>{onlineCount}/{cameras.length} Online</strong>
          <div className="lc-kpi-meter" aria-label={`${availPct}% network availability`}>
            <span style={{ width: `${availPct}%` }} />
          </div>
          <small>{cameras.length ? `${availPct}% feeds reporting` : 'No registered cameras yet'}</small>
        </article>

        <article className="lc-kpi amber">
          <div className="lc-kpi-head">
            <span>Captured frames</span>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#F59E0B" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
              <circle cx="12" cy="13" r="3" />
            </svg>
          </div>
          <strong>{capturedFrames.length}</strong>
          <small>{capturedFrames.length ? 'Ready for OCR or download' : 'Capture during active session'}</small>
        </article>

        <article className="lc-kpi violet">
          <div className="lc-kpi-head">
            <span>Session timer</span>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#A78BFA" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v5l3 2" />
            </svg>
          </div>
          <strong className="mono-time">{formatDuration(elapsedSeconds)}</strong>
          <small>{isStreaming ? 'Active monitoring duration' : 'Standby'}</small>
        </article>
      </section>

      {/* Main Console Workspace */}
      <section className="camera-workspace">
        <div className="camera-stage" ref={stageRef}>
          <div className="stage-toolbar">
            <span className="stage-id">
              <i className={isStreaming ? 'live-light' : ''} />
              {isStreaming ? `${camCode} · LIVE LOCAL FEED` : `${camCode} · SOURCE OFFLINE`}
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className="stage-meta">
                {isStreaming ? `REC ${formatDuration(elapsedSeconds)}` : (selectedCam?.name || 'STANDBY')}
              </span>
              {isStreaming && (
                <button type="button" onClick={() => setMirrored((m) => !m)} className="stage-tool-btn">
                  {mirrored ? 'Unmirror' : 'Mirror'}
                </button>
              )}
              <button type="button" onClick={toggleFullscreen} className="stage-tool-btn" aria-label="Toggle fullscreen">
                ⛶
              </button>
            </div>
          </div>

          <video
            ref={videoRef}
            muted
            playsInline
            className={isStreaming ? 'stream-visible' : ''}
            style={mirrored ? { transform: 'scaleX(-1)' } : undefined}
          />

          {isStreaming && (
            <div className="live-feed-overlay">
              <span>LOCAL PREVIEW</span>
              <span>{selectedCam?.resolution || 'HD STREAM'}</span>
              <span>READY TO CAPTURE</span>
            </div>
          )}

          {!isStreaming && (
            <div className="camera-source-empty">
              <button
                type="button"
                className="standby-hud standby-hud-btn"
                onClick={startCamera}
                disabled={isConnecting}
                aria-label="Connect local camera"
                title="Click to connect local camera"
              >
                <div className={`standby-ring ring-a ${isConnecting ? 'animate-spin' : ''}`} />
                <div className="standby-ring ring-b" />
                <span className="standby-core">{isConnecting ? '↻' : error ? '!' : '◉'}</span>
              </button>
              <span className="source-kicker" style={error ? { color: '#F43F5E' } : isConnecting ? { color: '#06D6E8' } : undefined}>
                {isConnecting ? 'Connecting Live Feed…' : error ? 'Connection Failed' : 'Camera Source Unavailable'}
              </span>
              <h2>
                {isConnecting
                  ? 'Requesting camera stream…'
                  : error
                    ? 'Could not open camera feed'
                    : 'Start with a live roadside view'}
              </h2>
              <p>
                {error
                  ? error
                  : 'Connect your device camera to stream live footage here, capture frames, and send snapshots directly to Plate Detection.'}
              </p>
              <div className="standby-actions">
                <button type="button" className="standby-primary" disabled={isConnecting} onClick={startCamera}>
                  {isConnecting ? 'Connecting…' : error ? 'Retry connection →' : 'Connect local camera →'}
                </button>
                <Link to="/upload" className="standby-secondary">Upload video instead</Link>
              </div>
            </div>
          )}

          <div className="stage-corners" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </div>
        </div>

        {/* Operator Controls Sidebar */}
        <aside className="camera-control-panel">
          <div>
            <div className="control-title">
              <span className="lc-eyebrow">Operator Controls</span>
              <h2>Feed session</h2>
            </div>

            <div className={`control-status ${isStreaming ? 'online' : ''}`}>
              <span className={`feed-dot ${isStreaming ? 'online' : 'offline'}`} />
              <div>
                <strong>{status}</strong>
                <small>{isStreaming ? 'Preview active inside this browser tab.' : 'Connect a camera before collecting evidence.'}</small>
              </div>
            </div>

            {error && <div className="camera-error" role="alert">{error}</div>}

            <div className="camera-actions">
              <button type="button" className="camera-start" onClick={startCamera} disabled={isStreaming}>
                Start local camera
              </button>
              <button type="button" className="camera-stop" onClick={stopCamera} disabled={!isStreaming}>
                End feed session
              </button>
              <button type="button" className="camera-capture" onClick={capture} disabled={!isStreaming}>
                Capture evidence frame
              </button>
            </div>
          </div>

          <div className="control-bottom">
            <div className="session-meta">
              <div>
                <small>Source</small>
                <strong>{isStreaming ? 'Device camera' : 'Offline'}</strong>
              </div>
              <div>
                <small>Frames</small>
                <strong>{capturedFrames.length}</strong>
              </div>
              <div>
                <small>Duration</small>
                <strong>{formatDuration(elapsedSeconds)}</strong>
              </div>
              <div>
                <small>Resolution</small>
                <strong>{selectedCam?.resolution || 'Auto'}</strong>
              </div>
            </div>

            <div className="lc-shortcuts">
              <Link to="/plate-detection">Plate OCR <span>→</span></Link>
              <Link to="/helmet-riding">Helmet AI <span>→</span></Link>
              <Link to="/traffic-rules">Speed/Signal <span>→</span></Link>
              <Link to="/upload">Analyse Video <span>→</span></Link>
            </div>
          </div>
        </aside>
      </section>

      {/* Captured Evidence Strip */}
      <section className="captured-gallery">
        <header>
          <div>
            <span className="lc-eyebrow">Session Captures</span>
            <h2>Captured evidence frames ({capturedFrames.length})</h2>
          </div>
          {capturedFrames.length > 0 && (
            <button type="button" className="clear-gallery-btn" onClick={() => setCapturedFrames([])}>
              Clear gallery
            </button>
          )}
        </header>

        {capturedFrames.length === 0 ? (
          <p className="captured-empty-hint">
            No frames captured yet. Start the local camera and press <strong>Capture evidence frame</strong> (or key <code>C</code>) to collect snapshots for instant Plate OCR.
          </p>
        ) : (
          <div className="captured-grid">
            {capturedFrames.map((frame) => (
              <article key={frame.id} className="captured-card">
                <img src={frame.dataUrl} alt={`Captured frame at ${frame.capturedAt}`} />
                <div className="captured-body">
                  <div className="captured-meta">
                    <span>{frame.capturedAt}</span>
                    {frame.ocrResult?.plate && (
                      <strong className="ocr-found-pill">{frame.ocrResult.plate}</strong>
                    )}
                  </div>
                  {frame.ocrResult && !frame.ocrResult.plate && (
                    <small className="ocr-none">{frame.ocrResult.message}</small>
                  )}
                  {frame.ocrError && <small className="ocr-err">{frame.ocrError}</small>}
                  <div className="captured-actions">
                    <button
                      type="button"
                      className="btn-ocr-frame"
                      disabled={scanningId === frame.id}
                      onClick={() => runPlateOcr(frame)}
                    >
                      {scanningId === frame.id ? 'Scanning…' : 'Plate OCR'}
                    </button>
                    <button type="button" className="btn-dl-frame" onClick={() => downloadFrame(frame)}>
                      Save
                    </button>
                    <button type="button" className="btn-rm-frame" onClick={() => removeFrame(frame.id)} aria-label="Remove frame">
                      ×
                    </button>
                  </div>
                  {frame.ocrResult?.violationId && (
                    <Link to={`/violations/${frame.ocrResult.violationId}`} className="ocr-ledger-link">
                      Saved to Ledger #{frame.ocrResult.violationId} →
                    </Link>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
