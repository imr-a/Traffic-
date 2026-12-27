const Loader = ({ label = 'Loading...' }) => {
  return (
    <div style={styles.container}>
      <div style={styles.spinner} />
      <p style={styles.label}>{label}</p>
    </div>
  );
};

const styles = {
  container: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '32px',
    gap: '12px',
  },
  spinner: {
    width: '42px',
    height: '42px',
    border: '4px solid #dbeafe',
    borderTop: '4px solid #2563eb',
    borderRadius: '50%',
    animation: 'spin 1s linear infinite',
  },
  label: { margin: 0, color: '#475569' },
};

export default Loader;
