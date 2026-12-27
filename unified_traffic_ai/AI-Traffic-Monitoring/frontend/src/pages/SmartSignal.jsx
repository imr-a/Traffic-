import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import api from '../services/api';
import { useAuthContext } from '../hooks/useAuthContext';
import './TrafficRules.css';

const LANES = ['North', 'South', 'East', 'West'];
const IMAGE_EXTS = ['jpg', 'jpeg', 'png', 'webp'];
const VIDEO_EXTS = ['mp4', 'avi', 'mov', 'mkv', 'webm'];

const PRESETS = [
  { id: 'balanced', label: 'Balanced', counts: { North: 10, South: 10, East: 10, West: 10 } },
  { id: 'rush', label: 'North Rush', counts: { North: 32, South: 6, East: 14, West: 8 } },
];

const lampStyle = (active, color) => ({
  width: 12,
  height: 12,
  borderRadius: '999px',
  background: active ? color : '#1e293b',
  boxShadow: active ? `0 0 11px ${color}` : 'none',
  border: '1px solid rgba(255,255,255,0.14)',
  transition: 'background 0.2s, box-shadow 0.2s',
});

export default function SmartSignal() {
  const { user } = useAuthContext();
  const canOperate = ['Admin', 'Operator'].includes(user?.role);

  const [laneCounts, setLaneCounts] = useState({ North: 6, South: 4, East: 8, West: 3 });
  const [dbSeedCounts, setDbSeedCounts] = useState(null);
  const [baseCycleSec, setBaseCycleSec] = useState(120);
  const [emergencyLane, setEmergencyLane] = useState('');
  const [simData, setSimData] = useState(null);
  const [error, setError] = useState('');

  // Live animated signal cycle state
  const [running, setRunning] = useState(true);
  const [phaseIdx, setPhaseIdx] = useState(0);
  const [stage, setStage] = useState('GREEN'); // GREEN | YELLOW | ALL_RED
  const [remainingSec, setRemainingSec] = useState(20);

  // Ambulance CV detection upload
  const fileRef = useRef(null);
  const [ambFile, setAmbFile] = useState(null);
  const [ambLane, setAmbLane] = useState('North');
  const [ambThreshold, setAmbThreshold] = useState(0.42);
  const [ambBusy, setAmbBusy] = useState(false);
  const [ambResult, setAmbResult] = useState(null);

  const runSimulation = useCallback(async (counts, emergLane, cycle, logAlert = false) => {
    setError('');
    try {
      const res = await api.post('/signal/simulate', {
        laneCounts: counts,
        emergencyLane: emergLane || null,
        baseCycleSec: cycle,
        logAlert,
      });
      setSimData(res.data);
      const firstPhase = res.data?.phases?.[0];
      if (firstPhase) {
        setPhaseIdx(0);
        setStage('GREEN');
        setRemainingSec(firstPhase.adaptiveGreenSec);
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Could not compute adaptive signal plan.');
    }
  }, []);

  useEffect(() => {
    api.get('/signal/status')
      .then((res) => {
        const phases = res.data?.phases || [];
        const seeded = { North: 0, South: 0, East: 0, West: 0 };
        phases.forEach((p) => { seeded[p.lane] = p.vehicleCount; });
        setLaneCounts(seeded);
        setDbSeedCounts(seeded);
        setSimData(res.data);
        if (phases[0]) {
          setPhaseIdx(0);
          setStage('GREEN');
          setRemainingSec(phases[0].adaptiveGreenSec);
        }
      })
      .catch(() => setError('Unable to load initial signal telemetry from backend.'));
  }, []);

  const phases = useMemo(() => simData?.phases || [], [simData]);
  const activePhase = phases[phaseIdx] || phases[0] || null;

  useEffect(() => {
    if (!running || !activePhase) return undefined;
    const timer = setInterval(() => {
      setRemainingSec((prev) => {
        if (prev > 1) return prev - 1;
        if (stage === 'GREEN') {
          setStage('YELLOW');
          return activePhase.yellowSec || 3;
        }
        if (stage === 'YELLOW') {
          setStage('ALL_RED');
          return activePhase.allRedSec || 2;
        }
        const nextIdx = (phaseIdx + 1) % phases.length;
        setPhaseIdx(nextIdx);
        setStage('GREEN');
        return phases[nextIdx]?.adaptiveGreenSec || 15;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [running, activePhase, stage, phaseIdx, phases]);

  const activateEmergency = (lane) => {
    const next = emergencyLane === lane ? '' : lane;
    setEmergencyLane(next);
    runSimulation(laneCounts, next, baseCycleSec, Boolean(next));
  };

  const scanAmbulance = async () => {
    if (!ambFile || !canOperate) return;
    setAmbBusy(true);
    setAmbResult(null);
    setError('');
    const form = new FormData();
    form.append('file', ambFile);
    form.append('lane', ambLane);
    form.append('threshold', String(ambThreshold));
    form.append('createAlert', 'true');
    try {
      const res = await api.post('/signal/detect-ambulance', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 60000,
      });
      setAmbResult(res.data);
      if (res.data?.emergencyDetected) {
        setEmergencyLane(ambLane);
        runSimulation(laneCounts, ambLane, baseCycleSec, false);
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Ambulance scan failed.');
    } finally {
      setAmbBusy(false);
    }
  };

  const laneStatus = (lane) => {
    if (!activePhase || activePhase.lane !== lane) return 'RED';
    return stage === 'ALL_RED' ? 'RED' : stage;
  };

  const summary = simData?.summary || {};
  const totalQueued = Math.max(0, LANES.reduce((acc, l) => acc + (laneCounts[l] || 0), 0));
  const sliderMax = Math.max(40, Math.ceil(Math.max(...Object.values(laneCounts), 40) / 10) * 10);
  const stageDuration = stage === 'GREEN'
    ? (activePhase?.adaptiveGreenSec || 15)
    : stage === 'YELLOW'
      ? (activePhase?.yellowSec || 3)
      : (activePhase?.allRedSec || 2);
  const ringPct = Math.max(0, Math.min(100, (remainingSec / Math.max(1, stageDuration)) * 100));
  const ringColor = emergencyLane ? '#F43F5E' : stage === 'GREEN' ? '#10B981' : stage === 'YELLOW' ? '#F59E0B' : '#F43F5E';
  const ringRadius = 46;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - ringPct / 100);

  const renderPod = (lane) => {
    const st = laneStatus(lane);
    const count = laneCounts[lane] || 0;
    const sharePct = totalQueued > 0 ? Math.round((count / totalQueued) * 100) : 0;
    const greenSec = phases.find((p) => p.lane === lane)?.adaptiveGreenSec || 0;
    const isEmerg = emergencyLane === lane;
    const accent = isEmerg ? '#F43F5E' : st === 'GREEN' ? '#10B981' : st === 'YELLOW' ? '#F59E0B' : '#253652';
    return (
      <div
        className="tr-panel"
        style={{
          width: '100%',
          maxWidth: 190,
          padding: '10px 12px',
          textAlign: 'center',
          position: 'relative',
          zIndex: 2,
          borderColor: accent,
          background: '#0B1528',
          boxShadow: st === 'GREEN' ? '0 0 18px rgba(16,185,129,0.18)' : isEmerg ? '0 0 18px rgba(244,63,94,0.22)' : 'none',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'center', gap: 6, marginBottom: 5 }}>
          <span style={lampStyle(st === 'RED', '#F43F5E')} />
          <span style={lampStyle(st === 'YELLOW', '#F59E0B')} />
          <span style={lampStyle(st === 'GREEN', '#10B981')} />
        </div>
        <strong style={{ fontSize: 12, letterSpacing: '0.06em', color: '#F8FAFC' }}>{lane.toUpperCase()}</strong>
        <div style={{ fontSize: 10.5, color: '#94A3B8', fontFamily: 'ui-monospace, monospace', marginTop: 2 }}>
          {count} veh · {greenSec}s ({sharePct}%)
        </div>
        <div style={{ height: 3, marginTop: 6, borderRadius: 999, background: 'rgba(37,54,82,0.7)', overflow: 'hidden' }}>
          <div style={{ width: `${sharePct}%`, height: '100%', borderRadius: 999, background: isEmerg ? '#F43F5E' : st === 'GREEN' ? '#10B981' : '#06D6E8', transition: 'width 0.3s ease' }} />
        </div>
      </div>
    );
  };

  return (
    <div className="tr-page">
      <header className="tr-hero">
        <div>
          <span className="tr-eyebrow">
            <span className="tr-eyebrow-dot" style={{ background: emergencyLane ? '#F43F5E' : running ? '#10B981' : '#F59E0B' }} />
            Smart Junction Control · Adaptive Timing &amp; Emergency Corridor
          </span>
          <h1>Adaptive Signal &amp; Ambulance Priority</h1>
          <p>
            Dynamically allocate green-light durations from real-time lane vehicle queues, compare wait-time
            savings against fixed timers, and trigger emergency ambulance green-corridor preemption.
          </p>
        </div>
        <div className="tr-engine-badges">
          <span className={`tr-engine-pill ${emergencyLane ? '' : 'is-ready'}`}>
            {emergencyLane ? `Corridor: ${emergencyLane}` : 'Mode: Adaptive'}
          </span>
          <span
            className="tr-engine-pill"
            style={{
              color: emergencyLane ? '#fda4af' : running ? '#6ee7b7' : '#fcd34d',
              borderColor: emergencyLane ? 'rgba(244,63,94,0.4)' : running ? 'rgba(16,185,129,0.35)' : 'rgba(245,158,11,0.4)',
            }}
          >
            {emergencyLane ? '● Preemption' : running ? '● Sim Running' : '○ Paused'}
          </span>
        </div>
      </header>

      {error && (
        <div role="alert" className="tr-error">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')}>×</button>
        </div>
      )}

      {/* KPI Strip */}
      <section className="tr-kpi-row">
        <article className="tr-kpi" style={{ '--kpi-accent': '#06D6E8' }}>
          <div className="tr-kpi-label">Active Green Lane</div>
          <div className="tr-kpi-val" style={{ color: '#06D6E8' }}>{activePhase?.lane || '—'}</div>
          <div style={{ height: 4, margin: '8px 0 5px', borderRadius: 999, background: 'rgba(37,54,82,0.72)', overflow: 'hidden' }}>
            <div style={{ width: `${ringPct}%`, height: '100%', background: ringColor, transition: 'width 0.4s linear' }} />
          </div>
          <div className="tr-kpi-sub">{stage} · {remainingSec}s / {stageDuration}s</div>
        </article>
        <article className="tr-kpi" style={{ '--kpi-accent': '#10B981' }}>
          <div className="tr-kpi-label">Wait Reduction</div>
          <div className="tr-kpi-val" style={{ color: '#6ee7b7' }}>{summary.waitReductionPct ?? 0}%</div>
          <div style={{ height: 4, margin: '8px 0 5px', borderRadius: 999, background: 'rgba(37,54,82,0.72)', overflow: 'hidden' }}>
            <div style={{ width: `${Math.min(100, Math.max(0, summary.waitReductionPct ?? 0))}%`, height: '100%', background: 'linear-gradient(90deg, #10B981, #34d399)' }} />
          </div>
          <div className="tr-kpi-sub">vs fixed {summary.fixedAvgWaitSec ?? 0}s avg</div>
        </article>
        <article className="tr-kpi" style={{ '--kpi-accent': '#F59E0B' }}>
          <div className="tr-kpi-label">Queued Vehicles</div>
          <div className="tr-kpi-val" style={{ color: '#fcd34d' }}>{summary.totalVehicles ?? totalQueued}</div>
          <div className="tr-kpi-sub">Across 4 approaches</div>
        </article>
        <article className="tr-kpi" style={{ '--kpi-accent': '#A78BFA' }}>
          <div className="tr-kpi-label">Cycle Time</div>
          <div className="tr-kpi-val" style={{ color: '#c4b5fd' }}>{summary.adaptiveCycleSec ?? baseCycleSec}s</div>
          <div className="tr-kpi-sub">Fixed: {summary.fixedCycleSec ?? baseCycleSec}s</div>
        </article>
        <article className="tr-kpi" style={{ '--kpi-accent': '#F43F5E' }}>
          <div className="tr-kpi-label">Emergency Corridor</div>
          <div className="tr-kpi-val" style={{ color: emergencyLane ? '#fda4af' : '#94a3b8', fontSize: '1.2rem' }}>
            {emergencyLane ? `${emergencyLane} Priority` : 'Standby'}
          </div>
          <div className="tr-kpi-sub">{emergencyLane ? 'Preemption active' : 'Normal adaptive flow'}</div>
        </article>
      </section>

      <section className="tr-workspace">
        {/* 4-Way Interactive Junction Visualizer */}
        <div className="tr-panel">
          <div className="tr-section-head">
            <div>
              <span className="tr-eyebrow">Simulated From Live Queues</span>
              <h2>4-Way Traffic Signal State</h2>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="tr-seg-btn is-active"
                style={{ padding: '7px 14px', whiteSpace: 'nowrap' }}
                onClick={() => setRunning((r) => !r)}
              >
                {running ? '⏸ Pause' : '▶ Resume'}
              </button>
              <button
                type="button"
                className="tr-seg-btn"
                style={{ padding: '7px 14px', whiteSpace: 'nowrap' }}
                onClick={() => runSimulation(laneCounts, emergencyLane, baseCycleSec)}
              >
                ↻ Recalculate
              </button>
            </div>
          </div>

          <div
            style={{
              position: 'relative',
              display: 'grid',
              gridTemplateColumns: '1fr 142px 1fr',
              gridTemplateRows: '108px 128px 108px',
              gap: 10,
              padding: '16px 18px',
              borderRadius: 16,
              background: 'radial-gradient(circle at center, #111c32 0%, #070B16 80%)',
              border: '1px solid #253652',
              alignItems: 'center',
              justifyItems: 'center',
              overflow: 'hidden',
            }}
          >
            {/* Subtle intersection road lines */}
            <div aria-hidden="true" style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 1, borderLeft: '1px dashed rgba(148,163,184,0.22)', pointerEvents: 'none' }} />
            <div aria-hidden="true" style={{ position: 'absolute', top: '50%', left: 0, right: 0, height: 1, borderTop: '1px dashed rgba(148,163,184,0.22)', pointerEvents: 'none' }} />

            <div />
            {renderPod('North')}
            <div />

            {renderPod('West')}

            {/* Center SVG Countdown Ring */}
            <div style={{ position: 'relative', zIndex: 2, width: 118, height: 118, display: 'grid', placeItems: 'center' }}>
              <svg width="118" height="118" viewBox="0 0 118 118" style={{ transform: 'rotate(-90deg)' }}>
                <circle cx="59" cy="59" r={ringRadius} fill="rgba(7,11,22,0.92)" stroke="#1e293b" strokeWidth="7" />
                <circle
                  cx="59"
                  cy="59"
                  r={ringRadius}
                  fill="none"
                  stroke={ringColor}
                  strokeWidth="7"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                  style={{ transition: 'stroke-dashoffset 0.55s linear, stroke 0.25s ease' }}
                />
              </svg>
              <div style={{ position: 'absolute', textAlign: 'center', lineHeight: 1.15 }}>
                <span style={{ display: 'block', fontSize: 9, fontFamily: 'ui-monospace, monospace', color: '#94A3B8', letterSpacing: '0.06em' }}>
                  {emergencyLane ? 'OVERRIDE' : activePhase?.lane?.toUpperCase() || 'IDLE'}
                </span>
                <strong style={{ display: 'block', fontSize: 28, fontFamily: 'ui-monospace, monospace', color: ringColor }}>
                  {remainingSec}s
                </strong>
                <span style={{ display: 'block', fontSize: 9, fontWeight: 800, color: '#F8FAFC' }}>{stage}</span>
              </div>
            </div>

            {renderPod('East')}

            <div />
            {renderPod('South')}
            <div />
          </div>

          {/* Fixed vs Adaptive Comparison Table */}
          <div className="tr-table-wrap" style={{ marginTop: 18 }}>
            <table className="tr-table">
              <thead>
                <tr>
                  <th>Phase</th>
                  <th>Lane</th>
                  <th>Queue</th>
                  <th>Fixed Green</th>
                  <th>Adaptive Green</th>
                  <th>Delta</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {phases.map((p) => (
                  <tr key={p.lane}>
                    <td style={{ fontFamily: 'ui-monospace, monospace' }}>#{p.order}</td>
                    <td><strong>{p.lane}</strong></td>
                    <td style={{ fontFamily: 'ui-monospace, monospace' }}>{p.vehicleCount} veh</td>
                    <td style={{ fontFamily: 'ui-monospace, monospace' }}>{p.fixedGreenSec}s</td>
                    <td style={{ fontFamily: 'ui-monospace, monospace', color: '#7dd3fc' }}><strong>{p.adaptiveGreenSec}s</strong></td>
                    <td style={{ fontFamily: 'ui-monospace, monospace', color: p.deltaSec > 0 ? '#6ee7b7' : p.deltaSec < 0 ? '#fda4af' : '#94a3b8' }}>
                      {p.deltaSec > 0 ? `+${p.deltaSec}s` : `${p.deltaSec}s`}
                    </td>
                    <td>
                      <span className={`tr-viol-badge ${p.emergencyPriority ? 'red' : p.congestionLevel === 'HIGH' || p.congestionLevel === 'CRITICAL' ? 'wrong' : 'speed'}`}>
                        {p.emergencyPriority ? '🚑 PRIORITY' : p.congestionLevel}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Lane Demand Sliders & Ambulance Preemption */}
        <aside className="tr-panel tr-config">
          <div>
            <span className="tr-eyebrow">Lane Demand</span>
            <h2 className="tr-config-title">Adjust Queues &amp; Preemption</h2>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: dbSeedCounts ? 'repeat(3, minmax(0, 1fr))' : 'repeat(2, minmax(0, 1fr))', gap: 6 }}>
            {PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className="tr-seg-btn"
                style={{ padding: '6px 8px', fontSize: 11 }}
                onClick={() => {
                  setLaneCounts(preset.counts);
                  runSimulation(preset.counts, emergencyLane, baseCycleSec);
                }}
              >
                {preset.label}
              </button>
            ))}
            {dbSeedCounts && (
              <button
                type="button"
                className="tr-seg-btn"
                style={{ padding: '6px 8px', fontSize: 11 }}
                onClick={() => {
                  setLaneCounts(dbSeedCounts);
                  runSimulation(dbSeedCounts, emergencyLane, baseCycleSec);
                }}
              >
                DB Queue
              </button>
            )}
          </div>

          {LANES.map((lane) => (
            <div className="tr-field" key={lane}>
              <label htmlFor={`lane-${lane}`}>
                <span>{lane} approach queue</span>
                <span>{laneCounts[lane]} {laneCounts[lane] === 1 ? 'vehicle' : 'vehicles'}</span>
              </label>
              <input
                id={`lane-${lane}`}
                type="range"
                min="0"
                max={sliderMax}
                className="tr-range"
                value={laneCounts[lane]}
                onChange={(e) => setLaneCounts((prev) => ({ ...prev, [lane]: Number(e.target.value) }))}
              />
            </div>
          ))}

          <div className="tr-field">
            <label htmlFor="sig-cycle">
              <span>Target cycle duration</span>
              <span>{baseCycleSec}s</span>
            </label>
            <input
              id="sig-cycle"
              type="range"
              min="60"
              max="200"
              step="10"
              className="tr-range"
              value={baseCycleSec}
              onChange={(e) => setBaseCycleSec(Number(e.target.value))}
            />
          </div>

          <button
            type="button"
            className="tr-submit"
            onClick={() => runSimulation(laneCounts, emergencyLane, baseCycleSec)}
          >
            Apply Adaptive Timing →
          </button>

          <div style={{ borderTop: '1px solid rgba(51,65,85,0.75)', paddingTop: 14 }}>
            <span className="tr-eyebrow">Ambulance Green Corridor</span>
            <p style={{ fontSize: 12, color: '#94a3b8', margin: '6px 0 10px' }}>
              Trigger immediate green preemption for an approaching emergency vehicle:
            </p>
            <div className="tr-grid-2">
              {LANES.map((lane) => (
                <button
                  key={lane}
                  type="button"
                  className={`tr-signal-btn ${emergencyLane === lane ? 'is-red' : ''}`}
                  onClick={() => activateEmergency(lane)}
                >
                  {emergencyLane === lane ? `■ Clear ${lane}` : `🚑 ${lane}`}
                </button>
              ))}
            </div>
          </div>
        </aside>
      </section>

      {/* Ambulance / Emergency Vehicle Visual Scanner */}
      <section className="tr-panel">
        <div className="tr-section-head">
          <div>
            <span className="tr-eyebrow">CV Emergency Assist</span>
            <h2>Ambulance Priority Scanner (Image / Video)</h2>
          </div>
          <span className="tr-engine-pill">YOLOv8n + Beacon/Stripe Heuristic</span>
        </div>

        <div className="tr-results-grid" style={{ marginBottom: 0 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <input
              ref={fileRef}
              type="file"
              accept="image/*,video/*"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const ext = f.name.split('.').pop()?.toLowerCase() || '';
                if (!IMAGE_EXTS.includes(ext) && !VIDEO_EXTS.includes(ext)) {
                  setError('Upload JPG, PNG, WebP, MP4, AVI, MOV, MKV, or WebM.');
                  return;
                }
                setAmbFile(f);
                setAmbResult(null);
              }}
            />
            <div
              role="button"
              tabIndex={0}
              className="tr-dropzone"
              style={{ minHeight: 190, padding: 20 }}
              onClick={() => fileRef.current?.click()}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') fileRef.current?.click(); }}
            >
              <h2 style={{ fontSize: '1rem' }}>{ambFile ? ambFile.name : 'Upload Traffic Photo or Video'}</h2>
              <p style={{ marginBottom: 0 }}>
                Detects large vehicles and scores emergency ambulance cues (white body, red markings, roof lightbar hue).
              </p>
            </div>
            <div className="tr-grid-2">
              <div className="tr-field">
                <label htmlFor="amb-lane">Approach lane</label>
                <select id="amb-lane" value={ambLane} onChange={(e) => setAmbLane(e.target.value)}>
                  {LANES.map((l) => <option key={l} value={l}>{l} Lane</option>)}
                </select>
              </div>
              <div className="tr-field">
                <label htmlFor="amb-thr"><span>Cue threshold</span><span>{Math.round(ambThreshold * 100)}%</span></label>
                <input id="amb-thr" type="range" min="0.20" max="0.85" step="0.01" className="tr-range" value={ambThreshold} onChange={(e) => setAmbThreshold(Number(e.target.value))} />
              </div>
            </div>
            <button
              type="button"
              className="tr-submit"
              disabled={!ambFile || ambBusy || !canOperate}
              onClick={scanAmbulance}
            >
              {ambBusy ? 'Scanning Emergency Cues…' : 'Scan for Ambulance Priority →'}
            </button>
          </div>

          <div>
            {ambResult ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="tr-meta-item">
                  <span>Result</span>
                  <strong style={{ color: ambResult.emergencyDetected ? '#fda4af' : '#6ee7b7' }}>
                    {ambResult.emergencyDetected ? `🚑 Emergency Flagged (${Math.round(ambResult.peakScore * 100)}%)` : `No emergency cue (${Math.round(ambResult.peakScore * 100)}%)`}
                  </strong>
                </div>
                {ambResult.annotatedDataUrl && (
                  <img src={ambResult.annotatedDataUrl} alt="Ambulance detection scan" className="tr-annotated-video" style={{ maxHeight: 280, objectFit: 'contain' }} />
                )}
                <p style={{ fontSize: 11, color: '#94a3b8', margin: 0 }}>{ambResult.methodNote}</p>
              </div>
            ) : (
              <p style={{ fontSize: 13, color: '#64748b', margin: 0 }}>
                Upload a road frame or video to evaluate emergency vehicle priority. If flagged, the selected lane automatically switches to **Green Corridor Priority** and logs a critical Alert Center notification.
              </p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
