import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import Footer from '../components/Footer';
import './About.css';

const capabilities = [
  {
    icon: '◉',
    cls: 'cyan',
    num: '01',
    title: 'Real-time monitoring',
    description: 'Camera feeds, endpoint health checks, and tactical heatmaps surface road activity as it happens.',
    to: '/cameras',
    linkText: 'Camera Network →',
  },
  {
    icon: '⬡',
    cls: 'emerald',
    num: '02',
    title: 'ANPR & Plate Detection',
    description: 'YOLO plate detection and EasyOCR extract zoomed plate crops and annotated vehicle frames from any video.',
    to: '/plate-detection',
    linkText: 'Plate Detection →',
  },
  {
    icon: '◎',
    cls: 'violet',
    num: '03',
    title: 'Live Traffic Heatmap',
    description: 'Visualize real-time camera zone incident density and generate YOLOv8n congestion heatmaps on video.',
    to: '/heatmap',
    linkText: 'Traffic Heatmap →',
  },
  {
    icon: '▤',
    cls: 'amber',
    num: '04',
    title: 'Audit-ready reporting',
    description: 'Turn verified ledger records into CSV, PDF, and JSON summaries with role-aware access control.',
    to: '/reports',
    linkText: 'Compliance Reports →',
  },
];

const technologies = [
  ['React', 'Operator Interface'],
  ['Vite', 'Build System'],
  ['Flask', 'REST Application API'],
  ['YOLOv8n', 'Vehicle & Plate Vision'],
  ['EasyOCR', 'License Plate OCR'],
  ['OpenCV', 'Frame & Heatmap Processing'],
  ['SQLite', 'Persistent Ledger DB'],
  ['Python', 'AI Runtime'],
];

const lifecycle = [
  ['01', 'Capture', 'A live camera stream or uploaded road video enters the intake workspace.'],
  ['02', 'Analyze', 'YOLO detects vehicles and plates while OpenCV generates annotated frames and heatmaps.'],
  ['03', 'Review', 'Detections are stored in the Violation Ledger with crop previews for human verification.'],
  ['04', 'Act', 'Teams triage alerts, track hotspots, and export audit-ready compliance reports.'],
];

export default function About() {
  const [stats, setStats] = useState(null);

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      api.get('/cameras'),
      api.get('/violations'),
      api.get('/notifications?unread=true'),
    ]).then(([cRes, vRes, nRes]) => {
      if (!active) return;
      if (cRes.status === 'fulfilled' || vRes.status === 'fulfilled') {
        const cams = cRes.status === 'fulfilled' && Array.isArray(cRes.value.data) ? cRes.value.data : [];
        const vios = vRes.status === 'fulfilled' && Array.isArray(vRes.value.data) ? vRes.value.data : [];
        const notes = nRes.status === 'fulfilled' && Array.isArray(nRes.value.data) ? nRes.value.data : [];
        setStats({
          onlineCameras: cams.filter((c) => String(c.status).toLowerCase() === 'online').length,
          totalCameras: cams.length,
          violations: vios.length,
          unread: notes.length,
        });
      }
    });
    return () => { active = false; };
  }, []);

  return (
    <main className="about-page">
      {/* Hero */}
      <section className="about-hero">
        <div className="about-hero-copy">
          <p className="about-eyebrow">
            <i className="about-pulse" aria-hidden="true" />
            TRAFFIC INTELLIGENCE PLATFORM
          </p>
          <h1>Better visibility for safer roads.</h1>
          <p>
            AI Traffic Monitoring connects camera networks, YOLOv8n video analysis, automatic plate detection, live heatmaps, and audit-ready reporting in one clear workspace.
          </p>
          <div className="about-hero-actions">
            <Link className="about-btn-primary" to="/dashboard">Open dashboard →</Link>
            <Link className="about-btn-secondary" to="/upload">Analyse a video</Link>
            <Link className="about-btn-secondary" to="/plate-detection">Plate Detection</Link>
            <Link className="about-btn-secondary" to="/heatmap">Traffic Heatmap</Link>
          </div>
        </div>

        {/* Fixed Radar Graphic (label cleanly below ring + rotating sweep) */}
        <div className="about-radar-wrap">
          <div className="about-radar" aria-hidden="true">
            <div className="radar-sweep" />
            <div className="radar-ring ring-outer" />
            <div className="radar-ring ring-mid" />
            <div className="radar-ring ring-inner" />
            <div className="radar-cross h" />
            <div className="radar-cross v" />
            <span className="radar-center">◎</span>
            <i className="radar-point point-one" />
            <i className="radar-point point-two" />
            <i className="radar-point point-three" />
          </div>
          <div className="radar-caption">
            <strong><i className="about-pulse" aria-hidden="true" /> Live signal</strong>
            <span>Monitoring network</span>
          </div>
        </div>
      </section>

      {/* Live Operations Strip */}
      <section className="about-metrics">
        <article className="about-metric-card cyan">
          <span>{stats ? `${stats.onlineCameras}/${stats.totalCameras}` : '01'}</span>
          <div>
            <strong>{stats ? 'Cameras online' : 'Video intelligence'}</strong>
            <p>{stats ? 'Connected surveillance feeds' : 'AI-assisted traffic analysis'}</p>
          </div>
        </article>
        <article className="about-metric-card emerald">
          <span>{stats ? stats.violations : '02'}</span>
          <div>
            <strong>{stats ? 'Detections logged' : 'Unified workflow'}</strong>
            <p>{stats ? 'Stored in Violation Ledger' : 'Capture to report in one platform'}</p>
          </div>
        </article>
        <article className="about-metric-card amber">
          <span>{stats ? stats.unread : '03'}</span>
          <div>
            <strong>{stats ? 'Unread alerts' : 'Operator ready'}</strong>
            <p>{stats ? 'Pending triage in Alert Center' : 'Designed for incident review'}</p>
          </div>
        </article>
      </section>

      {/* Intro */}
      <section className="about-intro">
        <div>
          <p className="about-eyebrow">THE PLATFORM</p>
          <h2>Built around the operational moment.</h2>
        </div>
        <p>
          Traffic operations teams need more than raw camera footage. This platform connects live detection, license plate verification, congestion heatmaps, and compliance reporting so the next step is always clear.
        </p>
      </section>

      {/* Clickable Capability Cards */}
      <section className="capability-grid">
        {capabilities.map((item) => (
          <Link to={item.to} className={`capability-card ${item.cls}`} key={item.title}>
            <div className="cap-top">
              <span className="capability-icon">{item.icon}</span>
              <p>{item.num}</p>
            </div>
            <h3>{item.title}</h3>
            <span className="cap-desc">{item.description}</span>
            <strong className="cap-link">{item.linkText}</strong>
          </Link>
        ))}
      </section>

      {/* System Design & Flow */}
      <section className="architecture-section">
        <div className="architecture-copy">
          <p className="about-eyebrow">SYSTEM DESIGN</p>
          <h2>A connected workflow, not another dashboard.</h2>
          <p>
            Every module supports a real end-to-end monitoring path: ingest video or live streams, run YOLO &amp; EasyOCR consistently, review real evidence frames, and export verified records.
          </p>
          <div className="tech-stack">
            {technologies.map(([name, detail]) => (
              <div key={name}>
                <i aria-hidden="true" />
                <div>
                  <strong>{name}</strong>
                  <span>{detail}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="workflow-card">
          <header>
            <span>OPERATIONAL FLOW</span>
            <span className="flow-live"><i className="about-pulse" aria-hidden="true" /> Live</span>
          </header>
          <div className="workflow-steps">
            {lifecycle.map(([number, title, description]) => (
              <div className="workflow-step" key={number}>
                <b>{number}</b>
                <div>
                  <strong>{title}</strong>
                  <p>{description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Commitment */}
      <section className="about-commitment">
        <div>
          <p className="about-eyebrow">OUR APPROACH</p>
          <h2>Technology that supports accountable decisions.</h2>
          <p>
            Observed events are captured with traceable source frames and cropped license plates. AI output assists operator review — it never replaces human judgment.
          </p>
        </div>
        <div className="commitment-points">
          <div>
            <i>✓</i>
            <span>
              <strong>Evidence-led workflows</strong>
              <small>Every ledger record keeps its captured frame and plate crop visible during review.</small>
            </span>
          </div>
          <div>
            <i>✓</i>
            <span>
              <strong>Configurable controls</strong>
              <small>Adjust detection confidence, camera feeds, and alert routing to suit operations.</small>
            </span>
          </div>
          <div>
            <i>✓</i>
            <span>
              <strong>Clear reporting</strong>
              <small>Export structured CSV, PDF, and JSON summaries for follow-up and audit needs.</small>
            </span>
          </div>
        </div>
      </section>

      <Footer text="AI Traffic Monitoring · Intelligent traffic operations" />
    </main>
  );
}
