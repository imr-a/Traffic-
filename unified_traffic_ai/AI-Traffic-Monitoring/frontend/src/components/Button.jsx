const Button = ({ children, onClick, variant = 'primary', disabled = false }) => {
  const baseStyles = {
    border: 'none',
    borderRadius: '8px',
    padding: '10px 14px',
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: disabled ? 0.7 : 1,
    fontWeight: 600,
  };

  const variants = {
    primary: { background: '#2563eb', color: '#fff' },
    secondary: { background: '#e2e8f0', color: '#0f172a' },
    danger: { background: '#dc2626', color: '#fff' },
  };

  return (
    <button onClick={onClick} disabled={disabled} style={{ ...baseStyles, ...variants[variant] }}>
      {children}
    </button>
  );
};

export default Button;
