const Notification = ({ message, type = 'info' }) => {
  const tone = {
    info: { background: '#eff6ff', color: '#1d4ed8' },
    success: { background: '#f0fdf4', color: '#166534' },
    error: { background: '#fef2f2', color: '#b91c1c' },
  };

  return <div style={{ ...styles.box, ...tone[type] }}>{message}</div>;
};

const styles = {
  box: {
    padding: '10px 12px',
    borderRadius: '8px',
    marginBottom: '12px',
    fontSize: '0.95rem',
  },
};

export default Notification;
