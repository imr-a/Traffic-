import React from 'react';

const badgeColors = {
  success: { bg: '#dcfce7', dot: '#10b981', text: '#15803d' },
  warning: { bg: '#fef3c7', dot: '#d97706', text: '#b45309' },
  danger: { bg: '#fee2e2', dot: '#ef4444', text: '#b91c1c' },
  critical: { bg: '#ffedd5', dot: '#f97316', text: '#c2410c' },
  info: { bg: '#dbeafe', dot: '#3b82f6', text: '#1d4ed8' },
  system: { bg: '#f3e8ff', dot: '#8b5cf6', text: '#6d28d9' },
  user: { bg: '#f1f5f9', dot: '#64748b', text: '#334155' },
};

function NotificationBadge({ type = 'info', children }) {
  const current = badgeColors[type] || badgeColors.info;

  const containerStyle = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    padding: '4px 10px',
    borderRadius: '12px',
    background: current.bg,
    color: current.text,
    fontSize: '0.75rem',
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
    border: `1px solid ${current.dot}20`,
  };

  const dotStyle = {
    width: '6px',
    height: '6px',
    borderRadius: '50%',
    background: current.dot,
    display: 'inline-block',
    boxShadow: `0 0 0 2px ${current.dot}30`,
  };

  return (
    <span style={containerStyle}>
      <span style={dotStyle} className={`badge-pulse-${type}`} />
      {children}
    </span>
  );
}

export default NotificationBadge;
