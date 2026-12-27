import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../services/api';
import AuthenticatedMedia from '../components/AuthenticatedMedia';
import { useAuthContext } from '../hooks/useAuthContext';
import './TrafficRules.css';

const STATUS_BADGE = {
  Draft: 'speed',
  Reviewed: 'wrong',
  Issued: 'red',
  Cancelled: 'speed',
};

export default function Challans() {
  const { user } = useAuthContext();
  const canEdit = ['Admin', 'Operator'].includes(user?.role);
  const isAdmin = user?.role === 'Admin';
  const [searchParams] = useSearchParams();

  const [challans, setChallans] = useState([]);
  const [summary, setSummary] = useState({ total: 0, draft: 0, reviewed: 0, issued: 0, cancelled: 0, totalFineAmount: 0 });
  const [violations, setViolations] = useState([]);
  const [selectedViolationId, setSelectedViolationId] = useState(searchParams.get('violationId') || '');
  const [filterStatus, setFilterStatus] = useState('All');
  const [search, setSearch] = useState('');
  const [active, setActive] = useState(null);
  const [editDraft, setEditDraft] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const loadAll = useCallback(async () => {
    setError('');
    try {
      const [cRes, vRes] = await Promise.all([
        api.get('/challans'),
        api.get('/violations'),
      ]);
      setChallans(cRes.data?.challans || []);
      setSummary(cRes.data?.summary || { total: 0, draft: 0, reviewed: 0, issued: 0, cancelled: 0, totalFineAmount: 0 });
      setViolations(Array.isArray(vRes.data) ? vRes.data : []);
    } catch {
      setError('Unable to load e-Challan drafts from port 5001.');
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const generateDraft = async () => {
    if (!selectedViolationId || !canEdit) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const res = await api.post('/challans/draft', { violationId: Number(selectedViolationId) });
      const created = res.data.challan;
      setMessage(res.data.duplicate ? `Existing draft opened: ${created.challanNumber}` : `Created e-Challan draft: ${created.challanNumber}`);
      setActive(created);
      setEditDraft({ ...created });
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.error || 'Could not generate e-Challan draft.');
    } finally {
      setBusy(false);
    }
  };

  const openReceipt = (item) => {
    setActive(item);
    setEditDraft({ ...item });
    setMessage('');
  };

  const saveChanges = async (overrideStatus) => {
    if (!editDraft || !canEdit) return;
    setBusy(true);
    setError('');
    try {
      const res = await api.put(`/challans/${editDraft.id}`, {
        plateNumber: editDraft.plateNumber,
        sectionCode: editDraft.sectionCode,
        fineAmount: Number(editDraft.fineAmount),
        notes: editDraft.notes,
        status: overrideStatus || editDraft.status,
      });
      setActive(res.data.challan);
      setEditDraft({ ...res.data.challan });
      setMessage(`Updated ${res.data.challan.challanNumber} (${res.data.challan.status}).`);
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to update e-Challan.');
    } finally {
      setBusy(false);
    }
  };

  const removeChallan = async (id) => {
    if (!isAdmin) return;
    try {
      await api.delete(`/challans/${id}`);
      if (active?.id === id) {
        setActive(null);
        setEditDraft(null);
      }
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to delete e-Challan.');
    }
  };

  const filtered = useMemo(() => (
    challans.filter((item) => {
      const q = search.trim().toLowerCase();
      const matchQ = !q || `${item.challanNumber} ${item.plateNumber} ${item.violationType} ${item.location}`.toLowerCase().includes(q);
      const matchS = filterStatus === 'All' || item.status === filterStatus;
      return matchQ && matchS;
    })
  ), [challans, search, filterStatus]);

  return (
    <div className="tr-page">
      <header className="tr-hero">
        <div>
          <span className="tr-eyebrow">
            <span className="tr-eyebrow-dot" />
            Enforcement Billing · Draft Receipt Workflow
          </span>
          <h1>e-Challan Draft Generation</h1>
          <p>
            Generate structured e-Challan drafts from real Violation Ledger records with Indian Motor Vehicles
            Act sections, editable fine verification, printable PDF receipts, and full audit history.
          </p>
        </div>
        <div className="tr-engine-badges">
          <span className="tr-engine-pill is-ready">SQLite Persisted</span>
          <span className="tr-engine-pill">Print / Save PDF Ready</span>
        </div>
      </header>

      {error && (
        <div role="alert" className="tr-error">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')}>×</button>
        </div>
      )}
      {message && (
        <div className="tr-progress" style={{ marginBottom: 18, color: '#a7f3d0', borderColor: 'rgba(52,211,153,0.4)', background: 'rgba(16,185,129,0.12)' }}>
          {message}
        </div>
      )}

      {/* KPI Strip */}
      <section className="tr-kpi-row">
        <article className="tr-kpi" style={{ '--kpi-accent': '#38bdf8' }}>
          <div className="tr-kpi-label">Total Challans</div>
          <div className="tr-kpi-val">{summary.total}</div>
          <div className="tr-kpi-sub">All recorded drafts</div>
        </article>
        <article className="tr-kpi" style={{ '--kpi-accent': '#fbbf24' }}>
          <div className="tr-kpi-label">Drafts Pending</div>
          <div className="tr-kpi-val" style={{ color: '#fcd34d' }}>{summary.draft}</div>
          <div className="tr-kpi-sub">Requires officer review</div>
        </article>
        <article className="tr-kpi" style={{ '--kpi-accent': '#fb923c' }}>
          <div className="tr-kpi-label">Reviewed</div>
          <div className="tr-kpi-val" style={{ color: '#fdba74' }}>{summary.reviewed}</div>
          <div className="tr-kpi-sub">Ready to issue</div>
        </article>
        <article className="tr-kpi" style={{ '--kpi-accent': '#34d399' }}>
          <div className="tr-kpi-label">Issued</div>
          <div className="tr-kpi-val" style={{ color: '#6ee7b7' }}>{summary.issued}</div>
          <div className="tr-kpi-sub">Approved notices</div>
        </article>
        <article className="tr-kpi" style={{ '--kpi-accent': '#a78bfa' }}>
          <div className="tr-kpi-label">Active Fine Total</div>
          <div className="tr-kpi-val" style={{ color: '#c4b5fd', fontSize: '1.35rem' }}>₹{summary.totalFineAmount.toLocaleString('en-IN')}</div>
          <div className="tr-kpi-sub">Excludes cancelled</div>
        </article>
      </section>

      {/* Draft Generator Bar */}
      {canEdit && (
        <section className="tr-panel" style={{ marginBottom: 22 }}>
          <div className="tr-section-head">
            <div>
              <span className="tr-eyebrow">New Draft</span>
              <h2>Create e-Challan from Violation Record</h2>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: 12, alignItems: 'end' }}>
            <div className="tr-field">
              <label htmlFor="ch-viol">Select Violation Ledger Record</label>
              <select id="ch-viol" value={selectedViolationId} onChange={(e) => setSelectedViolationId(e.target.value)}>
                <option value="">Choose a real recorded violation…</option>
                {violations.map((v) => (
                  <option key={v.id} value={v.id}>
                    #{v.id} — {v.licensePlate || v.vehicle} · {v.type} · {v.location} ({v.date})
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              className="tr-submit"
              style={{ width: 'auto', padding: '11px 22px' }}
              disabled={!selectedViolationId || busy}
              onClick={generateDraft}
            >
              Generate Draft →
            </button>
          </div>
        </section>
      )}

      <section className="tr-results-grid" style={{ alignItems: 'start' }}>
        {/* Queue Table */}
        <div className="tr-panel">
          <div className="tr-section-head">
            <div>
              <span className="tr-eyebrow">Challan Queue</span>
              <h2>e-Challan Records ({filtered.length})</h2>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input
                type="search"
                placeholder="Search plate or #..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{ padding: '7px 11px', borderRadius: 10, border: '1px solid rgba(51,65,85,0.85)', background: 'rgba(2,6,23,0.8)', color: '#f1f5f9', fontSize: 12 }}
              />
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                style={{ padding: '7px 11px', borderRadius: 10, border: '1px solid rgba(51,65,85,0.85)', background: 'rgba(2,6,23,0.8)', color: '#f1f5f9', fontSize: 12 }}
              >
                <option value="All">All Status</option>
                <option value="Draft">Draft</option>
                <option value="Reviewed">Reviewed</option>
                <option value="Issued">Issued</option>
                <option value="Cancelled">Cancelled</option>
              </select>
            </div>
          </div>

          {filtered.length === 0 ? (
            <p style={{ fontSize: 13, color: '#94a3b8', margin: 0 }}>
              No e-Challan drafts yet. Select a violation record above and click <strong>Generate Draft →</strong>.
            </p>
          ) : (
            <div className="tr-table-wrap">
              <table className="tr-table">
                <thead>
                  <tr>
                    <th>Challan No.</th>
                    <th>Plate / Vehicle</th>
                    <th>Offence</th>
                    <th>Fine</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((item) => (
                    <tr key={item.id}>
                      <td style={{ fontFamily: 'ui-monospace, monospace', color: '#7dd3fc' }}>{item.challanNumber}</td>
                      <td><strong>{item.plateNumber}</strong></td>
                      <td>{item.violationType}</td>
                      <td style={{ fontFamily: 'ui-monospace, monospace' }}>₹{Number(item.fineAmount).toLocaleString('en-IN')}</td>
                      <td><span className={`tr-viol-badge ${STATUS_BADGE[item.status] || 'speed'}`}>{item.status}</span></td>
                      <td>
                        <button type="button" className="tr-seg-btn is-active" style={{ padding: '5px 10px' }} onClick={() => openReceipt(item)}>
                          Open
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Receipt Inspector & Print View */}
        <aside className="tr-panel">
          {active && editDraft ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="tr-section-head" style={{ marginBottom: 4 }}>
                <div>
                  <span className="tr-eyebrow">Official Draft Notice</span>
                  <h2>{active.challanNumber}</h2>
                </div>
                <button type="button" className="tr-seg-btn is-active" onClick={() => window.print()}>
                  Print / PDF
                </button>
              </div>

              {(active.evidencePath || active.plateCropPath) && (
                <div style={{ borderRadius: 12, overflow: 'hidden', border: '1px solid rgba(51,65,85,0.75)', background: '#020617' }}>
                  <AuthenticatedMedia
                    path={active.evidencePath || active.plateCropPath}
                    alt={`Evidence for ${active.challanNumber}`}
                    style={{ width: '100%', maxHeight: 190, objectFit: 'cover', display: 'block' }}
                  />
                </div>
              )}

              <div className="tr-field">
                <label htmlFor="ed-plate">Vehicle / Plate Number</label>
                <input id="ed-plate" type="number" hidden />
                <input
                  id="ed-plate-text"
                  type="text"
                  disabled={!canEdit}
                  value={editDraft.plateNumber}
                  onChange={(e) => setEditDraft((prev) => ({ ...prev, plateNumber: e.target.value.toUpperCase() }))}
                  style={{ padding: '9px 11px', borderRadius: 10, border: '1px solid rgba(51,65,85,0.9)', background: 'rgba(2,6,23,0.82)', color: '#f1f5f9', fontSize: 13 }}
                />
              </div>

              <div className="tr-grid-2">
                <div className="tr-field">
                  <label htmlFor="ed-sec">MV Act Section</label>
                  <input
                    id="ed-sec"
                    type="text"
                    disabled={!canEdit}
                    value={editDraft.sectionCode}
                    onChange={(e) => setEditDraft((prev) => ({ ...prev, sectionCode: e.target.value }))}
                    style={{ padding: '9px 11px', borderRadius: 10, border: '1px solid rgba(51,65,85,0.9)', background: 'rgba(2,6,23,0.82)', color: '#f1f5f9', fontSize: 13 }}
                  />
                </div>
                <div className="tr-field">
                  <label htmlFor="ed-fine">Fine (₹ INR)</label>
                  <input
                    id="ed-fine"
                    type="number"
                    min="0"
                    disabled={!canEdit}
                    value={editDraft.fineAmount}
                    onChange={(e) => setEditDraft((prev) => ({ ...prev, fineAmount: Number(e.target.value) || 0 }))}
                  />
                </div>
              </div>

              <div className="tr-field">
                <label htmlFor="ed-notes">Officer Remarks</label>
                <textarea
                  id="ed-notes"
                  rows={2}
                  disabled={!canEdit}
                  value={editDraft.notes}
                  onChange={(e) => setEditDraft((prev) => ({ ...prev, notes: e.target.value }))}
                  style={{ padding: '9px 11px', borderRadius: 10, border: '1px solid rgba(51,65,85,0.9)', background: 'rgba(2,6,23,0.82)', color: '#f1f5f9', fontSize: 12 }}
                />
              </div>

              <div className="tr-meta-list">
                <div className="tr-meta-item"><span>Offence</span><strong>{active.violationType}</strong></div>
                <div className="tr-meta-item"><span>Location</span><strong>{active.location}</strong></div>
                <div className="tr-meta-item"><span>Prepared By</span><strong>{active.issuedByName}</strong></div>
                {active.violationId && (
                  <div className="tr-meta-item">
                    <span>Evidence Record</span>
                    <Link to={`/violations/${active.violationId}`} style={{ color: '#38bdf8', fontWeight: 700, textDecoration: 'none' }}>
                      #{active.violationId} →
                    </Link>
                  </div>
                )}
              </div>

              {canEdit && (
                <div className="tr-grid-2">
                  <button type="button" className="tr-seg-btn is-active" disabled={busy} onClick={() => saveChanges('Reviewed')}>Mark Reviewed</button>
                  <button type="button" className="tr-submit" disabled={busy} onClick={() => saveChanges('Issued')}>Approve &amp; Issue</button>
                  <button type="button" className="tr-seg-btn" disabled={busy} onClick={() => saveChanges(editDraft.status)}>Save Draft</button>
                  <button type="button" className="tr-btn-ghost" disabled={busy} onClick={() => saveChanges('Cancelled')}>Cancel Draft</button>
                </div>
              )}
              {isAdmin && (
                <button type="button" className="tr-btn-ghost" onClick={() => removeChallan(active.id)}>
                  Delete Record
                </button>
              )}
              <small style={{ fontSize: 11, color: '#64748b' }}>
                DRAFT notice — verify vehicle registration plate and source footage before official enforcement issuance.
              </small>
            </div>
          ) : (
            <p style={{ fontSize: 13, color: '#94a3b8', margin: 0 }}>
              Select an e-Challan draft from the queue to inspect evidence, edit fine/section details, approve status, or print a PDF notice.
            </p>
          )}
        </aside>
      </section>
    </div>
  );
}
