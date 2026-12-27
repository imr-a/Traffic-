import { useState } from 'react';

const containerStyle = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
  gap: '20px',
  marginBottom: '24px',
};

const chartCardStyle = {
  background: '#fff',
  borderRadius: '12px',
  padding: '20px',
  boxShadow: '0 1px 3px rgba(15,23,42,0.1)',
};

const chartHeaderStyle = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  marginBottom: '16px',
  paddingBottom: '12px',
  borderBottom: '1px solid #e2e8f0',
  position: 'relative',
};

const chartTitleStyle = {
  margin: 0,
  fontSize: '1rem',
  fontWeight: 700,
  color: '#0f172a',
};

const chartDropdownStyle = {
  position: 'absolute',
  top: '100%',
  right: '0',
  marginTop: '8px',
  minWidth: '180px',
  background: '#ffffff',
  border: '1px solid #e2e8f0',
  borderRadius: '10px',
  boxShadow: '0 15px 35px rgba(15, 23, 42, 0.12)',
  zIndex: 10,
  padding: '10px',
};

const chartDropdownItemStyle = {
  padding: '8px 10px',
  borderRadius: '8px',
  cursor: 'default',
  fontSize: '0.85rem',
  color: '#334155',
  marginBottom: '4px',
};

const chartDropdownHeadingStyle = {
  margin: '0 0 8px',
  fontSize: '0.85rem',
  color: '#0f172a',
  fontWeight: 700,
};

const chartMenuStyle = {
  background: 'none',
  border: 'none',
  color: '#64748b',
  cursor: 'pointer',
  fontSize: '1.2rem',
};

const barContainerStyle = {
  display: 'flex',
  alignItems: 'flex-end',
  gap: '12px',
  height: '200px',
  justifyContent: 'space-around',
  padding: '20px 8px 0',
};

const barStyle = (percentage) => ({
  flex: 1,
  background: 'linear-gradient(180deg, #1d4ed8 0%, #2563eb 100%)',
  borderRadius: '8px 8px 0 0',
  height: `${Math.max(percentage * 2, 20)}px`,
  transition: 'all 0.3s ease',
  cursor: 'pointer',
  position: 'relative',
});

const barLabelStyle = {
  textAlign: 'center',
  marginTop: '8px',
  fontSize: '0.75rem',
  color: '#64748b',
  fontWeight: 600,
};

const legendStyle = {
  display: 'grid',
  gridTemplateColumns: '1fr 1fr',
  gap: '12px',
  marginTop: '16px',
  paddingTop: '12px',
  borderTop: '1px solid #e2e8f0',
};

const legendItemStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: '8px',
  fontSize: '0.85rem',
  color: '#64748b',
};

const legendColorStyle = (color) => ({
  width: '12px',
  height: '12px',
  borderRadius: '50%',
  background: color,
});

const pieContainerStyle = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  height: '200px',
  position: 'relative',
};

const pieChartStyle = {
  width: '120px',
  height: '120px',
  borderRadius: '50%',
  background: 'conic-gradient(#ef4444 0deg 75deg, #f59e0b 75deg 180deg, #10b981 180deg 300deg, #3b82f6 300deg 360deg)',
  boxShadow: 'inset 0 0 0 30px #fff, 0 4px 12px rgba(15,23,42,0.1)',
};

const statRowStyle = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  padding: '8px 0',
  fontSize: '0.85rem',
};

const statLabelStyle = {
  color: '#64748b',
};

const statValueStyle = (color) => ({
  fontWeight: 700,
  color: color,
});

function Charts() {
  const [openMenuId, setOpenMenuId] = useState(null);

  const weeklyData = [
    { id: 'weekly', day: 'Mon', value: 45 },
    { day: 'Tue', value: 52 },
    { day: 'Wed', value: 38 },
    { day: 'Thu', value: 65 },
    { day: 'Fri', value: 58 },
    { day: 'Sat', value: 42 },
    { day: 'Sun', value: 55 },
  ];

  const maxValue = Math.max(...weeklyData.map(d => d.value));

  const toggleMenu = (id) => setOpenMenuId(openMenuId === id ? null : id);

  return (
    <div style={containerStyle}>
      {/* Weekly Violations Bar Chart */}
      <div style={chartCardStyle}>
        <div style={chartHeaderStyle}>
          <h3 style={chartTitleStyle}>📊 Weekly Violations</h3>
          <button onClick={() => toggleMenu('weekly')} style={chartMenuStyle} aria-label="Show weekly violations menu">
            ⋮
          </button>
          {openMenuId === 'weekly' && (
            <div style={chartDropdownStyle}>
              <p style={chartDropdownHeadingStyle}>Weekly violations terms</p>
              <div style={chartDropdownItemStyle}>Helmet violations</div>
              <div style={chartDropdownItemStyle}>Speed violations</div>
              <div style={chartDropdownItemStyle}>Triple riding</div>
              <div style={chartDropdownItemStyle}>Location alerts</div>
            </div>
          )}
        </div>
        <div style={barContainerStyle}>
          {weeklyData.map((data) => (
            <div key={data.day}>
              <div
                style={barStyle(data.value / maxValue)}
                onMouseOver={(e) => e.currentTarget.style.opacity = '0.8'}
                onMouseOut={(e) => e.currentTarget.style.opacity = '1'}
                title={`${data.day}: ${data.value}`}
              />
              <div style={barLabelStyle}>{data.day}</div>
            </div>
          ))}
        </div>
        <div style={legendStyle}>
          <div style={legendItemStyle}>
            <div style={legendColorStyle('#ef4444')} />
            <span>High Priority</span>
          </div>
          <div style={legendItemStyle}>
            <div style={legendColorStyle('#10b981')} />
            <span>Low Priority</span>
          </div>
        </div>
      </div>

      {/* Violation Distribution Pie Chart */}
      <div style={chartCardStyle}>
        <div style={chartHeaderStyle}>
          <h3 style={chartTitleStyle}>🥧 Violation Distribution</h3>
          <button onClick={() => toggleMenu('distribution')} style={chartMenuStyle} aria-label="Show distribution terms menu">
            ⋮
          </button>
          {openMenuId === 'distribution' && (
            <div style={chartDropdownStyle}>
              <p style={chartDropdownHeadingStyle}>Distribution terms</p>
              <div style={chartDropdownItemStyle}>Helmet</div>
              <div style={chartDropdownItemStyle}>Speed</div>
              <div style={chartDropdownItemStyle}>Triple riding</div>
              <div style={chartDropdownItemStyle}>Other</div>
            </div>
          )}
        </div>
        <div style={pieContainerStyle}>
          <div style={pieChartStyle} />
        </div>
        <div style={legendStyle}>
          <div style={legendItemStyle}>
            <div style={legendColorStyle('#ef4444')} />
            <span>Helmet</span>
          </div>
          <div style={legendItemStyle}>
            <div style={legendColorStyle('#f59e0b')} />
            <span>Speed</span>
          </div>
          <div style={legendItemStyle}>
            <div style={legendColorStyle('#10b981')} />
            <span>Triple</span>
          </div>
          <div style={legendItemStyle}>
            <div style={legendColorStyle('#3b82f6')} />
            <span>Other</span>
          </div>
        </div>
      </div>

      {/* Detection Accuracy */}
      <div style={chartCardStyle}>
        <div style={chartHeaderStyle}>
          <h3 style={chartTitleStyle}>✅ Detection Accuracy</h3>
          <button onClick={() => toggleMenu('accuracy')} style={chartMenuStyle} aria-label="Show accuracy terms menu">
            ⋮
          </button>
          {openMenuId === 'accuracy' && (
            <div style={chartDropdownStyle}>
              <p style={chartDropdownHeadingStyle}>Accuracy terms</p>
              <div style={chartDropdownItemStyle}>Correct detections</div>
              <div style={chartDropdownItemStyle}>Incorrect detections</div>
              <div style={chartDropdownItemStyle}>YOLOv8 confidence</div>
              <div style={chartDropdownItemStyle}>Validation score</div>
            </div>
          )}
        </div>
        <div style={{ textAlign: 'center', padding: '20px' }}>
          <div style={{ fontSize: '3rem', fontWeight: 800, color: '#10b981', marginBottom: '12px' }}>
            98.5%
          </div>
          <p style={{ margin: '0 0 20px', color: '#64748b', fontSize: '0.9rem' }}>
            YOLOv8 Detection Rate
          </p>
          <div style={barContainerStyle}>
            <div style={{ ...barStyle(98.5 / 100), background: 'linear-gradient(180deg, #10b981 0%, #059669 100%)' }} />
          </div>
        </div>
        <div style={legendStyle}>
          <div style={statRowStyle}>
            <span style={statLabelStyle}>Correct</span>
            <span style={statValueStyle('#10b981')}>2,547</span>
          </div>
          <div style={statRowStyle}>
            <span style={statLabelStyle}>Incorrect</span>
            <span style={statValueStyle('#ef4444')}>42</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default Charts;
