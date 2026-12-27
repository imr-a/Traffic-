import React from 'react';
import { Link } from 'react-router-dom';
import NotificationItem from './NotificationItem';

const panelStyle = {
  background: '#ffffff',
  borderRadius: '16px',
  padding: '24px',
  boxShadow: '0 4px 6px -1px rgba(15, 23, 42, 0.05), 0 2px 4px -2px rgba(15, 23, 42, 0.05)',
  border: '1px solid #f1f5f9',
  marginBottom: '24px',
};

const headerStyle = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  marginBottom: '20px',
  paddingBottom: '14px',
  borderBottom: '1px solid #f1f5f9',
};

const titleStyle = {
  margin: 0,
  fontSize: '1.15rem',
  fontWeight: 800,
  color: '#0f172a',
  display: 'flex',
  alignItems: 'center',
  gap: '8px',
};

const viewAllButtonStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '4px',
  color: '#2563eb',
  textDecoration: 'none',
  fontSize: '0.85rem',
  fontWeight: 700,
  transition: 'color 0.2s ease',
  cursor: 'pointer',
  background: 'none',
  border: 'none',
  padding: 0,
};

const emptyState = {
  textAlign: 'center',
  padding: '30px 20px',
  color: '#64748b',
};

const emptyIcon = {
  fontSize: '2.5rem',
  marginBottom: '10px',
};

function NotificationPanel({ notifications = [], maxItems = 5 }) {
  const displayedNotifications = notifications.slice(0, maxItems);

  return (
    <div style={panelStyle}>
      <div style={headerStyle}>
        <h3 style={titleStyle}>
          <span>🔔</span> Notifications
        </h3>
        <Link to="/notifications" style={viewAllButtonStyle}>
          View All →
        </Link>
      </div>

      {displayedNotifications.length > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          {displayedNotifications.map((notif) => (
            <NotificationItem key={notif.id} notification={notif} />
          ))}
        </div>
      ) : (
        <div style={emptyState}>
          <div style={emptyIcon}>🎉</div>
          <p style={{ margin: '0 0 4px', fontWeight: 600, fontSize: '0.9rem', color: '#334155' }}>
            All caught up!
          </p>
          <p style={{ margin: 0, fontSize: '0.8rem', color: '#64748b' }}>
            No new violations or alerts.
          </p>
        </div>
      )}
    </div>
  );
}

export default NotificationPanel;
