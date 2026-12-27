import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { useAuthContext } from '../hooks/useAuthContext';
import './LicensePlateReview.css';

export function LatestLicensePlateReview({ violations = [], loading = false, loadError = '', sourceFile = null }) {
  const latestViolation = violations.reduce(
    (latest, item) => Number(item.id) > Number(latest?.id || 0) ? item : latest,
    null
  );

  return (
    <LicensePlateReview
      violation={latestViolation}
      isLatest
      loading={loading}
      loadError={loadError}
      sourceFile={sourceFile}
    />
  );
}

const isVideoFile = (file) => file?.type?.startsWith('video/')
  || /\.(mp4|avi|mov|mkv|flv|wmv|webm)$/i.test(file?.name || '');

export default function LicensePlateReview({ violation, isLatest = false, loading = false, loadError = '', onViolationUpdate, sourceFile = null }) {
  const { user } = useAuthContext();
  const canReview = ['Admin', 'Operator'].includes(user?.role);
  const [record, setRecord] = useState(violation);
  const [anpr, setAnpr] = useState(null);
  const [statusError, setStatusError] = useState('');
  const [plate, setPlate] = useState(violation?.licensePlate || '');
  const [verified, setVerified] = useState(Boolean(violation?.plateVerified));
  const [savingPlate, setSavingPlate] = useState(false);
  const [ocrFile, setOcrFile] = useState(null);
  const [readingPlate, setReadingPlate] = useState(false);
  const [ocrMessage, setOcrMessage] = useState('');
  const [actionError, setActionError] = useState('');
  const [ocrCropDataUrl, setOcrCropDataUrl] = useState('');
  const [savedCropUrl, setSavedCropUrl] = useState('');
  const currentCropPath = (record || violation)?.plateCropPath || '';
  const cropPreviewUrl = ocrCropDataUrl || savedCropUrl;

  useEffect(() => {
    setRecord(violation);
    setPlate(violation?.licensePlate || '');
    setVerified(Boolean(violation?.plateVerified));
    setOcrFile(null);
    setOcrMessage('');
    setActionError('');
    setOcrCropDataUrl('');
    setSavedCropUrl('');
    // Reset only when switching to a different violation record.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [violation?.id]);

  useEffect(() => {
    let active = true;
    let objectUrl = '';
    if (!currentCropPath || ocrCropDataUrl) {
      return undefined;
    }
    api.get(`/violations/${currentCropPath}`, { baseURL: api.defaults.baseURL.replace(/\/api$/, ''), responseType: 'blob' })
      .then((response) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(response.data);
        setSavedCropUrl(objectUrl);
      })
      .catch(() => {
        // Ignore missing/legacy crop files silently.
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [currentCropPath, ocrCropDataUrl]);

  useEffect(() => {
    let active = true;
    api.get('/anpr/status')
      .then((response) => active && setAnpr(response.data))
      .catch((reason) => {
        if (active) setStatusError(reason.response?.data?.error || 'Unable to load ANPR model status.');
      });
    return () => { active = false; };
  }, []);

  const savePlate = async () => {
    if (!canReview || !record || !plate.trim()) return;
    setSavingPlate(true);
    setActionError('');
    try {
      const response = await api.put(`/anpr/violations/${record.id}/plate`, { licensePlate: plate, verified });
      setRecord(response.data.violation);
      setPlate(response.data.violation.licensePlate || '');
      onViolationUpdate?.(response.data.violation);
    } catch (reason) {
      setActionError(reason.response?.data?.error || 'Unable to save the plate review.');
    } finally {
      setSavingPlate(false);
    }
  };

  const readPlate = async () => {
    const file = ocrFile || sourceFile;
    if (!file || !record || !canReview) return;
    const isVideo = isVideoFile(file);
    setReadingPlate(true);
    setOcrMessage('');
    setActionError('');
    try {
      const form = new FormData();
      form.append('file', file);
      const endpoint = isVideo ? 'read-video' : 'read-image';
      const response = await api.post(`/anpr/violations/${record.id}/${endpoint}`, form, { timeout: 0 });
      if (!response.data.found) {
        const frameSummary = response.data.framesScanned ? ` Scanned ${response.data.framesScanned} video frames.` : '';
        setOcrMessage(`${response.data.message}${frameSummary}`);
        return;
      }
      setRecord(response.data.violation);
      setPlate(response.data.plate || '');
      setVerified(false);
      if (response.data.cropDataUrl) {
        setOcrCropDataUrl(response.data.cropDataUrl);
      }
      onViolationUpdate?.(response.data.violation);
      const frameSummary = response.data.framesScanned
        ? ` Scanned ${response.data.framesScanned} frames; ${response.data.votes} matching reads.`
        : '';
      setOcrMessage(`${response.data.message} ${response.data.validFormat ? 'Indian format matched.' : 'Format needs review.'}${frameSummary}`);
    } catch (reason) {
      const offline = !reason.response;
      setActionError(
        reason.response?.data?.error
          || (offline ? 'ANPR service is offline or the connection dropped. Confirm the backend is running on port 5001 and retry.' : 'Plate OCR could not complete.')
      );
    } finally {
      setReadingPlate(false);
    }
  };

  const currentRecord = record || violation;
  const ocrReady = Boolean(anpr?.demo?.weightsReady && anpr?.dependenciesReady);
  const selectedFile = ocrFile || sourceFile;
  const selectedVideo = isVideoFile(selectedFile);

  return (
    <article className={`plate-review-panel ${isLatest ? 'latest-plate-review-panel' : ''}`}>
      <span className="evidence-kicker">LICENSE PLATE REVIEW</span>
      {loading ? <p>Loading the latest violation…</p> : loadError ? <p role="alert">{loadError}</p> : !currentRecord ? (
        <p>No violation records are available for plate review yet.</p>
      ) : (
        <>
          {isLatest && (
            <div className="plate-review-record">
              <strong>Latest violation · #{currentRecord.id}</strong>
              <span>{currentRecord.type} · {currentRecord.vehicle || 'Unidentified vehicle'}</span>
              <Link to={`/violations/${currentRecord.id}`}>Open evidence record →</Link>
            </div>
          )}
          <h2>{currentRecord.licensePlate || 'Plate pending'}</h2>
          <p>{currentRecord.plateVerified ? 'Operator verified' : 'OCR/manual read requires verification'}</p>
          {currentRecord.plateConfidence != null && <small>Detection confidence: {Math.round(currentRecord.plateConfidence * 100)}%</small>}
          {cropPreviewUrl && (
            <div style={{ margin: '10px 0', padding: '8px', borderRadius: '10px', background: '#020617', border: '1px solid rgba(56,189,248,0.3)', textAlign: 'center' }}>
              <img src={cropPreviewUrl} alt={`Detected plate ${currentRecord.licensePlate || ''}`} style={{ maxHeight: '96px', maxWidth: '100%', objectFit: 'contain', borderRadius: '6px' }} />
            </div>
          )}
          {canReview ? (
            <div className="plate-editor">
              <label className="ocr-upload">
                Read from evidence image or video
                <input
                  type="file"
                  accept="image/jpeg,image/png,video/*"
                  onChange={(event) => {
                    setOcrFile(event.target.files?.[0] || null);
                    setOcrMessage('');
                    setActionError('');
                  }}
                />
              </label>
              <small className="ocr-help">
                {ocrFile
                  ? `Selected ${isVideoFile(ocrFile) ? 'video' : 'image'}: ${ocrFile.name}`
                  : sourceFile
                    ? `Using uploaded ${selectedVideo ? 'video' : 'image'}: ${sourceFile.name}`
                    : 'Choose a JPG/PNG image or video (MP4, AVI, MOV, MKV, FLV, WMV, WebM) to run OCR.'}
              </small>
              <button className="secondary-action" type="button" onClick={readPlate} disabled={readingPlate || !selectedFile || !ocrReady}>
                {readingPlate ? (selectedVideo ? 'Scanning video frames…' : 'Reading plate…') : selectedVideo ? 'Run video plate OCR' : 'Run research OCR'}
              </button>
              {ocrMessage && <small className="ocr-message" role="status">{ocrMessage}</small>}
              <input value={plate} onChange={(event) => setPlate(event.target.value.toUpperCase())} placeholder="TN09AB1234" />
              <label>
                <input type="checkbox" checked={verified} onChange={(event) => setVerified(event.target.checked)} />
                Mark operator verified
              </label>
              <button type="button" onClick={savePlate} disabled={savingPlate || !plate.trim()}>
                {savingPlate ? 'Saving…' : 'Save plate review'}
              </button>
              {actionError && <small className="plate-action-error" role="alert">{actionError}</small>}
            </div>
          ) : <div className="plate-readonly">Viewer access: plate review is read-only.</div>}
          <div className="anpr-mode">
            <strong>Research demo</strong>
            <span>{anpr?.demo?.weightsReady ? anpr.dependenciesReady ? 'Local research weights ready' : 'OCR runtime dependencies missing' : 'Weights not installed'}</span>
            <small>{anpr?.demo?.licenseNotice || statusError || 'Checking model status…'}</small>
            <strong>Production path</strong>
            <span>{anpr?.production?.mode || 'Licensed model + operator verification'}</span>
          </div>
        </>
      )}
    </article>
  );
}
