import { Link } from 'react-router-dom';
import { useAuthContext } from '../hooks/useAuthContext';
import './Profile.css';

const accessCopy = {
  Viewer: 'You can view operational dashboards, reports, alerts, evidence, and violation records.',
  Operator: 'You can review incidents, update case workflow, and use the evidence-analysis workspace.',
  Admin: 'You can manage users, cameras, workspace settings, and all operational workflows.',
};

export default function Profile() {
  const { user } = useAuthContext();
  const role = user?.role || 'Viewer';
  const initial = (user?.name || 'U').slice(0, 1).toUpperCase();
  return <main className="profile-page">
    <section className="profile-hero"><div><p>ACCOUNT PROFILE</p><h1>Your workspace access</h1><span>Review your account identity and current role permissions.</span></div><div className="profile-role-badge"><i>●</i><strong>{role}</strong><small>Access is managed by an administrator</small></div></section>
    <section className="profile-grid"><article className="profile-card identity-card"><div className="profile-avatar">{initial}</div><div><p>Signed-in user</p><h2>{user?.name || 'Workspace user'}</h2><span>{user?.email || 'No email address available'}</span></div></article><article className="profile-card"><p className="profile-label">ROLE PERMISSIONS</p><h2>{role} access</h2><p className="profile-copy">{accessCopy[role] || accessCopy.Viewer}</p><div className="readonly-note"><i>⌁</i><span><strong>Read-only profile</strong><small>Account details and role changes are controlled through the platform administrator.</small></span></div></article></section>
    <section className="profile-card profile-actions"><div><p className="profile-label">WORKSPACE</p><h2>Continue working</h2><span>Return to the operational dashboard or browse your available information.</span></div><div><Link to="/dashboard">Open dashboard →</Link>{role === 'Admin' && <Link className="profile-secondary" to="/settings">Manage settings</Link>}</div></section>
  </main>;
}
