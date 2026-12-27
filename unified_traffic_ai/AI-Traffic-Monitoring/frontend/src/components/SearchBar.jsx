const SearchBar = ({ placeholder = 'Search...', value, onChange }) => {
  return (
    <input
      type="text"
      placeholder={placeholder}
      value={value}
      onChange={(e) => onChange?.(e.target.value)}
      style={styles.input}
    />
  );
};

const styles = {
  input: {
    width: '100%',
    padding: '10px 12px',
    border: '1px solid #d1d5db',
    borderRadius: '8px',
    outline: 'none',
  },
};

export default SearchBar;
