import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { assetUrl } from '../services/api';
import './UploadVideo.css';

const typeIcon = (type) => (type === 'video' ? '▻' : '▧');

export default function UploadVideo() {
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [state, setState] = useState('idle'); // idle | ready | uploading | processing | complete
  const [progress, setProgress] = useState(0);
  const [processingProgress, setProcessingProgress] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [serviceStatus, setServiceStatus] = useState({ checked: false, online: false });
  const [videoMeta, setVideoMeta] = useState(null);

  const fileType = file?.type?.startsWith('image/') ? 'image' : 'video';

  useEffect(() => {
    let active = true;
    api.get('/yolo11/status')
      .then((res) => {
        if (active) setServiceStatus({ checked: true, online: Boolean(res.data?.modelLoaded) });
      })
      .catch(() => {
        if (active) setServiceStatus({ checked: true, online: false });
      });
    return () => { active = false; };
  }, []);

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  // Smoothly advance the processing progress bar slowly toward 95% until the backend finishes.
  useEffect(() => {
    if (state !== 'processing') {
      if (state === 'complete') setProcessingProgress(100);
      else setProcessingProgress(0);
      setElapsedSec(0);
      return undefined;
    }
    setProcessingProgress(8);
    setElapsedSec(0);
    const barTimer = setInterval(() => {
      setProcessingProgress((prev) => {
        if (prev >= 95) return 95;
        // Decelerate smoothly as it approaches 95% so long videos keep moving without stalling at 100%.
        const remaining = 95 - prev;
        const step = Math.max(0.45, remaining * 0.045);
        return Math.min(95, Number((prev + step).toFixed(1)));
      });
    }, 650);
    const clockTimer = setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);
    return () => {
      clearInterval(barTimer);
      clearInterval(clockTimer);
    };
  }, [state]);

  const choose = (selected) => {
    if (!selected) return;
    const extension = selected.name.split('.').pop()?.toLowerCase();
    if (!['mp4', 'avi', 'mov', 'mkv', 'flv', 'wmv', 'webm', 'jpg', 'jpeg', 'png', 'webp'].includes(extension)) {
      setError('Choose a supported video or image file.');
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(selected);
    setPreviewUrl(URL.createObjectURL(selected));
    setVideoMeta(null);
    setState('ready');
    setProgress(0);
    setResult(null);
    setError('');
  };

  const analyze = async () => {
    if (!file) return;
    if (fileType !== 'video') {
      setError('The current YOLO workflow accepts video files. Please select MP4, AVI, MOV, MKV, FLV, WMV, or WebM.');
      return;
    }
    setState('uploading');
    setError('');
    setProgress(0);
    setProcessingProgress(0);
    const body = new FormData();
    body.append('file', file);
    try {
      const response = await api.post('/yolo11/analyze-video?saveOutput=true', body, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 0,
        onUploadProgress: (event) => {
          if (event.total) {
            const value = Math.round((event.loaded / event.total) * 100);
            setProgress(value);
            if (value === 100) setState('processing');
          }
        },
      });
      const data = response.data;
      setResult({ ...data, outputUrl: assetUrl(data.outputVideoPath) });
      setProgress(100);
      setProcessingProgress(100);
      setState('complete');
    } catch (requestError) {
      const serviceUnavailable = !requestError.response;
      setError(
        requestError.response?.data?.error
          || (serviceUnavailable
            ? 'Analysis service is offline. Start the backend on port 5001, then retry this video.'
            : 'Analysis failed. Please retry the selected video.')
      );
      setState('ready');
    }
  };

  const reset = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(null);
    setPreviewUrl('');
    setVideoMeta(null);
    setResult(null);
    setError('');
    setProgress(0);
    setProcessingProgress(0);
    setState('idle');
    if (inputRef.current) inputRef.current.value = '';
  };

  const download = () => {
    if (!result?.outputUrl) return;
    const link = document.createElement('a');
    link.href = result.outputUrl;
    link.download = `${file ? file.name.replace(/\.[^.]+$/, '') : 'traffic'}_analyzed.mp4`;
    link.click();
  };

  const counts = result?.statistics?.classDistribution || {};
  const step1Done = Boolean(file);
  const step2Done = state === 'complete';
  const step2Active = state === 'uploading' || state === 'processing';
  const step3Done = state === 'complete';

  return (
    <main className="upload-page">
      {/* Header */}
      <header className="upload-head">
        <div>
          <span className="upload-eyebrow">Evidence Intake · Traffic Operations</span>
          <h1>Submit road footage for review</h1>
          <p>Upload a source video to create an annotated, browser-playable analysis package for operator review.</p>
        </div>

        <div className="upload-engine">
          <span className="engine-icon" aria-hidden="true">◈</span>
          <div>
            <strong>YOLO analysis service</strong>
            <small style={serviceStatus.checked && !serviceStatus.online ? { color: '#FDA4AF' } : undefined}>
              <i
                className="engine-dot"
                aria-hidden="true"
                style={serviceStatus.checked && !serviceStatus.online ? { background: '#F43F5E', boxShadow: '0 0 8px rgba(244,63,94,0.8)' } : undefined}
              />
              {!serviceStatus.checked ? 'Checking engine…' : serviceStatus.online ? 'Model online & ready' : 'Service offline'}
            </small>
          </div>
        </div>
      </header>

      {error && (
        <div className="upload-error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} aria-label="Dismiss error">×</button>
        </div>
      )}

      {/* Main Workspace */}
      <section className="upload-workspace">
        <div className="upload-main">
          <div
            className={`drop-zone ${file ? 'has-file' : ''} ${dragActive ? 'drag-active' : ''}`}
            onDragOver={(event) => {
              event.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragActive(false);
              choose(event.dataTransfer.files[0]);
            }}
            onClick={() => inputRef.current?.click()}
          >
            <input
              ref={inputRef}
              type="file"
              accept="video/*,image/*"
              onChange={(event) => choose(event.target.files[0])}
            />

            {file ? (
              <div className="selected-file-wrap" onClick={(event) => event.stopPropagation()}>
                <div className="selected-file">
                  <span className="selected-type-icon">{typeIcon(fileType)}</span>
                  <div className="selected-file-info">
                    <strong>{file.name}</strong>
                    <small>
                      {(file.size / 1024 / 1024).toFixed(2)} MB · {fileType.toUpperCase()}
                      {videoMeta?.width ? ` · ${videoMeta.width}×${videoMeta.height}` : ''}
                      {videoMeta?.duration ? ` · ${videoMeta.duration.toFixed(1)}s` : ''}
                      {' · Ready for analysis'}
                    </small>
                  </div>
                  <div className="selected-file-actions">
                    <button type="button" className="btn-replace" onClick={() => inputRef.current?.click()}>
                      Replace
                    </button>
                    <button type="button" className="btn-remove" onClick={reset}>
                      Remove
                    </button>
                  </div>
                </div>

                {previewUrl && (
                  <div className="source-preview-box">
                    {fileType === 'video' ? (
                      <video
                        controls
                        src={previewUrl}
                        onLoadedMetadata={(e) => {
                          setVideoMeta({
                            width: e.currentTarget.videoWidth,
                            height: e.currentTarget.videoHeight,
                            duration: e.currentTarget.duration,
                          });
                        }}
                      />
                    ) : (
                      <img src={previewUrl} alt="Uploaded source preview" />
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="drop-zone-empty">
                <div className="upload-symbol" aria-hidden="true">
                  <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="17 8 12 3 7 8" />
                    <line x1="12" y1="3" x2="12" y2="15" />
                  </svg>
                </div>
                <h2>{dragActive ? 'Release to load video' : 'Upload Video File'}</h2>
                <p>
                  Drag and drop or click to upload a video file to begin frame
                  <br />
                  extraction and AI analysis.
                </p>
                <div className="drop-zone-pills">
                  <span>MP4 · AVI · MOV · MKV · WEBM</span>
                  <span>AI Processing</span>
                </div>
              </div>
            )}
          </div>

          {(state === 'uploading' || state === 'processing') && (
            <div className="analysis-progress" role="status" aria-live="polite">
              <div className="progress-head">
                <strong>
                  {state === 'uploading'
                    ? 'Uploading source video…'
                    : processingProgress < 25
                      ? 'Extracting video frames…'
                      : processingProgress < 65
                        ? 'YOLO is analysing frames…'
                        : processingProgress < 88
                          ? 'Tracking vehicles & counting detections…'
                          : 'Finalizing H.264 MP4 export…'}
                </strong>
                <span>
                  {state === 'uploading'
                    ? `${progress}%`
                    : `${Math.round(processingProgress)}% · ${elapsedSec}s`}
                </span>
              </div>
              <i>
                <b
                  className={state === 'processing' ? 'is-processing' : ''}
                  style={{ width: `${state === 'uploading' ? progress : processingProgress}%` }}
                />
              </i>
              <p>
                {state === 'uploading'
                  ? 'Sending footage securely to the local analysis engine.'
                  : 'Frame detection, vehicle tracking, and H.264 MP4 export are in progress. This completes automatically once finished.'}
              </p>
            </div>
          )}

          {result && (
            <div className="result-preview">
              <div className="result-heading">
                <div>
                  <span className="upload-eyebrow">Analysis Complete</span>
                  <h2>Annotated output</h2>
                </div>
                <div className="result-actions">
                  <Link to="/detection" className="result-secondary-link">View Results →</Link>
                  <button type="button" onClick={download}>Download MP4 ↓</button>
                </div>
              </div>
              <video controls src={result.outputUrl} />
              <div className="result-metrics">
                <div>
                  <small>Frames processed</small>
                  <strong>{result.metadata?.total_frames || 0}</strong>
                </div>
                <div>
                  <small>Total detections</small>
                  <strong>{result.statistics?.totalDetections || 0}</strong>
                </div>
                <div>
                  <small>Unique vehicles</small>
                  <strong>{result.metadata?.unique_vehicle_count || 0}</strong>
                </div>
                <div>
                  <small>Duration</small>
                  <strong>{Number(result.metadata?.duration_seconds || 0).toFixed(1)}s</strong>
                </div>
              </div>
              {Object.keys(counts).length > 0 && (
                <div className="detection-tags">
                  {Object.entries(counts).map(([name, count]) => (
                    <span key={name}>
                      {name} <b>{count}</b>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Compact Capabilities Strip inside main card (fills lower space cleanly) */}
          <div className="upload-inline-caps">
            <div className="inline-cap cyan">
              <small>Multi-Class AI</small>
              <strong>YOLOv8n</strong>
              <span>Cars, bikes, buses &amp; trucks</span>
            </div>
            <div className="inline-cap emerald">
              <small>Export Format</small>
              <strong>H.264 MP4</strong>
              <span>Browser-ready playback</span>
            </div>
            <div className="inline-cap violet">
              <small>Review Trail</small>
              <strong>Telemetry</strong>
              <span>Counts, duration &amp; classes</span>
            </div>
          </div>
        </div>

        {/* Right Sidebar */}
        <aside className="upload-sidebar">
          <div>
            <span className="upload-eyebrow">Evidence Workflow</span>
            <h2>From source to review</h2>

            <ol className="workflow-stepper">
              <li className={step1Done ? 'done' : 'active'}>
                <b>{step1Done ? '✓' : '01'}</b>
                <div>
                  <strong>Register source footage</strong>
                  <small>Select the road video held on this device.</small>
                </div>
              </li>
              <li className={step2Done ? 'done' : step2Active ? 'active' : step1Done ? 'ready' : ''}>
                <b>{step2Done ? '✓' : '02'}</b>
                <div>
                  <strong>Run model analysis</strong>
                  <small>YOLO evaluates frames against the configured model.</small>
                </div>
              </li>
              <li className={step3Done ? 'done' : ''}>
                <b>{step3Done ? '✓' : '03'}</b>
                <div>
                  <strong>Review annotated output</strong>
                  <small>Inspect the MP4 before any operational decision.</small>
                </div>
              </li>
            </ol>
          </div>

          <div className="upload-sidebar-bottom">
            <div className="upload-actions">
              <button type="button" className="browse-action" onClick={() => inputRef.current?.click()}>
                Select source file
              </button>
              <button
                type="button"
                className="analyse-action"
                disabled={!file || state === 'uploading' || state === 'processing'}
                onClick={analyze}
              >
                {state === 'uploading'
                  ? `Uploading (${progress}%)…`
                  : state === 'processing'
                    ? 'Analysis running…'
                    : 'Run evidence analysis →'}
              </button>
            </div>

            <p className="upload-note">
              Outputs are converted to browser-playable H.264 MP4. Automated results require operator review before enforcement action.
            </p>

            <div className="upload-shortcuts">
              <Link to="/plate-detection">Plate Detection <span>→</span></Link>
              <Link to="/helmet-riding">Helmet &amp; Riding <span>→</span></Link>
              <Link to="/traffic-rules">Speed &amp; Signal <span>→</span></Link>
              <Link to="/heatmap">Traffic Heatmap <span>→</span></Link>
            </div>
          </div>
        </aside>
      </section>
    </main>
  );
}
