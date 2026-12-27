const Navbar = ({ title = 'Traffic Monitor', userName = 'Admin', onMenuToggle }) => {
  return (
    <nav style={styles.navbar}>
      <div style={styles.left}>
        <button onClick={onMenuToggle} style={styles.menuButton} aria-label="Toggle sidebar">
          ☰
        </button>
        <h2 style={styles.title}>{title}</h2>
      </div>
      <div style={styles.right}>
        <span style={styles.userName}>{userName}</span>
      </div>
    </nav>
  );
};

const styles = {
  navbar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '16px 24px',
    background: '#111827',
    color: '#f9fafb',
    borderBottom: '1px solid #374151',
  },
  left: { display: 'flex', alignItems: 'center', gap: '12px' },
  title: { margin: 0, fontSize: '1.1rem' },
  menuButton: {
    border: 'none',
    background: '#1f2937',
    color: '#fff',
    padding: '8px 10px',
    borderRadius: '8px',
    cursor: 'pointer',
  },
  right: { display: 'flex', alignItems: 'center' },
  userName: { fontWeight: 600 },
};

export default Navbar;
