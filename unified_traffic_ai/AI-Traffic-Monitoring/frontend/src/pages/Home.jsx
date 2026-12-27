import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../services/api';
import Footer from '../components/Footer';

const capabilities = [
  {
    icon: '◉',
    title: 'Speed, Wrong-Way & Signal',
    subtitle: 'ByteTrack Rule Enforcement',
    text: 'Persistent vehicle tracking with speed estimation, virtual stop-line red-light violations, and wrong-way lane flow checks.',
    to: '/traffic-rules',
    border: 'group-hover:border-cyan-500/50',
    iconColor: 'text-cyan-400 bg-cyan-950/70 border-cyan-500/30',
  },
  {
    icon: '◎',
    title: 'Helmet & Triple Riding',
    subtitle: 'unified_traffic.pt Model',
    text: 'Custom-trained 5-class detector flagging no-helmet riders and triple riding on images and videos with H.264 exports.',
    to: '/helmet-riding',
    border: 'group-hover:border-purple-500/50',
    iconColor: 'text-purple-400 bg-purple-950/70 border-purple-500/30',
  },
  {
    icon: '⬡',
    title: 'Automated ANPR & OCR',
    subtitle: 'Plate Extraction Engine',
    text: 'Automatic license plate detection, ROI cropping, and EasyOCR extraction stored directly into the Violation Ledger.',
    to: '/plate-detection',
    border: 'group-hover:border-amber-500/50',
    iconColor: 'text-amber-400 bg-amber-950/70 border-amber-500/30',
  },
  {
    icon: '◈',
    title: 'Research & Forecasting',
    subtitle: 'Reliability · Weather · Benchmarks',
    text: 'Multi-frame confidence calibration, time-series congestion forecasting, Day/Night/Rain/Fog testing, and CPU vs GPU benchmarks.',
    to: '/research',
    border: 'group-hover:border-emerald-500/50',
    iconColor: 'text-emerald-400 bg-emerald-950/70 border-emerald-500/30',
  },
];

const workflowSteps = [
  {
    num: '01',
    title: 'Video & Image Ingest',
    tag: 'RTSP / Upload',
    desc: 'Connect authorized roadside cameras or upload MP4, AVI, MOV, and image evidence for on-demand AI inspection.',
  },
  {
    num: '02',
    title: 'Detection & Tracking',
    tag: 'YOLOv8n + ByteTrack',
    desc: 'Detect vehicles, riders, helmet compliance, and license plates while keeping persistent track IDs across frames.',
  },
  {
    num: '03',
    title: 'Rule & Signal Audit',
    tag: 'Speed · Flow · Priority',
    desc: 'Measure km/h speeds, red-light crossings, wrong-way motion, adaptive signal timings, and emergency ambulance priority.',
  },
  {
    num: '04',
    title: 'Ledger, e-Challan & Privacy',
    tag: 'Audit-Ready Output',
    desc: 'Review evidence, draft e-Challans, apply face/plate blur redaction, and export structured compliance reports.',
  },
];

export default function Home() {
  const navigate = useNavigate();
  const [pulseTime, setPulseTime] = useState(new Date().toLocaleTimeString());
  const [liveStats, setLiveStats] = useState(null);
  const [backendOffline, setBackendOffline] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => {
      setPulseTime(new Date().toLocaleTimeString());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    api.get('/public/summary', { timeout: 6000 })
      .then((res) => {
        if (!active) return;
        setLiveStats(res.data);
        setBackendOffline(false);
      })
      .catch(() => {
        if (!active) return;
        setBackendOffline(true);
      });
    return () => { active = false; };
  }, []);

  const networkLabel = liveStats
    ? `${liveStats.camerasOnline}/${liveStats.camerasTotal} feeds online`
    : (backendOffline ? 'Backend offline' : 'Checking feeds…');

  const ocrConfidenceLabel = liveStats?.avgOcrConfidencePct != null
    ? `${liveStats.avgOcrConfidencePct}%`
    : 'No OCR data';

  const bottomKpis = [
    {
      label: 'Live camera network',
      value: liveStats ? `${liveStats.camerasOnline}/${liveStats.camerasTotal}` : (backendOffline ? 'Offline' : '—'),
      detail: liveStats
        ? `${liveStats.cameraHealthPct}% feeds currently reporting online`
        : 'Actual backend status from /api/public/summary',
      accent: 'text-emerald-400',
    },
    {
      label: 'Local CPU inference',
      value: liveStats?.cpuFps != null ? `${liveStats.cpuFps} FPS` : 'Not profiled',
      detail: liveStats?.e2eLatencyMs != null
        ? `End-to-end: ${liveStats.e2eLatencyMs} ms/frame (Local CPU only)`
        : 'Run Research Benchmarks to measure live CPU FPS',
      accent: 'text-cyan-400',
    },
    {
      label: 'Real violations logged',
      value: liveStats ? `${liveStats.totalViolations}` : '—',
      detail: liveStats
        ? `${liveStats.plateRecordsCount} plate detection record(s) in SQLite`
        : 'Strictly real runtime records — zero seeded fakes',
      accent: 'text-amber-400',
    },
    {
      label: 'Model mAP@50 / F1',
      value: liveStats?.mAP50 != null ? `${liveStats.mAP50}` : 'N/A',
      detail: liveStats?.f1 != null
        ? `F1 score: ${liveStats.f1} (from unified_traffic-3 results.csv)`
        : 'Loaded directly from training results.csv',
      accent: 'text-purple-400',
    },
  ];

  return (
    <div className="relative min-h-screen bg-[#070b14] text-slate-100 overflow-hidden font-sans selection:bg-blue-500/30 selection:text-white">
      {/* Background Decorative Ambient Gradients */}
      <div className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 w-[1000px] h-[550px] bg-gradient-to-b from-blue-600/15 via-indigo-600/10 to-transparent blur-3xl opacity-80" />
      <div className="pointer-events-none absolute top-[30%] -left-48 w-96 h-96 bg-cyan-500/10 rounded-full blur-3xl" />
      <div className="pointer-events-none absolute top-[50%] -right-48 w-96 h-96 bg-purple-600/10 rounded-full blur-3xl" />
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,#1e293b0a_1px,transparent_1px),linear-gradient(to_bottom,#1e293b0a_1px,transparent_1px)] bg-[size:4rem_4rem] [mask-image:radial-gradient(ellipse_60%_50%_at_50%_0%,#000_70%,transparent_100%)]" />

      {/* Hero Section */}
      <main className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-20">
        <div className="relative rounded-3xl border border-slate-800/80 bg-gradient-to-b from-slate-900/90 via-slate-900/60 to-slate-950/90 p-8 sm:p-12 lg:p-14 shadow-2xl shadow-blue-950/20 backdrop-blur-xl overflow-hidden">
          <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-cyan-500/50 to-transparent" />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            {/* Left Content Column */}
            <div className="lg:col-span-6 space-y-7">
              {/* Live Backend Network Pill */}
              <div className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-slate-800/80 border border-slate-700/60 shadow-inner">
                <span className="relative flex h-2.5 w-2.5">
                  <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${backendOffline ? 'bg-rose-400' : 'bg-emerald-400'}`} />
                  <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${backendOffline ? 'bg-rose-500' : 'bg-emerald-500'}`} />
                </span>
                <span className={`text-xs font-semibold tracking-wider uppercase font-mono ${backendOffline ? 'text-rose-300' : 'text-cyan-300'}`}>
                  Live Network · {networkLabel}
                </span>
              </div>

              {/* Main Heading */}
              <div className="space-y-3">
                <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-white leading-[1.08]">
                  See every road event.{' '}
                  <span className="block text-transparent bg-clip-text bg-gradient-to-r from-blue-400 via-cyan-300 to-teal-300 font-serif italic font-normal">
                    Act with clarity.
                  </span>
                </h1>
                <p className="text-base sm:text-lg text-slate-300/90 max-w-xl font-normal leading-relaxed pt-2">
                  TrafficOS unites YOLOv8n detection, ByteTrack speed &amp; signal enforcement, ANPR OCR, e-Challan drafts, and privacy auditing in one real-time workspace.
                </p>
              </div>

              {/* Prominent CTA Buttons */}
              <div className="flex flex-wrap items-center gap-4 pt-3">
                <button
                  type="button"
                  onClick={() => navigate('/upload')}
                  className="group relative inline-flex items-center justify-center gap-2.5 px-8 py-4 rounded-xl font-extrabold text-base text-slate-950 bg-gradient-to-r from-cyan-400 via-sky-400 to-blue-500 hover:from-cyan-300 hover:to-blue-400 shadow-[0_12px_32px_rgba(56,189,248,0.38)] hover:shadow-[0_16px_40px_rgba(56,189,248,0.52)] transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.98] cursor-pointer"
                >
                  <span>Analyse Video Feed</span>
                  <span className="transition-transform duration-200 group-hover:translate-x-1 text-lg">→</span>
                </button>

                <Link
                  to="/dashboard"
                  className="inline-flex items-center justify-center gap-2.5 px-7 py-4 rounded-xl font-bold text-base text-white bg-slate-800/90 hover:bg-slate-700/90 border border-cyan-500/40 hover:border-cyan-400 shadow-lg shadow-slate-950/50 transition-all duration-200 hover:-translate-y-0.5 cursor-pointer"
                >
                  <span className="text-cyan-300 font-mono">▦</span>
                  <span>Open Operations Console</span>
                </Link>
              </div>

              {/* Honest Engine Micro-Badges */}
              <div className="flex flex-wrap items-center gap-3 pt-4 border-t border-slate-800/80 text-xs text-slate-400 font-mono">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-slate-950/60 border border-slate-800">
                  <span className="text-cyan-400 font-bold">YOLOv8n</span> + ByteTrack
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-slate-950/60 border border-slate-800">
                  <span className="text-purple-400 font-bold">EasyOCR</span> ANPR
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-slate-950/60 border border-slate-800">
                  <span className="text-emerald-400 font-bold">e-Challan</span> Workflow
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-slate-950/60 border border-slate-800">
                  <span className="text-amber-400 font-bold">CPU ≠ GPU</span> Benchmarks
                </span>
              </div>
            </div>

            {/* Right Visual Illustration Column (Clearly marked DEMO) */}
            <div className="lg:col-span-6">
              <div className="relative rounded-2xl border border-slate-700/70 bg-[#090e1a] p-3 shadow-2xl shadow-black/80 overflow-hidden group">
                {/* Monitor Top Status Bar */}
                <div className="flex items-center justify-between px-3 py-2 bg-slate-950/90 rounded-t-xl border-b border-slate-800/90 text-xs font-mono">
                  <div className="flex items-center gap-2">
                    <span className="inline-block w-2.5 h-2.5 rounded-full bg-amber-400" />
                    <span className="text-amber-200 font-semibold tracking-wider">DEMO UI ILLUSTRATION</span>
                    <span className="text-slate-500 hidden sm:inline">| {pulseTime}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/40 text-[10px] font-extrabold tracking-wider">
                      DEMO · NOT LIVE
                    </span>
                    <button
                      type="button"
                      onClick={() => navigate('/camera')}
                      className="text-cyan-400 hover:text-cyan-300 flex items-center gap-1 text-[11px] transition-colors cursor-pointer"
                    >
                      <span>Live Desk</span>
                      <span>↗</span>
                    </button>
                  </div>
                </div>

                {/* Stylized UI guide illustration — NOT live CCTV footage */}
                <div className="relative h-64 sm:h-72 bg-gradient-to-b from-[#0c1424] via-[#09101d] to-[#040810] overflow-hidden rounded-b-xl border border-slate-800/60 flex items-center justify-center">
                  {/* Diagonal DEMO watermark */}
                  <div className="pointer-events-none select-none absolute inset-0 flex items-center justify-center z-10">
                    <span className="-rotate-12 px-5 py-1.5 rounded-lg border border-amber-400/35 bg-slate-950/55 text-amber-300/65 text-xs font-mono font-extrabold tracking-[0.25em] uppercase">
                      Sample Illustration
                    </span>
                  </div>

                  {/* Perspective Road Canvas */}
                  <div className="absolute inset-0 opacity-40">
                    <div className="absolute inset-0 [background:radial-gradient(#1e293b_1px,transparent_1px)] [background-size:16px_16px]" />
                    <div className="absolute top-[35%] inset-x-0 h-px bg-cyan-500/20" />
                    <div className="absolute top-[35%] left-1/2 -translate-x-1/2 w-0 h-0 border-l-[180px] border-l-transparent border-r-[180px] border-r-transparent border-b-[200px] border-b-slate-800/40" />
                    <div className="absolute top-[35%] left-1/2 -translate-x-1/2 w-1.5 h-full border-l-2 border-dashed border-amber-400/40" />
                  </div>

                  {/* Virtual Stop Line Indicator */}
                  <div className="absolute bottom-16 inset-x-0 flex items-center">
                    <div className="w-full h-0.5 bg-rose-500/80 shadow-[0_0_10px_rgba(244,63,94,0.8)]" />
                    <span className="absolute left-4 -top-5 px-2 py-0.5 rounded bg-rose-950/80 border border-rose-500/60 text-[10px] font-mono text-rose-300 uppercase tracking-widest">
                      Virtual Stop Line · Sample
                    </span>
                  </div>

                  {/* Sample Box 1 */}
                  <div className="absolute top-20 left-10 sm:left-16 w-32 h-24 border border-cyan-400/70 bg-cyan-500/10 rounded-md">
                    <div className="absolute -top-6 left-0 px-2 py-0.5 bg-cyan-600/85 text-white rounded text-[10px] font-mono font-bold">
                      DEMO · CAR
                    </div>
                  </div>

                  {/* Sample Box 2 */}
                  <div className="absolute bottom-20 right-10 sm:right-20 w-40 h-28 border-2 border-rose-500/80 bg-rose-500/10 rounded-md">
                    <div className="absolute -top-6 left-0 px-2 py-0.5 bg-rose-600/90 text-white rounded text-[10px] font-mono font-bold">
                      DEMO · RULE ALERT
                    </div>
                  </div>
                </div>

                {/* Real Backend Telemetry Strip (NO hardcoded fake numbers!) */}
                <div className="grid grid-cols-3 gap-2 p-3 bg-slate-950/80 rounded-b-xl border-t border-slate-800 text-center font-mono">
                  <div className="px-2 py-1.5 rounded-lg bg-slate-900/60 border border-slate-800/80">
                    <div className="text-[10px] text-slate-400 uppercase tracking-wider">Feed Status</div>
                    <div className={`text-sm font-bold ${backendOffline ? 'text-rose-400' : 'text-emerald-400'}`}>
                      {liveStats ? `${liveStats.camerasOnline}/${liveStats.camerasTotal} Online` : (backendOffline ? 'Offline' : '…')}
                    </div>
                  </div>
                  <div className="px-2 py-1.5 rounded-lg bg-slate-900/60 border border-slate-800/80">
                    <div className="text-[10px] text-slate-400 uppercase tracking-wider">Logged Records</div>
                    <div className="text-sm font-bold text-cyan-400">
                      {liveStats ? `${liveStats.totalViolations} Events` : '—'}
                    </div>
                  </div>
                  <div className="px-2 py-1.5 rounded-lg bg-slate-900/60 border border-slate-800/80">
                    <div className="text-[10px] text-slate-400 uppercase tracking-wider">Real OCR Conf</div>
                    <div className="text-sm font-bold text-purple-400">
                      {ocrConfidenceLabel}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Real Performance KPI Bar (replaces generic YOLO11 / 3-step placeholders) */}
        <section className="mt-12 grid grid-cols-2 md:grid-cols-4 gap-4">
          {bottomKpis.map((item) => (
            <div
              key={item.label}
              className="relative p-5 rounded-2xl border border-slate-800/80 bg-slate-900/40 backdrop-blur-md hover:border-slate-700 transition-colors"
            >
              <div className={`text-2xl sm:text-3xl font-extrabold font-mono tracking-tight ${item.accent}`}>
                {item.value}
              </div>
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-200 mt-1">
                {item.label}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                {item.detail}
              </div>
            </div>
          ))}
        </section>

        {/* Core Capabilities Section */}
        <section className="mt-20">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <span className="text-xs font-mono font-semibold uppercase tracking-widest text-cyan-400">
              OPERATIONAL SUITE
            </span>
            <h2 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight mt-2">
              Everything your enforcement command requires.
            </h2>
            <p className="text-sm sm:text-base text-slate-400 mt-3">
              Modular detection, tracking, enforcement, signal control, e-Challan, and privacy tools in one verified workspace.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {capabilities.map((item) => (
              <Link
                key={item.title}
                to={item.to}
                className={`group relative p-6 rounded-2xl border border-slate-800 bg-gradient-to-b from-slate-900/80 to-slate-950/80 hover:bg-slate-900 transition-all duration-300 hover:-translate-y-1 shadow-lg hover:shadow-2xl ${item.border} flex flex-col justify-between`}
              >
                <div>
                  <div className={`w-12 h-12 rounded-xl flex items-center justify-center border font-bold text-xl mb-4 ${item.iconColor}`}>
                    {item.icon}
                  </div>
                  <div className="text-xs font-mono text-cyan-300 font-semibold">{item.subtitle}</div>
                  <h3 className="text-lg font-bold text-white mt-1 group-hover:text-cyan-200 transition-colors">
                    {item.title}
                  </h3>
                  <p className="text-xs text-slate-400 mt-2.5 leading-relaxed">
                    {item.text}
                  </p>
                </div>
                <div className="mt-6 pt-4 border-t border-slate-800/80 flex items-center justify-between text-xs font-semibold text-cyan-400">
                  <span>Launch Module</span>
                  <span className="transition-transform group-hover:translate-x-1">→</span>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* Operational Workflow Section */}
        <section className="mt-24 p-8 sm:p-12 rounded-3xl border border-slate-800/80 bg-gradient-to-b from-slate-900/50 via-slate-900/20 to-slate-950/60 backdrop-blur-xl">
          <div className="flex flex-col md:flex-row md:items-end justify-between mb-10 pb-6 border-b border-slate-800">
            <div>
              <span className="text-xs font-mono font-semibold uppercase tracking-widest text-cyan-400">
                END-TO-END PIPELINE
              </span>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight mt-1">
                From video packet to compliance evidence.
              </h2>
            </div>
            <button
              type="button"
              onClick={() => navigate('/upload')}
              className="mt-4 md:mt-0 inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-400 hover:text-cyan-300 font-mono cursor-pointer"
            >
              <span>Test with custom footage</span>
              <span>→</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {workflowSteps.map((step) => (
              <div key={step.num} className="relative p-5 rounded-2xl bg-slate-950/50 border border-slate-800/80">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-2xl font-black text-slate-600">{step.num}</span>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-cyan-950/80 text-cyan-300 border border-cyan-800/40">
                    {step.tag}
                  </span>
                </div>
                <h4 className="text-base font-bold text-white mt-4">{step.title}</h4>
                <p className="text-xs text-slate-400 mt-2 leading-relaxed">{step.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Call to Action Banner */}
        <section className="mt-20 relative rounded-3xl border border-cyan-500/30 bg-gradient-to-r from-blue-950/60 via-slate-900/80 to-cyan-950/60 p-8 sm:p-12 text-center overflow-hidden">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(56,189,248,0.15),transparent_50%)]" />
          <div className="relative max-w-xl mx-auto space-y-4">
            <span className="inline-block px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-xs font-mono font-bold text-cyan-300">
              REAL-TIME LOCAL TRAFFIC INTELLIGENCE
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
              Ready to analyse real road surveillance?
            </h2>
            <p className="text-xs sm:text-sm text-slate-300">
              Upload authorized footage, inspect real detections and OCR confidence, and verify every record before issuing an e-Challan.
            </p>
            <div className="pt-2 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => navigate('/upload')}
                className="inline-flex items-center gap-2 px-8 py-3.5 rounded-xl font-bold text-sm text-slate-950 bg-gradient-to-r from-cyan-400 to-blue-400 hover:from-cyan-300 hover:to-blue-300 shadow-xl shadow-cyan-500/20 transition-all active:scale-[0.98] cursor-pointer"
              >
                <span>Launch Video Analysis</span>
                <span>→</span>
              </button>
              <Link
                to="/research"
                className="inline-flex items-center gap-2 px-7 py-3.5 rounded-xl font-bold text-sm text-white bg-slate-800/90 hover:bg-slate-700/90 border border-slate-600/70 transition-all"
              >
                <span>View Benchmarks</span>
              </Link>
            </div>
          </div>
        </section>
      </main>

      <Footer text="TrafficOS · AI Traffic Intelligence Platform" />
    </div>
  );
}
