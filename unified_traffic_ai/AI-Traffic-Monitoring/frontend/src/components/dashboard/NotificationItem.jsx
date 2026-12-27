import React from 'react';
import NotificationBadge from './NotificationBadge';

const itemContainer = (borderColor, isUnread) => ({
  padding: '14px 16px',
  marginBottom: '10px',
  borderLeft: `4px solid ${borderColor}`,
  background: isUnread ? '#f8fafc' : '#ffffff',
  borderRadius: '8px',
  display: 'flex',
  gap: '14px',
  alignItems: 'flex-start',
  boxShadow: '0 1px 2px rgba(15,23,42,0.05)',
  border: '1px solid #f1f5f9',
  transition: 'all 0.25s ease',
  cursor: 'pointer',
});

const iconBox = (bgColor, textColor) => ({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: '36px',
  height: '36px',
  borderRadius: '10px',
  background: bgColor,
  color: textColor,
  fontSize: '1.2rem',
  flexShrink: 0,
});

const contentBox = {
  flex: 1,
  display: 'flex',
  flexDirection: 'column',
  gap: '4px',
};

const titleHeader = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  gap: '8px',
};

const titleStyle = {
  margin: 0,
  fontSize: '0.925rem',
  fontWeight: 700,
  color: '#0f172a',
};

const metaStyle = {
  margin: 0,
  fontSize: '0.85rem',
  color: '#475569',
  fontWeight: 500,
};

const plateBadgeStyle = {
  display: 'inline-block',
  background: '#f1f5f9',
  border: '1px solid #cbd5e1',
  borderRadius: '4px',
  padding: '2px 6px',
  fontFamily: 'monospace',
  fontSize: '0.8rem',
  fontWeight: 700,
  color: '#1e293b',
  marginTop: '2px',
  letterSpacing: '0.5px',
};

const timeStyle = {
  margin: 0,
  fontSize: '0.75rem',
  color: '#94a3b8',
  fontWeight: 600,
};

const getTypeConfig = (type) => {
  const configs = {
    success: { border: '#10b981', bg: '#dcfce7', text: '#15803d', icon: '🟢', badgeLabel: 'Online' },
    warning: { border: '#d97706', bg: '#fef3c7', text: '#b45309', icon: '🟡', badgeLabel: 'Helmet' },
    danger: { border: '#ef4444', bg: '#fee2e2', text: '#b91c1c', icon: '🔴', badgeLabel: 'Triple' },
    critical: { border: '#f97316', bg: '#ffedd5', text: '#c2410c', icon: '🟠', badgeLabel: 'Speed' },
    info: { border: '#3b82f6', bg: '#dbeafe', text: '#1d4ed8', icon: '🔵', badgeLabel: 'AI Model' },
    system: { border: '#8b5cf6', bg: '#f3e8ff', text: '#6d28d9', icon: '🟣', badgeLabel: 'Report' },
    user: { border: '#64748b', bg: '#f1f5f9', text: '#334155', icon: '👤', badgeLabel: 'System' },
  };
  return configs[type] || configs.info;
};

function NotificationItem({ notification }) {
  const { type, title, message, time, isUnread = true } = notification;
  const config = getTypeConfig(type);

  // Regex to extract license plates (e.g. TN58AB1234)
  const plateMatch = message ? message.match(/[A-Z]{2}[0-9]{2}[A-Z]{1,2}[0-9]{4}/) : null;
  const plateNumber = plateMatch ? plateMatch[0] : null;
  const descriptionText = plateNumber ? message.replace(plateNumber, '').trim() : message;

  return (
    <div
      style={itemContainer(config.border, isUnread)}
      onMouseOver={(e) => {
        e.currentTarget.style.transform = 'translateY(-2px)';
        e.currentTarget.style.boxShadow = '0 4px 6px -1px rgba(15, 23, 42, 0.08)';
      }}
      onMouseOut={(e) => {
        e.currentTarget.style.transform = 'translateY(0)';
        e.currentTarget.style.boxShadow = '0 1px 2px rgba(15,23,42,0.05)';
      }}
    >
      <div style={iconBox(config.bg, config.text)}>{config.icon}</div>
      <div style={contentBox}>
        <div style={titleHeader}>
          <h4 style={titleStyle}>{title}</h4>
          <NotificationBadge type={type}>{config.badgeLabel}</NotificationBadge>
        </div>
        
        {descriptionText && <p style={metaStyle}>{descriptionText}</p>}
        {plateNumber && (
          <div>
            <span style={plateBadgeStyle}>🎫 {plateNumber}</span>
          </div>
        )}
        
        <p style={timeStyle}>🕒 {time}</p>
      </div>
    </div>
  );
}

export default NotificationItem;
