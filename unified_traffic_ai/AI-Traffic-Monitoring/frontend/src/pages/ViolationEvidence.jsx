import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api from '../services/api';
import AuthenticatedMedia from '../components/AuthenticatedMedia';
import LicensePlateReview from '../components/LicensePlateReview';
import './ViolationEvidence.css';

export default function ViolationEvidence() {
  const { id } = useParams();
  const [record, setRecord] = useState(null);
  const [caseData, setCaseData] = useState(null);
  const [audit, setAudit] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([api.get(`/violations/${id}`), api.get(`/violations/${id}/case`)])
      .then(([violation, workflow]) => {
        if (!active) return;
        setRecord(violation.data);
        setCaseData(workflow.data.case);
        setAudit(workflow.data.audit || []);
      })
      .catch((reason) => active && setError(reason.response?.data?.error || 'Unable to load the evidence record.'));
    return () => { active = false; };
  }, [id]);

  if (error) return <main className="evidence-page"><div className="evidence-error">{error}<Link to="/violations">Return to records</Link></div></main>;
  if (!record) return <main className="evidence-page"><p className="evidence-loading">Loading evidence record…</p></main>;
  const hasMedia = Boolean(record.evidencePath || record.plateCropPath);

  return <main className="evidence-page">
    <header className="evidence-head"><div><Link className="back-ledger" to="/violations">← Violation records</Link><p className="evidence-kicker">CASE EVIDENCE · #{record.id}</p><h1>{record.type}</h1><p>Review the source linkage, event context, and operator workflow before proceeding with any enforcement decision.</p></div><div className="case-badge"><span>Case status</span><strong>{caseData?.status || record.caseStatus || 'New'}</strong><small>{caseData?.assignedUserName ? `Assigned to ${caseData.assignedUserName}` : 'Unassigned'}</small></div></header>
    <section className="evidence-layout">
      <div className="evidence-main">
        <article className="evidence-viewer"><header><span><i /> SOURCE EVIDENCE</span><small>{hasMedia ? 'Captured detection asset' : 'No linked media asset'}</small></header>{record.evidencePath ? <AuthenticatedMedia path={record.evidencePath} alt={`Evidence for ${record.type}`} /> : record.plateCropPath ? <AuthenticatedMedia path={record.plateCropPath} alt={`Plate crop for ${record.licensePlate || record.vehicle}`} /> : <div className="evidence-empty"><span>▧</span><h2>No annotated media is linked</h2><p>This ledger record has no attached image or video. Run Plate Detection or analyse authorized footage to produce a reviewable asset.</p><Link to="/plate-detection">Open plate detection →</Link></div>}</article>
        <article className="evidence-context"><span className="evidence-kicker">EVENT CONTEXT</span><div className="context-grid"><div><small>Vehicle / plate</small><strong>{record.licensePlate || record.vehicle || 'Unidentified'}</strong></div><div><small>Location</small><strong>{record.location || 'Not recorded'}</strong></div><div><small>Recorded timestamp</small><strong>{record.timestamp || record.date || 'Not recorded'}</strong></div><div><small>Speed observation</small><strong>{record.speed || 'Not recorded'}</strong></div><div><small>Detection confidence</small><strong>{record.plateConfidence != null ? `${Math.round(record.plateConfidence * 100)}%` : 'Not recorded'}</strong></div><div><small>Detection source</small><strong>{record.plateSource || 'Live analysis'}</strong></div></div></article>
      </div>
      <aside className="evidence-side">
        <LicensePlateReview violation={record} onViolationUpdate={setRecord} />
        <article><span className="evidence-kicker">CASE WORKFLOW</span><h2>Review assignment</h2><dl><div><dt>Status</dt><dd>{caseData?.status || 'New'}</dd></div><div><dt>Case priority</dt><dd>{caseData?.priority || record.severity || 'Medium'}</dd></div><div><dt>Assigned operator</dt><dd>{caseData?.assignedUserName || 'Unassigned'}</dd></div><div><dt>Review due date</dt><dd>{caseData?.dueDate || 'Not scheduled'}</dd></div><div><dt>Last updated</dt><dd>{caseData?.updatedAt ? new Date(caseData.updatedAt).toLocaleString() : 'No workflow update'}</dd></div></dl><Link className="manage-case" to="/violations">Manage case workflow →</Link><Link className="manage-case" style={{ marginTop: 8, background: 'linear-gradient(90deg, #38bdf8, #3b82f6)', color: '#020617', fontWeight: 800, display: 'block', textAlign: 'center', borderRadius: 10, padding: '9px 12px', textDecoration: 'none' }} to={`/challans?violationId=${record.id}`}>Draft e-Challan →</Link></article>
        <article><span className="evidence-kicker">OPERATOR NOTES</span><p className="operator-note-copy">{caseData?.note || 'No operator note has been recorded.'}</p></article>
        <article className="audit-panel"><span className="evidence-kicker">AUDIT TRAIL</span>{audit.length ? audit.map((entry) => <div key={entry.id}><strong>{entry.action}</strong><small>{entry.actorName} · {new Date(entry.createdAt).toLocaleString()}</small><p>{entry.detail}</p></div>) : <p>No server-side case changes recorded yet.</p>}</article>
      </aside>
    </section>
  </main>;
}
