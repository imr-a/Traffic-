const Sidebar = ({ items = [], activeKey = '', onNavigate }) => {
  return (
    <aside style={styles.sidebar}>
      <h3 style={styles.heading}>Menu</h3>
      <ul style={styles.list}>
        {items.map((item) => (
          <li key={item.key} style={styles.item}>
            <button
              onClick={() => onNavigate?.(item.key)}
              style={{
                ...styles.button,
                ...(activeKey === item.key ? styles.activeButton : {}),
              }}
            >
              {item.label}
            </button>
          </li>
        ))}
      </ul>
    </aside>
  );
};

const styles = {
  sidebar: {
    width: '240px',
    minHeight: '100vh',
    background: '#0f172a',
    color: '#f8fafc',
    padding: '20px 16px',
  },
  heading: { margin: '0 0 16px', fontSize: '1rem' },
  list: { listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: '8px' },
  item: { margin: 0 },
  button: {
    width: '100%',
    textAlign: 'left',
    border: 'none',
    background: 'transparent',
    color: '#e2e8f0',
    padding: '10px 12px',
    borderRadius: '8px',
    cursor: 'pointer',
  },
  activeButton: {
    background: '#2563eb',
    color: '#fff',
  },
};

export default Sidebar;
