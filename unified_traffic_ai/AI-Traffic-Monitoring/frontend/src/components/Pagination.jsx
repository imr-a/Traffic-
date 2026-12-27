const Pagination = ({ currentPage = 1, totalPages = 1, onPageChange }) => {
  const pages = Array.from({ length: totalPages }, (_, i) => i + 1);

  return (
    <div style={styles.container}>
      <button onClick={() => onPageChange?.(Math.max(1, currentPage - 1))} style={styles.button}>
        Prev
      </button>
      {pages.map((page) => (
        <button
          key={page}
          onClick={() => onPageChange?.(page)}
          style={{ ...styles.button, ...(page === currentPage ? styles.active : {}) }}
        >
          {page}
        </button>
      ))}
      <button onClick={() => onPageChange?.(Math.min(totalPages, currentPage + 1))} style={styles.button}>
        Next
      </button>
    </div>
  );
};

const styles = {
  container: { display: 'flex', gap: '8px', alignItems: 'center', marginTop: '12px' },
  button: {
    border: '1px solid #d1d5db',
    background: '#fff',
    padding: '6px 10px',
    borderRadius: '6px',
    cursor: 'pointer',
  },
  active: { background: '#2563eb', color: '#fff', borderColor: '#2563eb' },
};

export default Pagination;
