const panelStyle = {
  background: '#fff',
  borderRadius: '12px',
  padding: '20px',
  boxShadow: '0 1px 3px rgba(15,23,42,0.1)',
  marginBottom: '24px',
};

const headerStyle = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  marginBottom: '16px',
  paddingBottom: '12px',
  borderBottom: '1px solid #e2e8f0',
};

const titleStyle = {
  margin: 0,
  fontSize: '1.1rem',
  fontWeight: 700,
  color: '#0f172a',
};

const viewAllButtonStyle = {
  background: 'none',
  border: 'none',
  color: '#1d4ed8',
  cursor: 'pointer',
  fontSize: '0.9rem',
  fontWeight: 600,
};

const tableStyle = {
  width: '100%',
  borderCollapse: 'collapse',
};

const theadStyle = {
  background: '#f8fafc',
};

const thStyle = {
  padding: '12px 8px',
  textAlign: 'left',
  fontSize: '0.85rem',
  fontWeight: 700,
  color: '#64748b',
  borderBottom: '2px solid #e2e8f0',
};

const tbodyStyle = {};

const trStyle = {
  borderBottom: '1px solid #e2e8f0',
  transition: 'all 0.3s ease',
};

const trHoverStyle = {
  ...trStyle,
  background: '#f8fafc',
};

const tdStyle = {
  padding: '12px 8px',
  fontSize: '0.9rem',
  color: '#0f172a',
};

const severityBadge = (severity) => {
  const colors = {
    High: { bg: '#fee2e2', color: '#991b1b', border: '#fecaca' },
    Medium: { bg: '#fef3c7', color: '#92400e', border: '#fde68a' },
    Low: { bg: '#dcfce7', color: '#166534', border: '#bbf7d0' },
  };
  const style = colors[severity] || colors.Low;
  return {
    display: 'inline-block',
    background: style.bg,
    color: style.color,
    padding: '4px 8px',
    borderRadius: '4px',
    fontSize: '0.8rem',
    fontWeight: 600,
    border: `1px solid ${style.border}`,
  };
};

const emptyState = {
  textAlign: 'center',
  padding: '24px',
  color: '#64748b',
};

function RecentViolations({ violations = [], limit = 5 }) {
  const navigate = useNavigate();
  const displayViolations = violations.slice(0, limit);

  return (
    <div style={panelStyle}>
      <div style={headerStyle}>
        <h3 style={titleStyle}>🚨 Recent Violations</h3>
        <button type="button" style={viewAllButtonStyle} onClick={() => navigate('/violations')}>View All →</button>
      </div>

      {displayViolations.length > 0 ? (
        <div style={{ overflowX: 'auto' }}>
          <table style={tableStyle}>
            <thead style={theadStyle}>
              <tr>
                <th style={thStyle}>Type</th>
                <th style={thStyle}>Vehicle</th>
                <th style={thStyle}>Location</th>
                <th style={thStyle}>Severity</th>
                <th style={thStyle}>Time</th>
              </tr>
            </thead>
            <tbody style={tbodyStyle}>
              {displayViolations.map((violation) => (
                <tr
                  key={violation.id}
                  style={trStyle}
                  onMouseOver={(e) => Object.assign(e.currentTarget.style, trHoverStyle)}
                  onMouseOut={(e) => Object.assign(e.currentTarget.style, trStyle)}
                >
                  <td style={tdStyle}>
                    <span style={{ fontWeight: 600 }}>{violation.type}</span>
                  </td>
                  <td style={tdStyle}>{violation.vehicle}</td>
                  <td style={tdStyle}>{violation.location}</td>
                  <td style={tdStyle}>
                    <span style={severityBadge(violation.severity)}>{violation.severity}</span>
                  </td>
                  <td style={{ ...tdStyle, color: '#94a3b8', fontSize: '0.85rem' }}>{violation.time}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div style={emptyState}>
          <p>No violations recorded</p>
        </div>
      )}
    </div>
  );
}

export default RecentViolations;
import { useNavigate } from 'react-router-dom';
