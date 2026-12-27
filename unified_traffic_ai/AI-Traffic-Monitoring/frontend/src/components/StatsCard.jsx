const StatsCard = ({ title, value, change, icon = '•' }) => {
  return (
    <div style={styles.card}>
      <div style={styles.header}>
        <span style={styles.icon}>{icon}</span>
        <h4 style={styles.title}>{title}</h4>
      </div>
      <p style={styles.value}>{value}</p>
      <span style={styles.change}>{change}</span>
    </div>
  );
};

const styles = {
  card: {
    padding: '16px',
    background: '#fff',
    borderRadius: '12px',
    boxShadow: '0 1px 3px rgba(15,23,42,0.1)',
    minWidth: '180px',
  },
  header: { display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' },
  icon: { fontSize: '1rem' },
  title: { margin: 0, fontSize: '0.95rem', color: '#64748b' },
  value: { margin: '0 0 6px', fontSize: '1.4rem', fontWeight: 700, color: '#0f172a' },
  change: { fontSize: '0.9rem', color: '#16a34a' },
};

export default StatsCard;
