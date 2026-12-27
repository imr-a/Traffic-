const containerStyle = {
  marginBottom: '24px',
};

const sectionTitleStyle = {
  fontSize: '1.3rem',
  fontWeight: 700,
  marginBottom: '16px',
  color: '#0f172a',
};

const gridStyle = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
  gap: '16px',
};

const cardStyle = {
  background: '#fff',
  borderRadius: '16px',
  boxShadow: '0 1px 3px rgba(15,23,42,0.1)',
  padding: '20px',
  minHeight: '140px',
};

const cardHeader = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  marginBottom: '14px',
};

const cardTitle = {
  margin: 0,
  fontSize: '1rem',
  fontWeight: 700,
  color: '#0f172a',
};

const cardStatus = {
  fontSize: '0.9rem',
  fontWeight: 600,
  color: '#10b981',
};

const rowStyle = {
  display: 'flex',
  justifyContent: 'space-between',
  gap: '10px',
  marginBottom: '10px',
};

const labelStyle = {
  color: '#64748b',
  fontSize: '0.9rem',
};

const valueStyle = {
  fontWeight: 700,
  color: '#0f172a',
  fontSize: '0.95rem',
};

const statCircleStyle = (color) => ({
  display: 'inline-block',
  width: '10px',
  height: '10px',
  borderRadius: '50%',
  background: color,
  marginRight: '8px',
});

function DetectionStatus() {
  const statusCards = [
    {
      title: 'AI Model',
      lines: [
        { label: 'Model', value: 'YOLOv8' },
        { label: 'Status', value: 'Running', status: 'online' },
        { label: 'Version', value: 'v8n' },
      ],
    },
    {
      title: 'Helmet Detection',
      lines: [
        { label: 'State', value: 'Active' },
        { label: 'Confidence', value: '95%' },
      ],
    },
    {
      title: 'Triple Riding',
      lines: [
        { label: 'State', value: 'Active' },
        { label: 'Confidence', value: '93%' },
      ],
    },
    {
      title: 'Speed Detection',
      lines: [
        { label: 'State', value: 'Active' },
        { label: 'Confidence', value: '92%' },
      ],
    },
    {
      title: 'Camera Status',
      lines: [
        { label: 'Connection', value: 'Online', status: 'online' },
        { label: 'FPS', value: '30 FPS' },
        { label: 'Resolution', value: '1920 × 1080' },
      ],
    },
    {
      title: 'System Performance',
      lines: [
        { label: 'CPU Usage', value: '42%' },
        { label: 'GPU Usage', value: '65%' },
        { label: 'RAM Usage', value: '5.1 GB' },
      ],
    },
  ];

  const getStatusColor = (status) => {
    if (status === 'online') return '#10b981';
    if (status === 'offline') return '#ef4444';
    return '#64748b';
  };

  return (
    <div style={containerStyle}>
      <h2 style={sectionTitleStyle}>🤖 AI Detection Status</h2>
      <div style={gridStyle}>
        {statusCards.map((card) => (
          <div key={card.title} style={cardStyle}>
            <div style={cardHeader}>
              <h3 style={cardTitle}>{card.title}</h3>
              {card.lines.some((line) => line.status) && (
                <span style={cardStatus}>Live</span>
              )}
            </div>
            {card.lines.map((line) => (
              <div key={line.label} style={rowStyle}>
                <span style={labelStyle}>{line.label}</span>
                <span style={{ ...valueStyle, color: line.status ? getStatusColor(line.status) : '#0f172a' }}>
                  {line.status ? (
                    <><span style={statCircleStyle(getStatusColor(line.status))} />{line.value}</>
                  ) : (
                    line.value
                  )}
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export default DetectionStatus;
