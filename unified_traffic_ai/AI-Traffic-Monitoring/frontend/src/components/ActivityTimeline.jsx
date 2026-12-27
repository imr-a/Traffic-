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
};

const viewAllButtonStyle = {
  background: 'none',
  border: 'none',
  color: '#2563eb',
  cursor: 'pointer',
  fontSize: '0.85rem',
  fontWeight: 700,
};

const timelineStyle = {
  position: 'relative',
  paddingLeft: '24px',
  marginTop: '10px',
};

const timelineDot = (color) => ({
  position: 'absolute',
  left: '-30px',
  top: '4px',
  width: '12px',
  height: '12px',
  borderRadius: '50%',
  background: color,
  border: '3px solid #ffffff',
  boxShadow: `0 0 0 3px ${color}20`,
  zIndex: 1,
});

const timelineConnector = {
  position: 'absolute',
  left: '-25px',
  top: '16px',
  width: '2px',
  height: 'calc(100% + 12px)',
  background: '#e2e8f0',
};

const timelineContentStyle = {
  background: '#f8fafc',
  padding: '12px 16px',
  borderRadius: '10px',
  border: '1px solid #f1f5f9',
  transition: 'all 0.2s ease',
  cursor: 'pointer',
};

const timelineTitle = {
  margin: '0 0 4px',
  fontSize: '0.9rem',
  fontWeight: 700,
  color: '#0f172a',
};

const timelineDesc = {
  margin: '0 0 6px',
  fontSize: '0.825rem',
  color: '#64748b',
  fontWeight: 500,
};

const timelineTime = {
  margin: 0,
  fontSize: '0.75rem',
  color: '#94a3b8',
  fontWeight: 700,
  display: 'flex',
  alignItems: 'center',
  gap: '4px',
};

const emptyState = {
  textAlign: 'center',
  padding: '24px',
  color: '#64748b',
};

const getColorByType = (type) => {
  const colors = {
    success: '#10b981',
    warning: '#f59e0b',
    danger: '#ef4444',
    critical: '#f97316',
    info: '#3b82f6',
  };
  return colors[type] || '#64748b';
};

function ActivityTimeline({ activities = [] }) {
  const defaultActivities = [
    { id: 1, title: 'Camera Started', desc: 'System initialized and cameras online', time: '09:00 AM', type: 'success' },
    { id: 2, title: 'Helmet Violation', desc: 'Rider without helmet detected at North Gate', time: '09:20 AM', type: 'warning' },
    { id: 3, title: 'Triple Riding', desc: 'Three occupants on motorcycle at Market Area', time: '09:40 AM', type: 'danger' },
    { id: 4, title: 'Speed Violation', desc: 'Vehicle clocked exceeding speed limit on Highway 7', time: '10:10 AM', type: 'critical' },
    { id: 5, title: 'Report Generated', desc: 'Daily traffic statistics report generated successfully', time: '11:00 AM', type: 'info' },
  ];

  const displayActivities = activities.length > 0 ? activities : defaultActivities;

  return (
    <div style={panelStyle}>
      <div style={headerStyle}>
        <h3 style={titleStyle}>⏱️ Activity Timeline</h3>
        <button style={viewAllButtonStyle}>Refresh ⟳</button>
      </div>

      {displayActivities.length > 0 ? (
        <div style={timelineStyle}>
          {displayActivities.map((activity, index) => {
            const color = getColorByType(activity.type);
            return (
              <div key={activity.id} style={{ marginBottom: '20px', position: 'relative' }}>
                {index < displayActivities.length - 1 && (
                  <div style={timelineConnector} />
                )}
                <div style={timelineDot(color)} />
                <div 
                  style={timelineContentStyle}
                  onMouseOver={(e) => {
                    e.currentTarget.style.transform = 'translateX(2px)';
                    e.currentTarget.style.background = '#ffffff';
                    e.currentTarget.style.boxShadow = '0 4px 6px -1px rgba(15, 23, 42, 0.04)';
                  }}
                  onMouseOut={(e) => {
                    e.currentTarget.style.transform = 'translateX(0)';
                    e.currentTarget.style.background = '#f8fafc';
                    e.currentTarget.style.boxShadow = 'none';
                  }}
                >
                  <div style={timelineTitle}>{activity.title}</div>
                  <div style={timelineDesc}>{activity.desc}</div>
                  <div style={timelineTime}>
                    <span>🕒</span> {activity.time}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div style={emptyState}>
          <p>No activities yet</p>
        </div>
      )}
    </div>
  );
}

export default ActivityTimeline;
