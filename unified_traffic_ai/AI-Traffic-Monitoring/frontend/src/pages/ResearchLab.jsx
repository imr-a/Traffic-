import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../services/api';
import { useAuthContext } from '../hooks/useAuthContext';
import './TrafficRules.css';
import './ResearchLab.css';

const IconShieldTab = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    <path d="m9 12 2 2 4-4" />
  </svg>
);

const IconTrendTab = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m22 7-8.5 8.5-5-5L2 17" />
    <path d="M16 7h6v6" />
  </svg>
);

const IconCloudTab = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z" />
  </svg>
);

const IconBenchTab = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 3v18h18" />
    <path d="M18 17V9M13 17V5M8 17v-3" />
  </svg>
);

const TABS = [
  { id: 'reliability', label: 'A · Reliability Engine', icon: <IconShieldTab /> },
  { id: 'forecast', label: 'B · Traffic Forecasting', icon: <IconTrendTab /> },
  { id: 'weather', label: 'C · Weather Robustness', icon: <IconCloudTab /> },
  { id: 'benchmarks', label: 'D · Research Benchmarks', icon: <IconBenchTab /> },
];

const RELIABILITY_PRESETS = [
  { id: 'lenient', label: 'Lenient', conf: 0.2, votes: 1, temp: 1.0 },
  { id: 'default', label: 'Default', conf: 0.35, votes: 1, temp: 1.15 },
  { id: 'strict', label: 'Strict', conf: 0.55, votes: 2, temp: 1.35 },
];

const levelBadge = (level) => {
  if (level === 'CRITICAL') return 'red';
  if (level === 'HIGH') return 'wrong';
  return 'speed';
};

const rangeBg = (val, min, max) => {
  const pct = Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100));
  return `linear-gradient(90deg, #06D6E8 0%, #398BFF ${pct}%, #1e293b ${pct}%, #1e293b 100%)`;
};

export default function ResearchLab() {
  const { user } = useAuthContext();
  const canOperate = ['Admin', 'Operator'].includes(user?.role);

  const [tab, setTab] = useState('reliability');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  // A. Reliability state
  const [minConf, setMinConf] = useState(0.35);
  const [minVotes, setMinVotes] = useState(1);
  const [temperature, setTemperature] = useState(1.15);
  const [relBusy, setRelBusy] = useState(false);
  const [reliabilityData, setReliabilityData] = useState(null);

  // B. Forecast state
  const [horizon, setHorizon] = useState(8);
  const [forecastData, setForecastData] = useState(null);

  // C. Weather state
  const weatherFileRef = useRef(null);
  const [weatherFile, setWeatherFile] = useState(null);
  const [weatherConf, setWeatherConf] = useState(0.25);
  const [weatherBusy, setWeatherBusy] = useState(false);
  const [weatherResult, setWeatherResult] = useState(null);

  // D. Benchmarks state
  const [benchmarkData, setBenchmarkData] = useState(null);
  const [latencyData, setLatencyData] = useState(null);
  const [benchBusy, setBenchBusy] = useState(false);
  const [ocrText, setOcrText] = useState('TN01AB1234,TN01AB1234\nTN58XY9090,TN58XY9080');
  const [speedText, setSpeedText] = useState('42,40\n58,60\n71,68');
  const [trackText, setTrackText] = useState('1,1,1\n2,1,1\n3,2,2\n4,2,2');
  const [cloudForm, setCloudForm] = useState({ gpuName: '', modelName: 'yolov8n.pt', gpuLatencyMs: '', gpuFps: '', e2eLatencyMs: '', notes: '' });

  const loadReliability = useCallback(async (c = minConf, v = minVotes, t = temperature) => {
    setError('');
    setRelBusy(true);
    try {
      const res = await api.post('/research/reliability', {
        minConfidence: c,
        minVotes: v,
        temperature: t,
      });
      setReliabilityData(res.data);
    } catch {
      setError('Unable to load Reliability Engine diagnostics.');
    } finally {
      setRelBusy(false);
    }
  }, [minConf, minVotes, temperature]);

  const loadForecast = useCallback(async (h = horizon) => {
    setError('');
    try {
      const res = await api.get('/research/forecast', { params: { horizon: h } });
      setForecastData(res.data);
    } catch {
      setError('Unable to load Traffic Forecasting data.');
    }
  }, [horizon]);

  const loadBenchmarks = useCallback(async () => {
    setError('');
    try {
      const res = await api.get('/research/benchmarks');
      setBenchmarkData(res.data);
    } catch {
      setError('Unable to load Research Benchmark metrics.');
    }
  }, []);

  useEffect(() => {
    if (tab === 'reliability' && !reliabilityData) loadReliability();
    if (tab === 'forecast' && !forecastData) loadForecast();
    if (tab === 'benchmarks' && !benchmarkData) loadBenchmarks();
  }, [tab, reliabilityData, forecastData, benchmarkData, loadReliability, loadForecast, loadBenchmarks]);

  const applyPreset = (preset) => {
    setMinConf(preset.conf);
    setMinVotes(preset.votes);
    setTemperature(preset.temp);
    loadReliability(preset.conf, preset.votes, preset.temp);
  };

  const pushForecastAlerts = async () => {
    if (!canOperate) return;
    setMessage('');
    setError('');
    try {
      const res = await api.post('/research/forecast/push-alerts', { horizon });
      setMessage(`Sent ${res.data.createdAlerts} congestion alert(s) to Alert Center.`);
    } catch {
      setError('Failed to push forecast alerts.');
    }
  };

  const runWeatherTest = async () => {
    if (!weatherFile || !canOperate) return;
    setWeatherBusy(true);
    setWeatherResult(null);
    setError('');
    const form = new FormData();
    form.append('file', weatherFile);
    form.append('confidence', String(weatherConf));
    try {
      const res = await api.post('/research/weather-test', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 60000,
      });
      setWeatherResult(res.data);
    } catch (err) {
      setError(err.response?.data?.error || 'Weather robustness test failed.');
    } finally {
      setWeatherBusy(false);
    }
  };

  const runLatency = async () => {
    if (!canOperate) return;
    setBenchBusy(true);
    setError('');
    try {
      const res = await api.post('/research/benchmarks/run-latency', { runs: 2 }, { timeout: 90000 });
      setLatencyData(res.data);
      await loadBenchmarks();
    } catch (err) {
      setError(err.response?.data?.error || 'Latency benchmark failed.');
    } finally {
      setBenchBusy(false);
    }
  };

  const submitOcrEval = async () => {
    const pairs = ocrText.split('\n').map((line) => line.split(',')).filter((p) => p.length >= 2)
      .map(([predicted, groundTruth]) => ({ predicted: predicted.trim(), groundTruth: groundTruth.trim() }));
    try {
      const res = await api.post('/research/benchmarks/evaluate-ocr', { pairs });
      setMessage(`OCR exact accuracy updated: ${res.data.exactPlateAccuracyPct}% (${res.data.samples} pairs, CER ${res.data.characterErrorRatePct}%).`);
      await loadBenchmarks();
    } catch (err) {
      setError(err.response?.data?.error || 'Invalid OCR pairs.');
    }
  };

  const submitSpeedEval = async () => {
    const pairs = speedText.split('\n').map((line) => line.split(',')).filter((p) => p.length >= 2)
      .map(([measured, groundTruth]) => ({ measured: Number(measured.trim()), groundTruth: Number(groundTruth.trim()) }));
    try {
      const res = await api.post('/research/benchmarks/evaluate-speed', { pairs });
      setMessage(`Speed MAE updated: ${res.data.maeKmh} km/h (RMSE ${res.data.rmseKmh} km/h, ${res.data.samples} pairs).`);
      await loadBenchmarks();
    } catch (err) {
      setError(err.response?.data?.error || 'Invalid speed pairs.');
    }
  };

  const submitTrackingEval = async () => {
    const rows = trackText.split('\n').map((line) => line.split(',')).filter((p) => p.length >= 3)
      .map(([frame, gtId, predId]) => ({ frame: frame.trim(), gtId: gtId.trim(), predId: predId.trim() }));
    try {
      const res = await api.post('/research/benchmarks/evaluate-tracking', { rows });
      setMessage(`Tracking evaluated: HOTA ${res.data.hota}%, IDF1 ${res.data.idf1}% (${res.data.samples} matches).`);
      await loadBenchmarks();
    } catch (err) {
      setError(err.response?.data?.error || 'Invalid tracking rows.');
    }
  };

  const saveCloudGpu = async () => {
    try {
      const res = await api.post('/research/benchmarks/cloud-gpu', {
        ...cloudForm,
        gpuLatencyMs: Number(cloudForm.gpuLatencyMs),
        gpuFps: Number(cloudForm.gpuFps),
        e2eLatencyMs: cloudForm.e2eLatencyMs ? Number(cloudForm.e2eLatencyMs) : null,
      });
      setMessage(`Saved separate Cloud GPU benchmark: ${res.data.gpuName} (${res.data.gpuFps} FPS).`);
      await loadBenchmarks();
    } catch (err) {
      setError(err.response?.data?.error || 'Could not save Cloud GPU benchmark.');
    }
  };

  const relSummary = reliabilityData?.summary || {};
  const fcSummary = forecastData?.summary || {};
  const totalEval = relSummary.totalEvaluated ?? 0;
  const acceptedPct = totalEval > 0 ? Math.round(((relSummary.acceptedCount ?? 0) / totalEval) * 1000) / 10 : 0;
  const suppressionPct = relSummary.suppressionRatePct ?? 0;
  const confShift = Number(((relSummary.avgCalibratedConfidencePct ?? 0) - (relSummary.avgRawConfidencePct ?? 0)).toFixed(1));
  const isDefaultRel = Math.abs(minConf - 0.35) < 0.001 && minVotes === 1 && Math.abs(temperature - 1.15) < 0.001;

  const maxForecastLoad = Math.max(1, ...(forecastData?.forecast || []).map((f) => f.upperBound || f.predictedLoad || 0));
  const maxBinCount = Math.max(1, ...(reliabilityData?.calibrationCurve || []).flatMap((b) => [b.rawCount, b.calibratedCount]));
  const detMetrics = benchmarkData?.detectionMetrics;
  const ocrMetrics = benchmarkData?.ocrMetrics || {};
  const trackMetrics = benchmarkData?.trackingMetrics || {};
  const speedMetrics = benchmarkData?.speedMetrics || {};
  const fpMetrics = benchmarkData?.falsePositiveMetrics || {};
  const localGpuInfo = benchmarkData?.hardware?.localGpu || {};
  const cpuBench = latencyData?.cpuBenchmark || benchmarkData?.cpuBenchmark;
  const cloudGpuBench = benchmarkData?.cloudGpuBenchmark;
  const primaryCpuRow = cpuBench?.results?.find((r) => r.id === 'yolov8n') || cpuBench?.results?.[0];

  return (
    <div className="tr-page">
      <header className="tr-hero">
        <div>
          <span className="tr-eyebrow">
            <span className="tr-eyebrow-dot" />
            Advanced AI Lab · Zero Synthetic Data
          </span>
          <h1>Reliability, Forecasting &amp; Research Benchmarks</h1>
          <p>
            Calibrate model confidence and suppress false positives, forecast upcoming traffic congestion from
            real historical timestamps, stress-test YOLOv8n across Day/Night/Rain/Fog, and inspect real training metrics.
          </p>
        </div>
        <div className="tr-engine-badges">
          <span className="tr-engine-pill is-ready rl-hero-pill">
            <i className="rl-pill-dot emerald" aria-hidden="true" />
            Real DB + Weights{totalEval > 0 ? ` · ${totalEval}` : ''}
          </span>
          <span className="tr-engine-pill rl-hero-pill">
            <i className="rl-pill-dot cyan" aria-hidden="true" />
            Live CPU Telemetry
          </span>
        </div>
      </header>

      {/* Segmented Module Tabs */}
      <div className="rl-tab-bar" role="tablist" aria-label="Research Lab Modules">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={`rl-tab ${tab === t.id ? 'is-active' : ''}`}
            onClick={() => { setTab(t.id); setMessage(''); setError(''); }}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {error && (
        <div role="alert" className="tr-error">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')}>×</button>
        </div>
      )}
      {message && (
        <div className="tr-progress" style={{ marginBottom: 18, color: '#a7f3d0', borderColor: 'rgba(16,185,129,0.4)', background: 'rgba(16,185,129,0.12)' }}>
          {message}
        </div>
      )}

      {/* ================= A. RELIABILITY ENGINE ================= */}
      {tab === 'reliability' && (
        <>
          <section className="tr-kpi-row">
            <article className="tr-kpi" style={{ '--kpi-accent': '#06D6E8' }}>
              <div className="tr-kpi-label">Evaluated Records</div>
              <div className="tr-kpi-val rl-nowrap">{totalEval}</div>
              <div className="tr-kpi-sub">{relSummary.scoredRecordsCount ?? 0} with conf score</div>
            </article>

            <article className="tr-kpi" style={{ '--kpi-accent': '#10B981' }}>
              <div className="tr-kpi-label">Accepted</div>
              <div className="tr-kpi-val rl-nowrap" style={{ color: '#6ee7b7' }}>{relSummary.acceptedCount ?? 0}</div>
              <div className="rl-kpi-meter" aria-label={`${acceptedPct}% accepted`}>
                <span className="emerald" style={{ width: `${acceptedPct}%` }} />
              </div>
              <div className="tr-kpi-sub">{acceptedPct}% passed all gates</div>
            </article>

            <article className="tr-kpi" style={{ '--kpi-accent': '#F43F5E' }}>
              <div className="tr-kpi-label">Suppressed FP</div>
              <div className="tr-kpi-val rl-nowrap" style={{ color: '#fda4af' }}>{relSummary.suppressedCount ?? 0}</div>
              <div className="rl-kpi-meter" aria-label={`${suppressionPct}% suppressed`}>
                <span className="rose" style={{ width: `${suppressionPct}%` }} />
              </div>
              <div className="tr-kpi-sub">{suppressionPct}% filtered</div>
            </article>

            <article className="tr-kpi" style={{ '--kpi-accent': '#F59E0B' }}>
              <div className="tr-kpi-label">Raw vs Calibrated</div>
              <div className="tr-kpi-val rl-shift-line" style={{ fontSize: '1.15rem', color: '#fcd34d' }}>
                <span className="rl-nowrap">{relSummary.avgRawConfidencePct ?? 0}% → {relSummary.avgCalibratedConfidencePct ?? 0}%</span>
                <span className={`rl-delta-pill ${confShift > 0 ? 'pos' : confShift < 0 ? 'neg' : 'flat'}`}>
                  {confShift > 0 ? `+${confShift}` : confShift}%
                </span>
              </div>
              <div className="tr-kpi-sub">Temp scaling T={temperature.toFixed(2)}</div>
            </article>

            <article className="tr-kpi" style={{ '--kpi-accent': '#A78BFA' }}>
              <div className="tr-kpi-label">Operator Verified</div>
              <div className="tr-kpi-val rl-nowrap" style={{ color: '#c4b5fd' }}>{relSummary.operatorVerifiedCount ?? 0}</div>
              <div className="tr-kpi-sub">Ground-truth confirmed</div>
            </article>
          </section>

          <section className="tr-workspace">
            <div className="tr-panel">
              <div className="tr-section-head">
                <div>
                  <span className="tr-eyebrow">Confidence Calibration</span>
                  <h2>Raw vs Calibrated Distribution</h2>
                </div>
                <div className="rl-cal-legend">
                  <span><i className="raw" />Raw</span>
                  <span><i className="cal" />Calibrated (T={temperature.toFixed(2)})</span>
                </div>
              </div>

              <div className="rl-cal-list">
                {(reliabilityData?.calibrationCurve || []).map((b) => {
                  const rawPct = b.rawCount > 0 ? Math.max(5, (b.rawCount / maxBinCount) * 100) : 0;
                  const calPct = b.calibratedCount > 0 ? Math.max(5, (b.calibratedCount / maxBinCount) * 100) : 0;
                  const delta = b.calibratedCount - b.rawCount;
                  return (
                    <div
                      key={b.bucket}
                      className="rl-cal-row"
                      title={`${b.bucket}: ${b.rawCount} raw → ${b.calibratedCount} calibrated (${delta >= 0 ? '+' : ''}${delta})`}
                    >
                      <span className="rl-cal-bucket">{b.bucket}</span>

                      <div className="rl-cal-bar-group">
                        <div className="rl-bar-track">
                          <div className="rl-bar-fill raw" style={{ width: `${rawPct}%` }} />
                        </div>
                        <span className="rl-bar-count">{b.rawCount} raw</span>
                      </div>

                      <div className="rl-cal-bar-group">
                        <div className="rl-bar-track">
                          <div className="rl-bar-fill cal" style={{ width: `${calPct}%` }} />
                        </div>
                        <span className="rl-bar-count">{b.calibratedCount} cal</span>
                      </div>

                      <span className={`rl-delta-pill ${delta > 0 ? 'pos' : delta < 0 ? 'neg' : 'flat'}`} style={{ justifyContent: 'center' }}>
                        {delta > 0 ? `+${delta}` : delta}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <aside className="tr-panel tr-config">
              <div className="rl-config-head">
                <div>
                  <span className="tr-eyebrow">Suppression Gates</span>
                  <h2 className="tr-config-title">Tune Reliability Engine</h2>
                </div>
                {!isDefaultRel && (
                  <button
                    type="button"
                    className="rl-reset-link"
                    onClick={() => applyPreset(RELIABILITY_PRESETS[1])}
                  >
                    Reset
                  </button>
                )}
              </div>

              <div className="rl-preset-row" role="group" aria-label="Calibration presets">
                {RELIABILITY_PRESETS.map((p) => {
                  const active = Math.abs(minConf - p.conf) < 0.001 && minVotes === p.votes && Math.abs(temperature - p.temp) < 0.001;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      className={`rl-preset-btn ${active ? 'is-active' : ''}`}
                      onClick={() => applyPreset(p)}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>

              <div className="tr-field">
                <label htmlFor="rel-conf"><span>Min calibrated confidence</span><span className="rl-nowrap">{Math.round(minConf * 100)}%</span></label>
                <input
                  id="rel-conf"
                  type="range"
                  min="0.05"
                  max="0.90"
                  step="0.01"
                  className="tr-range"
                  style={{ background: rangeBg(minConf, 0.05, 0.90) }}
                  value={minConf}
                  onChange={(e) => setMinConf(Number(e.target.value))}
                />
                <div className="rl-scale-row"><span>5%</span><span>90%</span></div>
                <p className="rl-field-hint">Suppresses records below this post-calibration score.</p>
              </div>

              <div className="tr-field">
                <label htmlFor="rel-votes"><span>Min multi-frame votes</span><span className="rl-nowrap">{minVotes}</span></label>
                <input
                  id="rel-votes"
                  type="range"
                  min="1"
                  max="6"
                  step="1"
                  className="tr-range"
                  style={{ background: rangeBg(minVotes, 1, 6) }}
                  value={minVotes}
                  onChange={(e) => setMinVotes(Number(e.target.value))}
                />
                <div className="rl-scale-row"><span>1</span><span>6</span></div>
                <p className="rl-field-hint">Requires repeated detections across consecutive frames.</p>
              </div>

              <div className="tr-field">
                <label htmlFor="rel-temp"><span>Calibration temperature (T)</span><span className="rl-nowrap">{temperature.toFixed(2)}</span></label>
                <input
                  id="rel-temp"
                  type="range"
                  min="0.50"
                  max="2.50"
                  step="0.05"
                  className="tr-range"
                  style={{ background: rangeBg(temperature, 0.50, 2.50) }}
                  value={temperature}
                  onChange={(e) => setTemperature(Number(e.target.value))}
                />
                <div className="rl-scale-row"><span>0.50</span><span>2.50</span></div>
                <p className="rl-field-hint">T &gt; 1 softens overconfident scores; T &lt; 1 sharpens them.</p>
              </div>

              <button
                type="button"
                className="tr-submit"
                disabled={relBusy}
                onClick={() => loadReliability(minConf, minVotes, temperature)}
              >
                {relBusy ? 'Evaluating Live Records…' : 'Re-Evaluate Live Records →'}
              </button>
            </aside>
          </section>

          <section className="tr-panel">
            <div className="tr-section-head">
              <div>
                <span className="tr-eyebrow">Gate Audit</span>
                <h2>Record Reliability Breakdown</h2>
              </div>
              <span className="tr-engine-pill rl-nowrap">Showing {Math.min(25, (reliabilityData?.records || []).length)} of {(reliabilityData?.records || []).length}</span>
            </div>
            <div className="tr-table-wrap">
              <table className="tr-table">
                <thead>
                  <tr><th>ID</th><th>Vehicle / Plate</th><th>Type</th><th>Raw</th><th>Calibrated</th><th>Votes</th><th>Status</th><th>Reason</th></tr>
                </thead>
                <tbody>
                  {(reliabilityData?.records || []).slice(0, 25).map((r) => (
                    <tr key={r.id}>
                      <td className="rl-nowrap" style={{ fontFamily: 'ui-monospace, monospace' }}>#{r.id}</td>
                      <td><strong>{r.vehicle}</strong></td>
                      <td className="rl-nowrap">{r.type}</td>
                      <td className="rl-nowrap" style={{ fontFamily: 'ui-monospace, monospace' }}>{r.rawConfidence != null ? `${Math.round(r.rawConfidence * 100)}%` : '—'}</td>
                      <td className="rl-nowrap" style={{ fontFamily: 'ui-monospace, monospace', color: '#7dd3fc' }}>{r.calibratedConfidence != null ? `${Math.round(r.calibratedConfidence * 100)}%` : '—'}</td>
                      <td className="rl-nowrap" style={{ fontFamily: 'ui-monospace, monospace' }}>{r.frameVotes}</td>
                      <td><span className={`tr-viol-badge rl-nowrap ${r.status === 'Suppressed' ? 'red' : 'speed'}`}>{r.status}</span></td>
                      <td style={{ color: '#94a3b8' }}>{r.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {/* ================= B. TRAFFIC FORECASTING ================= */}
      {tab === 'forecast' && (
        <>
          <section className="tr-kpi-row">
            <article className="tr-kpi" style={{ '--kpi-accent': '#06D6E8' }}>
              <div className="tr-kpi-label">Historical Events</div>
              <div className="tr-kpi-val rl-nowrap">{fcSummary.totalHistoricalEvents ?? 0}</div>
              <div className="tr-kpi-sub">{fcSummary.activeDays ?? 1} active day(s)</div>
            </article>
            <article className="tr-kpi" style={{ '--kpi-accent': '#fb923c' }}>
              <div className="tr-kpi-label">Peak Forecast Hour</div>
              <div className="tr-kpi-val rl-nowrap" style={{ color: '#fdba74' }}>{fcSummary.peakForecastHour || 'N/A'}</div>
              <div className="tr-kpi-sub">{fcSummary.peakForecastLoad ?? 0} projected/hr</div>
            </article>
            <article className="tr-kpi" style={{ '--kpi-accent': '#10B981' }}>
              <div className="tr-kpi-label">Daily Trend</div>
              <div className="tr-kpi-val rl-nowrap" style={{ color: '#6ee7b7', textTransform: 'capitalize' }}>{fcSummary.trend || 'steady'}</div>
              <div className="tr-kpi-sub">Slope: {fcSummary.trendSlopePerDay ?? 0}/day</div>
            </article>
            <article className="tr-kpi" style={{ '--kpi-accent': '#F43F5E' }}>
              <div className="tr-kpi-label">Congestion Alerts</div>
              <div className="tr-kpi-val rl-nowrap" style={{ color: '#fda4af' }}>{fcSummary.alertCount ?? 0}</div>
              <div className="tr-kpi-sub">Next {horizon}h window</div>
            </article>
            <article className="tr-kpi" style={{ '--kpi-accent': '#A78BFA' }}>
              <div className="tr-kpi-label">Top Hotspot</div>
              <div className="tr-kpi-val" style={{ fontSize: '0.95rem', color: '#c4b5fd' }}>{fcSummary.topHotspotLocation || '—'}</div>
              <div className="tr-kpi-sub">{fcSummary.topHotspotCount ?? 0} incidents</div>
            </article>
          </section>

          <section className="tr-panel" style={{ marginBottom: 22 }}>
            <div className="tr-section-head">
              <div>
                <span className="tr-eyebrow">Time-Series Prediction</span>
                <h2>Next {horizon}-Hour Congestion Forecast</h2>
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <select
                  value={horizon}
                  onChange={(e) => {
                    const h = Number(e.target.value);
                    setHorizon(h);
                    loadForecast(h);
                  }}
                  style={{ padding: '7px 11px', borderRadius: 10, border: '1px solid #253652', background: '#0B1528', color: '#f1f5f9', fontSize: 12 }}
                >
                  <option value={6}>Next 6 hours</option>
                  <option value={8}>Next 8 hours</option>
                  <option value={12}>Next 12 hours</option>
                  <option value={24}>Next 24 hours</option>
                </select>
                {canOperate && (
                  <button type="button" className="tr-submit" style={{ width: 'auto', padding: '8px 14px' }} onClick={pushForecastAlerts}>
                    Push Alerts →
                  </button>
                )}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.min(12, (forecastData?.forecast || []).length || 1)}, minmax(0, 1fr))`, gap: 8, alignItems: 'end', minHeight: 190, padding: '14px 8px 6px' }}>
              {(forecastData?.forecast || []).slice(0, 12).map((f) => {
                const pct = Math.max(8, Math.round((f.predictedLoad / maxForecastLoad) * 100));
                const barColor = f.congestionLevel === 'CRITICAL' ? '#F43F5E' : f.congestionLevel === 'HIGH' ? '#fb923c' : f.congestionLevel === 'MODERATE' ? '#F59E0B' : '#06D6E8';
                return (
                  <div key={f.stepHours} title={`${f.label}: ${f.predictedLoad} (${f.lowerBound}–${f.upperBound})`} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                    <span className="rl-nowrap" style={{ fontSize: 10, fontFamily: 'ui-monospace, monospace', color: '#e2e8f0' }}>{f.predictedLoad}</span>
                    <div style={{ width: '100%', height: 130, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', background: '#0B1528', borderRadius: 8, padding: 3, border: '1px solid rgba(37,54,82,0.55)' }}>
                      <div style={{ width: '100%', height: `${pct}%`, background: barColor, borderRadius: 6 }} />
                    </div>
                    <span className="rl-nowrap" style={{ fontSize: 10, fontFamily: 'ui-monospace, monospace', color: '#94a3b8' }}>{f.label}</span>
                  </div>
                );
              })}
            </div>
            <p style={{ fontSize: 11, color: '#64748b', margin: '10px 0 0' }}>Method: {fcSummary.modelMethod}</p>
          </section>

          <section className="tr-panel">
            <div className="tr-section-head">
              <div>
                <span className="tr-eyebrow">Congestion Alerts</span>
                <h2>Upcoming High-Load Windows ({(forecastData?.alerts || []).length})</h2>
              </div>
            </div>
            {(forecastData?.alerts || []).length === 0 ? (
              <p style={{ fontSize: 13, color: '#94a3b8', margin: 0 }}>
                No high or critical congestion windows projected in the next {horizon} hours based on current historical records.
              </p>
            ) : (
              <div className="tr-meta-list">
                {forecastData.alerts.map((a) => (
                  <div key={a.label} className="tr-meta-item">
                    <span><span className={`tr-viol-badge ${levelBadge(a.level)}`} style={{ marginRight: 8 }}>{a.level}</span>{a.message}</span>
                    <strong className="rl-nowrap">{a.predictedLoad}/hr</strong>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {/* ================= C. WEATHER ROBUSTNESS ================= */}
      {tab === 'weather' && (
        <>
          <section className="tr-panel" style={{ marginBottom: 22 }}>
            <div className="tr-section-head">
              <div>
                <span className="tr-eyebrow">All-Weather Stress Test</span>
                <h2>Day, Night, Rain &amp; Fog Comparison</h2>
              </div>
              <span className="tr-engine-pill">Real YOLOv8n Inference</span>
            </div>
            <input
              ref={weatherFileRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                setWeatherFile(e.target.files?.[0] || null);
                setWeatherResult(null);
              }}
            />
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
              <button type="button" className="tr-seg-btn is-active" style={{ padding: '10px 16px' }} onClick={() => weatherFileRef.current?.click()}>
                {weatherFile ? `Image: ${weatherFile.name}` : 'Upload Road Image'}
              </button>
              <label style={{ fontSize: 12, color: '#94a3b8', display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className="rl-nowrap">Conf {Math.round(weatherConf * 100)}%</span>
                <input type="range" min="0.10" max="0.80" step="0.05" className="tr-range" style={{ width: 110, background: rangeBg(weatherConf, 0.10, 0.80) }} value={weatherConf} onChange={(e) => setWeatherConf(Number(e.target.value))} />
              </label>
              <button
                type="button"
                className="tr-submit"
                style={{ width: 'auto', padding: '10px 20px' }}
                disabled={!weatherFile || weatherBusy || !canOperate}
                onClick={runWeatherTest}
              >
                {weatherBusy ? 'Running 4-Condition Test…' : 'Compare Weather Conditions →'}
              </button>
            </div>
          </section>

          {weatherResult && (
            <>
              <section className="tr-kpi-row" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
                <article className="tr-kpi" style={{ '--kpi-accent': '#10B981' }}>
                  <div className="tr-kpi-label">Day Baseline Detections</div>
                  <div className="tr-kpi-val rl-nowrap" style={{ color: '#6ee7b7' }}>{weatherResult.baselineDetections}</div>
                </article>
                <article className="tr-kpi" style={{ '--kpi-accent': '#06D6E8' }}>
                  <div className="tr-kpi-label">Avg Adverse Retention</div>
                  <div className="tr-kpi-val rl-nowrap" style={{ color: '#7dd3fc' }}>{weatherResult.avgAdverseRetentionPct}%</div>
                </article>
                <article className="tr-kpi" style={{ '--kpi-accent': '#F43F5E' }}>
                  <div className="tr-kpi-label">Weakest Condition</div>
                  <div className="tr-kpi-val" style={{ fontSize: '1.15rem', color: '#fda4af' }}>{weatherResult.weakestCondition}</div>
                </article>
              </section>

              <div className="tr-viol-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))' }}>
                {weatherResult.conditions.map((c) => (
                  <article className="tr-viol-card" key={c.id}>
                    <img src={c.previewDataUrl} alt={c.label} className="tr-viol-img" style={{ height: 210 }} />
                    <div className="tr-viol-body">
                      <div className="tr-viol-top">
                        <span className={`tr-viol-badge rl-nowrap ${c.id === 'day' ? 'speed' : c.retentionPct < 70 ? 'red' : 'wrong'}`}>
                          {c.retentionPct}% vs Day
                        </span>
                        <span className="rl-nowrap" style={{ fontSize: 11, fontFamily: 'ui-monospace, monospace', color: '#94a3b8' }}>
                          {c.latencyMs}ms · {c.estimatedFps} FPS
                        </span>
                      </div>
                      <h3>{c.label}</h3>
                      <p>{c.detections} vehicle(s) · Mean conf: {c.meanConfidencePct}%</p>
                    </div>
                  </article>
                ))}
              </div>
            </>
          )}
        </>
      )}

      {/* ================= D. RESEARCH BENCHMARK DASHBOARD ================= */}
      {tab === 'benchmarks' && (
        <>
          <section className="tr-kpi-row" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))' }}>
            <article className="tr-kpi" style={{ '--kpi-accent': '#06D6E8' }}>
              <div className="tr-kpi-label">HOTA</div>
              <div className="tr-kpi-val rl-nowrap" style={{ color: '#7dd3fc', fontSize: trackMetrics.hota != null ? '1.55rem' : '1.05rem' }}>
                {trackMetrics.hota != null ? `${trackMetrics.hota}%` : 'MOT GT Req.'}
              </div>
              <div className="tr-kpi-sub">
                {trackMetrics.hota != null ? `DetA ${trackMetrics.detA}% · AssA ${trackMetrics.assA}%` : 'No GT annotations'}
              </div>
            </article>
            <article className="tr-kpi" style={{ '--kpi-accent': '#818cf8' }}>
              <div className="tr-kpi-label">IDF1</div>
              <div className="tr-kpi-val rl-nowrap" style={{ color: '#a5b4fc', fontSize: trackMetrics.idf1 != null ? '1.55rem' : '1.05rem' }}>
                {trackMetrics.idf1 != null ? `${trackMetrics.idf1}%` : 'MOT GT Req.'}
              </div>
              <div className="tr-kpi-sub">{trackMetrics.tracker || 'ByteTrack'} · {trackMetrics.samples || 0} matches</div>
            </article>
            <article className="tr-kpi" style={{ '--kpi-accent': '#A78BFA' }}>
              <div className="tr-kpi-label">OCR Exact Plate Acc.</div>
              <div className="tr-kpi-val rl-nowrap" style={{ color: '#c4b5fd', fontSize: ocrMetrics.exactPlateAccuracyPct != null ? '1.55rem' : '1.05rem' }}>
                {ocrMetrics.exactPlateAccuracyPct != null ? `${ocrMetrics.exactPlateAccuracyPct}%` : 'GT Req.'}
              </div>
              <div className="tr-kpi-sub">
                {ocrMetrics.exactEvalSamples ? `CER ${ocrMetrics.characterErrorRatePct}% · n=${ocrMetrics.exactEvalSamples}` : `Mean conf ${ocrMetrics.avgOcrConfidencePct ?? '—'}%`}
              </div>
            </article>
            <article className="tr-kpi" style={{ '--kpi-accent': '#F59E0B' }}>
              <div className="tr-kpi-label">Speed MAE</div>
              <div className="tr-kpi-val rl-nowrap" style={{ color: '#fcd34d', fontSize: speedMetrics.maeKmh != null ? '1.55rem' : '1.05rem' }}>
                {speedMetrics.maeKmh != null ? `${speedMetrics.maeKmh} km/h` : 'GT Req.'}
              </div>
              <div className="tr-kpi-sub">
                {speedMetrics.rmseKmh != null ? `RMSE ${speedMetrics.rmseKmh} · n=${speedMetrics.samples}` : 'Requires radar/GT pairs'}
              </div>
            </article>
            <article className="tr-kpi" style={{ '--kpi-accent': '#F43F5E' }}>
              <div className="tr-kpi-label">FP / Camera-Hour</div>
              <div className="tr-kpi-val rl-nowrap" style={{ color: '#fda4af', fontSize: '1.35rem' }}>
                {fpMetrics.confirmedFpPerCameraHour ?? 'N/A'}
              </div>
              <div className="tr-kpi-sub">
                {fpMetrics.confirmedFalsePositives ?? 0} conf. / {fpMetrics.candidateFpPerCameraHour ?? '—'} low-conf ({fpMetrics.cameraHours ?? 0} cam-hr)
              </div>
            </article>
            <article className="tr-kpi" style={{ '--kpi-accent': '#f97316' }}>
              <div className="tr-kpi-label">GPU Latency</div>
              <div className="tr-kpi-val rl-nowrap" style={{ color: '#fdba74', fontSize: '1.15rem' }}>
                {cloudGpuBench?.gpuLatencyMs != null ? `${cloudGpuBench.gpuLatencyMs} ms` : (localGpuInfo.available ? 'Ready' : 'No GPU')}
              </div>
              <div className="tr-kpi-sub">
                {cloudGpuBench ? `Cloud: ${cloudGpuBench.gpuName}` : (localGpuInfo.name || 'Local CPU-only host')}
              </div>
            </article>
            <article className="tr-kpi" style={{ '--kpi-accent': '#10B981' }}>
              <div className="tr-kpi-label">End-to-End Latency</div>
              <div className="tr-kpi-val rl-nowrap" style={{ color: '#6ee7b7', fontSize: '1.35rem' }}>
                {primaryCpuRow?.e2eLatencyMs != null ? `${primaryCpuRow.e2eLatencyMs} ms` : 'Run Bench'}
              </div>
              <div className="tr-kpi-sub">
                {primaryCpuRow?.e2eFps != null ? `CPU E2E: ${primaryCpuRow.e2eFps} FPS (decode→encode)` : 'decode+infer+draw+jpeg'}
              </div>
            </article>
          </section>

          <div className="tr-panel" style={{ marginBottom: 20, padding: '14px 18px', display: 'flex', flexWrap: 'wrap', gap: 18, alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, fontSize: 12, fontFamily: 'ui-monospace, monospace' }}>
              <span className="rl-nowrap">mAP@50: <strong style={{ color: '#7dd3fc' }}>{detMetrics?.mAP50 ?? 'N/A'}</strong></span>
              <span className="rl-nowrap">mAP@50–95: <strong style={{ color: '#fda4af' }}>{detMetrics?.mAP50_95 ?? 'N/A'}</strong></span>
              <span className="rl-nowrap">F1: <strong style={{ color: '#6ee7b7' }}>{detMetrics?.f1 ?? 'N/A'}</strong></span>
              <span className="rl-nowrap">P / R: <strong>{detMetrics?.precision ?? '—'} / {detMetrics?.recall ?? '—'}</strong></span>
            </div>
            <span style={{ fontSize: 11, color: '#94a3b8' }}>
              Source: <code>{detMetrics?.sourcePath || 'No results.csv found'}</code>
            </span>
          </div>

          <div style={{ marginBottom: 20, padding: '12px 16px', borderRadius: 14, border: '1px solid rgba(245,158,11,0.4)', background: 'rgba(245,158,11,0.1)', color: '#fde68a', fontSize: 12 }}>
            <strong>Hardware Isolation Rule:</strong> Local <strong>CPU FPS</strong> and <strong>Cloud GPU FPS</strong> are measured on completely different hardware environments and are <strong>never merged</strong> into a single benchmark.
          </div>

          <section className="tr-results-grid">
            <div className="tr-panel">
              <div className="tr-section-head">
                <div>
                  <span className="tr-eyebrow">Environment 1 · Local CPU</span>
                  <h2>Local CPU Benchmark (Model + End-to-End)</h2>
                </div>
                {canOperate && (
                  <button type="button" className="tr-submit" style={{ width: 'auto', padding: '8px 14px' }} disabled={benchBusy} onClick={runLatency}>
                    {benchBusy ? 'Profiling CPU…' : 'Run CPU Benchmark →'}
                  </button>
                )}
              </div>

              {cpuBench?.results?.length ? (
                <div className="tr-table-wrap">
                  <table className="tr-table">
                    <thead>
                      <tr><th>Model</th><th>Model Latency</th><th>CPU FPS</th><th>E2E Latency</th><th>E2E FPS</th></tr>
                    </thead>
                    <tbody>
                      {cpuBench.results.map((r) => (
                        <tr key={r.id}>
                          <td><strong>{r.label}</strong></td>
                          <td className="rl-nowrap" style={{ fontFamily: 'ui-monospace, monospace', color: '#7dd3fc' }}>{r.avgLatencyMs != null ? `${r.avgLatencyMs} ms` : '—'}</td>
                          <td className="rl-nowrap" style={{ fontFamily: 'ui-monospace, monospace', color: '#6ee7b7' }}>{r.estimatedFps != null ? `${r.estimatedFps} FPS` : '—'}</td>
                          <td className="rl-nowrap" style={{ fontFamily: 'ui-monospace, monospace', color: '#fcd34d' }}>{r.e2eLatencyMs != null ? `${r.e2eLatencyMs} ms` : '—'}</td>
                          <td className="rl-nowrap" style={{ fontFamily: 'ui-monospace, monospace', color: '#c4b5fd' }}>{r.e2eFps != null ? `${r.e2eFps} FPS` : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p style={{ fontSize: 11, color: '#64748b', margin: '10px 0 0' }}>
                    {cpuBench.environment} · Input {cpuBench.inputResolution} · Sample: {cpuBench.sampleSource}
                  </p>
                </div>
              ) : (
                <p style={{ fontSize: 13, color: '#94a3b8', margin: 0 }}>
                  Click <strong>Run CPU Benchmark →</strong> to time real Local CPU model inference and full End-to-End pipeline latency (decode → resize → infer → draw → JPEG encode).
                </p>
              )}
            </div>

            <aside className="tr-panel">
              <div className="tr-section-head">
                <div>
                  <span className="tr-eyebrow">Environment 2 · Cloud / Local GPU</span>
                  <h2>GPU Benchmark (Separate Tier)</h2>
                </div>
                <span className="tr-engine-pill">{localGpuInfo.available ? 'CUDA Ready' : 'CPU-Only Host'}</span>
              </div>

              {cloudGpuBench ? (
                <div className="tr-meta-list" style={{ marginBottom: 14 }}>
                  <div className="tr-meta-item"><span>Environment</span><strong style={{ color: '#fdba74' }}>{cloudGpuBench.environment}</strong></div>
                  <div className="tr-meta-item"><span>Model</span><strong>{cloudGpuBench.modelName}</strong></div>
                  <div className="tr-meta-item"><span>GPU Latency</span><strong className="rl-nowrap">{cloudGpuBench.gpuLatencyMs} ms</strong></div>
                  <div className="tr-meta-item"><span>Cloud GPU FPS</span><strong className="rl-nowrap" style={{ color: '#6ee7b7' }}>{cloudGpuBench.gpuFps} FPS</strong></div>
                  {cloudGpuBench.e2eLatencyMs != null && (
                    <div className="tr-meta-item"><span>GPU E2E Latency</span><strong className="rl-nowrap">{cloudGpuBench.e2eLatencyMs} ms</strong></div>
                  )}
                </div>
              ) : (
                <p style={{ fontSize: 12, color: '#94a3b8', marginTop: 0 }}>
                  No local CUDA GPU detected on this machine. Import a separate Cloud GPU measurement (e.g., Google Colab T4 / A100) below without mixing it with CPU FPS.
                </p>
              )}

              {canOperate && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, borderTop: '1px solid #253652', paddingTop: 12 }}>
                  <input type="text" placeholder="GPU Name (e.g., NVIDIA T4)" value={cloudForm.gpuName} onChange={(e) => setCloudForm((p) => ({ ...p, gpuName: e.target.value }))} style={{ padding: '8px 10px', borderRadius: 9, border: '1px solid #253652', background: '#0B1528', color: '#f1f5f9', fontSize: 12 }} />
                  <div className="tr-grid-2">
                    <input type="number" step="0.1" placeholder="Latency (ms)" value={cloudForm.gpuLatencyMs} onChange={(e) => setCloudForm((p) => ({ ...p, gpuLatencyMs: e.target.value }))} style={{ padding: '8px 10px', borderRadius: 9, border: '1px solid #253652', background: '#0B1528', color: '#f1f5f9', fontSize: 12 }} />
                    <input type="number" step="0.1" placeholder="Cloud GPU FPS" value={cloudForm.gpuFps} onChange={(e) => setCloudForm((p) => ({ ...p, gpuFps: e.target.value }))} style={{ padding: '8px 10px', borderRadius: 9, border: '1px solid #253652', background: '#0B1528', color: '#f1f5f9', fontSize: 12 }} />
                  </div>
                  <input type="number" step="0.1" placeholder="Optional E2E Latency (ms)" value={cloudForm.e2eLatencyMs} onChange={(e) => setCloudForm((p) => ({ ...p, e2eLatencyMs: e.target.value }))} style={{ padding: '8px 10px', borderRadius: 9, border: '1px solid #253652', background: '#0B1528', color: '#f1f5f9', fontSize: 12 }} />
                  <button type="button" className="tr-seg-btn is-active" onClick={saveCloudGpu}>Save Cloud GPU Benchmark</button>
                </div>
              )}
            </aside>
          </section>

          {canOperate && (
            <section className="tr-panel">
              <div className="tr-section-head">
                <div>
                  <span className="tr-eyebrow">Ground-Truth Evaluators</span>
                  <h2>Compute Real OCR Accuracy, Speed MAE &amp; HOTA / IDF1</h2>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 14 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <label style={{ fontSize: 11, fontFamily: 'ui-monospace, monospace', color: '#c4b5fd' }}>OCR Pairs (`predicted,groundTruth`)</label>
                  <textarea rows={3} value={ocrText} onChange={(e) => setOcrText(e.target.value)} style={{ padding: 8, borderRadius: 9, border: '1px solid #253652', background: '#0B1528', color: '#f1f5f9', fontSize: 12, fontFamily: 'ui-monospace, monospace' }} />
                  <button type="button" className="tr-seg-btn is-active" onClick={submitOcrEval}>Compute OCR Exact Acc.</button>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <label style={{ fontSize: 11, fontFamily: 'ui-monospace, monospace', color: '#fcd34d' }}>Speed Pairs (`measured,groundTruth` km/h)</label>
                  <textarea rows={3} value={speedText} onChange={(e) => setSpeedText(e.target.value)} style={{ padding: 8, borderRadius: 9, border: '1px solid #253652', background: '#0B1528', color: '#f1f5f9', fontSize: 12, fontFamily: 'ui-monospace, monospace' }} />
                  <button type="button" className="tr-seg-btn is-active" onClick={submitSpeedEval}>Compute Speed MAE</button>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <label style={{ fontSize: 11, fontFamily: 'ui-monospace, monospace', color: '#7dd3fc' }}>Tracking (`frame,gtId,predId`)</label>
                  <textarea rows={3} value={trackText} onChange={(e) => setTrackText(e.target.value)} style={{ padding: 8, borderRadius: 9, border: '1px solid #253652', background: '#0B1528', color: '#f1f5f9', fontSize: 12, fontFamily: 'ui-monospace, monospace' }} />
                  <button type="button" className="tr-seg-btn is-active" onClick={submitTrackingEval}>Compute HOTA &amp; IDF1</button>
                </div>
              </div>
              <p style={{ fontSize: 11, color: '#64748b', margin: '12px 0 0' }}>
                {fpMetrics.note}
              </p>
            </section>
          )}
        </>
      )}
    </div>
  );
}
