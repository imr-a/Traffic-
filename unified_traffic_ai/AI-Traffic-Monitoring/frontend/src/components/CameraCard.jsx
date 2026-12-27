const CameraCard = ({ name, location, status = 'Online', onClick }) => {
  return (
    <div style={styles.card} onClick={onClick}>
      <h4 style={styles.title}>{name}</h4>
      <p style={styles.location}>{location}</p>
      <span style={{ ...styles.status, ...(status === 'Offline' ? styles.offline : styles.online) }}>
        {status}
      </span>
    </div>
  );
};

const styles = {
  card: {
    padding: '16px',
    borderRadius: '12px',
    background: '#fff',
    boxShadow: '0 1px 3px rgba(15,23,42,0.1)',
    cursor: 'pointer',
  },
  title: { margin: '0 0 6px', fontSize: '1rem' },
  location: { margin: '0 0 10px', color: '#64748b' },
  status: { display: 'inline-block', padding: '4px 8px', borderRadius: '999px', fontSize: '0.8rem' },
  online: { background: '#dcfce7', color: '#166534' },
  offline: { background: '#fee2e2', color: '#991b1b' },
};

export default CameraCard;
