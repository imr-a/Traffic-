export const isEmailValid = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || '');

export const isPasswordStrong = (password) => {
  return password && password.length >= 6;
};

export const validateLoginForm = ({ email, password }) => {
  const errors = {};

  if (!isEmailValid(email)) {
    errors.email = 'Enter a valid email address';
  }

  if (!isPasswordStrong(password)) {
    errors.password = 'Password must be at least 6 characters';
  }

  return errors;
};
