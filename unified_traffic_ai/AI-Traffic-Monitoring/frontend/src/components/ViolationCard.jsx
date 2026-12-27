const ViolationCard = ({ title, detail, severity = 'Medium' }) => {
  return (
    <div style={styles.card}>
      <div style={styles.header}>
        <h4 style={styles.title}>{title}</h4>
        <span style={{ ...styles.badge, ...(severity === 'High' ? styles.high : styles.default) }}>{severity}</span>
      </div>
      <p style={styles.detail}>{detail}</p>
    </div>
  );
};

const styles = {
  card: {
    padding: '14px',
    borderRadius: '12px',
    background: '#fff1f2',
    border: '1px solid #fecdd3',
  },
  header: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' },
  title: { margin: 0, fontSize: '0.95rem' },
  detail: { margin: '8px 0 0', color: '#475569' },
  badge: { padding: '4px 8px', borderRadius: '999px', fontSize: '0.75rem' },
  high: { background: '#fee2e2', color: '#b91c1c' },
  default: { background: '#fef3c7', color: '#92400e' },
};

export default ViolationCard;
