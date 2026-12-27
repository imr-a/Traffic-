import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuthContext } from '../hooks/useAuthContext';
import api from '../services/api';
import './Users.css';

const roles = ['Admin', 'Operator', 'Viewer'];
const emptyForm = { name: '', email: '', password: '', role: 'Viewer' };
const initials = (name = '') => name.split(' ').filter(Boolean).map((part) => part[0]).join('').slice(0, 2).toUpperCase() || 'U';

const ROLE_MATRIX_ROWS = [
  ['Dashboard, Analytics & Research', true, true, true],
  ['Violation Ledger & Reports (view)', true, true, true],
  ['Video AI, Helmet, Rules & Plate OCR', true, true, false],
  ['Smart Signal & e-Challan Drafts', true, true, false],
  ['Privacy Redaction Studio', true, true, false],
  ['Cameras, Retention Purge & Users', true, false, false],
  ['System Settings & Policy Control', true, false, false],
];

export default function Users() {
  const { user: currentUser } = useAuthContext();
  const [users, setUsers] = useState([]);
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('All');
  const [editingUser, setEditingUser] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [copiedEmail, setCopiedEmail] = useState('');

  const copyEmail = (email) => {
    if (!email) return;
    navigator.clipboard?.writeText(email).catch(() => {});
    setCopiedEmail(email);
    window.setTimeout(() => setCopiedEmail((cur) => (cur === email ? '' : cur)), 1400);
  };

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await api.get('/users');
      setUsers(Array.isArray(response.data) ? response.data : []);
    } catch (requestError) {
      setUsers([]);
      setError(requestError.response?.data?.error || 'Live user directory is unavailable. Check backend connection.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const adminCount = users.filter((u) => u.role === 'Admin').length;
  const operatorCount = users.filter((u) => u.role === 'Operator').length;
  const viewerCount = users.filter((u) => u.role === 'Viewer').length;
  const adminSharePct = users.length ? Math.round((adminCount / users.length) * 100) : 0;

  const filtered = useMemo(() => {
    const value = query.trim().toLowerCase();
    return users.filter((u) => {
      const matchesQuery = !value || [u.name, u.email, u.role].some((entry) => entry?.toLowerCase().includes(value));
      const matchesRole = roleFilter === 'All'
        || (roleFilter === 'Standard' ? u.role !== 'Admin' : u.role === roleFilter);
      return matchesQuery && matchesRole;
    });
  }, [users, query, roleFilter]);

  const changeRole = async (target, role) => {
    setError('');
    try {
      const response = await api.put(`/users/${target.id}`, { role });
      setUsers((items) => items.map((item) => (item.id === target.id ? response.data.user : item)));
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'Unable to update this access role.');
    }
  };

  const openCreate = () => {
    setEditingUser({ mode: 'create' });
    setForm(emptyForm);
    setError('');
  };

  const openEdit = (target) => {
    setEditingUser(target);
    setForm({ name: target.name, email: target.email, password: '', role: target.role });
    setError('');
  };

  const closeModal = () => {
    setEditingUser(null);
    setForm(emptyForm);
  };

  const save = async (event) => {
    event.preventDefault();
    if (!form.name.trim() || !form.email.trim() || (editingUser?.mode === 'create' && !form.password.trim())) {
      setError(editingUser?.mode === 'create' ? 'Name, email, and password are required.' : 'Name and email are required.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      if (editingUser.mode === 'create') {
        const response = await api.post('/users', form);
        setUsers((items) => [...items, response.data.user]);
      } else {
        const response = await api.put(`/users/${editingUser.id}`, form);
        setUsers((items) => items.map((item) => (item.id === editingUser.id ? response.data.user : item)));
      }
      closeModal();
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'Unable to save this user.');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (target) => {
    if (confirmDeleteId !== target.id) {
      setConfirmDeleteId(target.id);
      return;
    }
    setConfirmDeleteId(null);
    setError('');
    try {
      await api.delete(`/users/${target.id}`);
      setUsers((items) => items.filter((item) => item.id !== target.id));
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'Unable to remove this user.');
    }
  };

  const exportCSV = () => {
    const rows = [['ID', 'Name', 'Email', 'Role'], ...users.map((u) => [u.id, u.name, u.email, u.role])];
    const link = document.createElement('a');
    link.href = `data:text/csv;charset=utf-8,${encodeURIComponent(rows.map((row) => row.map((cell) => `"${String(cell ?? '').replaceAll('"', '""')}"`).join(',')).join('\n'))}`;
    link.download = `traffic-platform-users-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
  };

  return (
    <main className="users-page">
      {/* Hero */}
      <section className="users-hero">
        <div>
          <p className="users-eyebrow">
            <i className="usr-live-dot" aria-hidden="true" />
            ACCESS CONTROL
          </p>
          <h1>Keep your operations team secure.</h1>
          <p>Manage user accounts and grant the right level of access to your traffic intelligence workspace.</p>
        </div>

        <div className="user-hero-status">
          <span>Directory status</span>
          <strong><i className="usr-live-dot" aria-hidden="true" /> Protected</strong>
          <small>Role-based access control</small>
        </div>
      </section>

      {/* Clickable Top-Accented KPI Cards */}
      <section className="user-kpis">
        <button
          type="button"
          className={`usr-kpi cyan ${roleFilter === 'All' ? 'selected' : ''}`}
          onClick={() => setRoleFilter('All')}
        >
          <div className="usr-kpi-top">
            <span className="usr-kpi-icon">♙</span>
            <small>Total members</small>
          </div>
          <strong>{users.length}</strong>
          <p>Active directory entries</p>
        </button>

        <button
          type="button"
          className={`usr-kpi violet ${roleFilter === 'Admin' ? 'selected' : ''}`}
          onClick={() => setRoleFilter((cur) => (cur === 'Admin' ? 'All' : 'Admin'))}
        >
          <div className="usr-kpi-top">
            <span className="usr-kpi-icon">◆</span>
            <small>Administrators</small>
          </div>
          <strong>{adminCount}</strong>
          <p>{adminSharePct}% of active directory</p>
          <div className="usr-kpi-meter" aria-hidden="true">
            <span style={{ width: `${adminSharePct}%` }} />
          </div>
        </button>

        <button
          type="button"
          className={`usr-kpi emerald ${roleFilter === 'Standard' ? 'selected' : ''}`}
          onClick={() => setRoleFilter((cur) => (cur === 'Standard' ? 'All' : 'Standard'))}
        >
          <div className="usr-kpi-top">
            <span className="usr-kpi-icon">✓</span>
            <small>Standard access</small>
          </div>
          <strong>{operatorCount + viewerCount}</strong>
          <p>{operatorCount} operator · {viewerCount} viewer</p>
        </button>

        <div className="usr-kpi amber static-kpi">
          <div className="usr-kpi-top">
            <span className="usr-kpi-icon">◉</span>
            <small>Policy status</small>
          </div>
          <strong className="word-metric">Current</strong>
          <p>Access roles synchronized</p>
        </div>
      </section>

      {/* Team Directory */}
      <section className="user-directory">
        <header className="directory-header">
          <div>
            <p className="users-eyebrow">TEAM DIRECTORY</p>
            <h2>People with platform access</h2>
            <span>{filtered.length} visible of {users.length} members</span>
          </div>
          <div className="directory-actions">
            <button type="button" className="export-users" onClick={exportCSV} disabled={!users.length}>
              ↓ Export CSV
            </button>
            <button type="button" className="add-user" onClick={openCreate}>
              ＋ Add member
            </button>
          </div>
        </header>

        <div className="directory-tools">
          <label className="user-search">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              placeholder="Search by name, email, or role…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            {query && (
              <button type="button" className="usr-clear-btn" onClick={() => setQuery('')} aria-label="Clear search">
                ×
              </button>
            )}
          </label>

          <div className="role-filter-pills" role="tablist">
            {[
              ['All', users.length],
              ['Admin', adminCount],
              ['Operator', operatorCount],
              ['Viewer', viewerCount],
            ].map(([label, count]) => (
              <button
                type="button"
                key={label}
                className={roleFilter === label ? 'active' : ''}
                onClick={() => setRoleFilter(label)}
              >
                {label} <b>{count}</b>
              </button>
            ))}
          </div>

          <button type="button" className="refresh-users" onClick={loadUsers} disabled={loading}>
            <span className={loading ? 'usr-spin' : ''}>↻</span> Refresh
          </button>
        </div>

        {error && (
          <div className="user-error" role="alert">
            <span>{error}</span>
            <button type="button" onClick={() => setError('')}>×</button>
          </div>
        )}

        <div className="user-table-wrap">
          <table>
            <thead>
              <tr>
                <th>Member</th>
                <th>Access role</th>
                <th>Account status</th>
                <th className="actions-col">Manage</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="4" className="user-loading">Loading user directory…</td>
                </tr>
              ) : filtered.map((member) => {
                const isSelf = currentUser?.email && member.email?.toLowerCase() === currentUser.email.toLowerCase();
                const isConfirming = confirmDeleteId === member.id;
                return (
                  <tr key={member.id}>
                    <td>
                      <div className="member-cell">
                        <span className={`avatar avatar-${member.role.toLowerCase()}`}>
                          {initials(member.name)}
                        </span>
                        <div>
                          <div className="member-name-row">
                            <strong>{member.name}</strong>
                            {isSelf && <span className="you-badge">You</span>}
                          </div>
                          <button
                            type="button"
                            className="usr-email-copy"
                            onClick={() => copyEmail(member.email)}
                            title="Click to copy email"
                          >
                            {copiedEmail === member.email ? 'Copied!' : member.email}
                          </button>
                        </div>
                      </div>
                    </td>
                    <td>
                      <select
                        className={`role-select role-${member.role.toLowerCase()}`}
                        value={member.role}
                        disabled={isSelf}
                        title={isSelf ? 'Cannot downgrade your own active account' : 'Change access role'}
                        onChange={(event) => changeRole(member, event.target.value)}
                      >
                        {roles.map((role) => (
                          <option key={role}>{role}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <span className="account-active"><i /> Active</span>
                    </td>
                    <td>
                      <div className="user-row-actions">
                        <button type="button" className="edit-user-btn" onClick={() => openEdit(member)}>
                          Edit
                        </button>
                        {!isSelf && (
                          <button
                            type="button"
                            className={`delete-user ${isConfirming ? 'confirming' : ''}`}
                            onClick={() => remove(member)}
                            onBlur={() => confirmDeleteId === member.id && setConfirmDeleteId(null)}
                          >
                            {isConfirming ? 'Confirm?' : 'Remove'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!loading && !filtered.length && (
                <tr>
                  <td colSpan="4" className="user-loading">No members match the current search or filter.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Compact RBAC Permission Matrix */}
      <section className="usr-matrix-panel">
        <div className="usr-matrix-head">
          <div>
            <p className="users-eyebrow">RBAC MATRIX</p>
            <h3>Role Permissions Overview</h3>
          </div>
          <span className="usr-matrix-hint">Server-enforced JWT role checks</span>
        </div>
        <div className="usr-matrix-scroll">
          <table className="usr-matrix-table">
            <thead>
              <tr>
                <th>Module / Capability</th>
                <th className="col-admin">Admin</th>
                <th className="col-operator">Operator</th>
                <th className="col-viewer">Viewer</th>
              </tr>
            </thead>
            <tbody>
              {ROLE_MATRIX_ROWS.map(([label, a, o, v]) => (
                <tr key={label}>
                  <td>{label}</td>
                  <td><span className={a ? 'mx-yes' : 'mx-no'}>{a ? '✓' : '—'}</span></td>
                  <td><span className={o ? 'mx-yes' : 'mx-no'}>{o ? '✓' : '—'}</span></td>
                  <td><span className={v ? 'mx-yes' : 'mx-no'}>{v ? '✓' : '—'}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Add / Edit Modal */}
      {editingUser && (
        <div className="user-modal-backdrop" onMouseDown={closeModal}>
          <form className="user-modal" onSubmit={save} onMouseDown={(event) => event.stopPropagation()}>
            <button type="button" className="user-modal-close" onClick={closeModal}>×</button>
            <p className="users-eyebrow">{editingUser.mode === 'create' ? 'NEW TEAM MEMBER' : 'EDIT ACCESS PROFILE'}</p>
            <h2>{editingUser.mode === 'create' ? 'Add a team member' : `Edit ${editingUser.name}`}</h2>
            <p className="modal-sub">Set account details and select the appropriate permissions for this workspace.</p>
            <div className="user-form-grid">
              <label>
                Full name
                <input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="e.g. Jane Doe" />
              </label>
              <label>
                Email address
                <input required type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} placeholder="jane@company.com" />
              </label>
              {editingUser.mode === 'create' && (
                <label className="form-full">
                  Temporary password
                  <input required type="password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} placeholder="Create a secure password" />
                </label>
              )}
              <label>
                Access role
                <select value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })}>
                  {roles.map((role) => (
                    <option key={role}>{role}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="role-notice">
              <i>i</i>
              <span>
                <strong>{form.role} permissions</strong>
                <small>
                  {form.role === 'Admin'
                    ? 'Can manage users, system configuration, and all operations.'
                    : form.role === 'Operator'
                      ? 'Can monitor feeds, investigate incidents, and generate reports.'
                      : 'Can view dashboard data and approved incident records.'}
                </small>
              </span>
            </div>
            <div className="user-modal-actions">
              <button type="button" className="btn-cancel" onClick={closeModal}>Cancel</button>
              <button className="btn-save" disabled={saving}>
                {saving ? 'Saving…' : editingUser.mode === 'create' ? 'Create member' : 'Save changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
