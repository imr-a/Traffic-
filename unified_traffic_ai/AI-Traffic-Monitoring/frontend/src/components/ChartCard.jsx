const ChartCard = ({ title, children }) => {
  return (
    <div style={styles.card}>
      <h4 style={styles.title}>{title}</h4>
      <div style={styles.content}>{children}</div>
    </div>
  );
};

const styles = {
  card: {
    padding: '16px',
    borderRadius: '12px',
    background: '#fff',
    boxShadow: '0 1px 3px rgba(15,23,42,0.1)',
  },
  title: { margin: '0 0 12px', fontSize: '1rem' },
  content: { minHeight: '160px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#64748b' },
};

export default ChartCard;
