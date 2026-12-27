import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { register as registerUser } from '../services/authService';

const pageStyle = {
  minHeight: '100vh',
  display: 'flex',
  background: 'var(--bg-app)',
  color: 'var(--text-primary)',
  fontFamily: 'Inter, Arial, sans-serif',
  transition: 'background-color 0.3s ease, color 0.3s ease',
};

const leftSection = {
  flex: 1,
  background: 'linear-gradient(135deg, #0f172a 0%, #2563eb 100%)',
  display: 'flex',
  flexDirection: 'column',
  justifyContent: 'space-between',
  padding: '60px 40px',
  color: '#fff',
  minHeight: '100vh',
};

const brandSection = {
  display: 'flex',
  alignItems: 'center',
  gap: '16px',
  marginBottom: '60px',
};

const brandLogo = {
  fontSize: '2.5rem',
  fontWeight: 800,
};

const brandText = {
  fontSize: '1.5rem',
  fontWeight: 700,
};

const rightSection = {
  flex: 1,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: '40px',
  background: 'var(--bg-card)',
  transition: 'background-color 0.3s ease',
};

const formContainer = {
  width: '100%',
  maxWidth: '420px',
};

const formTitle = {
  fontSize: '2rem',
  fontWeight: 800,
  color: 'var(--text-primary)',
  marginBottom: '8px',
};

const formSubtitle = {
  fontSize: '0.95rem',
  color: 'var(--text-secondary)',
  marginBottom: '32px',
};

const formGroup = {
  marginBottom: '16px',
};

const labelStyle = {
  display: 'block',
  fontSize: '0.9rem',
  fontWeight: 600,
  color: 'var(--text-primary)',
  marginBottom: '8px',
};

const inputStyle = {
  width: '100%',
  padding: '12px 16px',
  fontSize: '0.95rem',
  border: '2px solid var(--border-color)',
  borderRadius: '8px',
  background: 'var(--bg-app)',
  color: 'var(--text-primary)',
  transition: 'all 0.3s ease',
  boxSizing: 'border-box',
  outline: 'none',
};

const buttonStyle = {
  width: '100%',
  padding: '12px',
  fontSize: '1rem',
  fontWeight: 600,
  color: '#fff',
  background: 'linear-gradient(135deg, #1d4ed8 0%, #2563eb 100%)',
  border: 'none',
  borderRadius: '8px',
  cursor: 'pointer',
  transition: 'all 0.3s ease',
};

const messageStyle = (type) => ({
  padding: '12px 16px',
  borderRadius: '8px',
  marginBottom: '20px',
  fontSize: '0.9rem',
  fontWeight: 500,
  background: type === 'error' ? '#fee2e2' : '#dcfce7',
  color: type === 'error' ? '#991b1b' : '#166534',
  border: `1px solid ${type === 'error' ? '#fecaca' : '#bbf7d0'}`,
});

function Register() {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);
  const [focusedField, setFocusedField] = useState(null);

  const handleRegister = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!name || !email || !password || !confirmPassword) {
      setError('Please fill in all input fields');
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError('Please enter a valid email address');
      return;
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters long');
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    setLoading(true);
    try {
      await registerUser({ name, email, password, role: 'Viewer' });
      setSuccess('Account created successfully! Redirecting to sign in...');
      setTimeout(() => navigate('/login'), 800);
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'Unable to create the account. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={pageStyle}>
      {/* Left Section */}
      <div style={leftSection}>
        <div>
          <div style={brandSection}>
            <div style={brandLogo}>T</div>
            <div>
              <div style={brandText}>TrafficOS</div>
              <div style={{ fontSize: '0.85rem', color: '#e2e8f0', fontWeight: 400 }}>Traffic operations workspace</div>
            </div>
          </div>
          <div style={{ marginTop: '40px' }}>
            <h2 style={{ fontSize: '1.5rem', fontWeight: 700, marginBottom: '16px' }}>Request workspace access</h2>
            <p style={{ fontSize: '0.95rem', color: '#e2e8f0', lineHeight: 1.6 }}>
              Create a viewer profile for your authorized traffic-operations workspace. Access levels are managed by an administrator.
            </p>
          </div>
        </div>
        <div style={{ color: '#e2e8f0', fontSize: '0.85rem' }}>
          <p style={{ margin: 0 }}>Role-aware access · administrator-managed permissions</p>
        </div>
      </div>

      {/* Right Section */}
      <div style={rightSection}>
        <div style={formContainer}>
          <h1 style={formTitle}>Create an operator profile</h1>
          <p style={formSubtitle}>Your new profile starts with Viewer access. An administrator can update permissions after review.</p>

          {error && <div style={messageStyle('error')}>⚠️ {error}</div>}
          {success && <div style={messageStyle('success')}>✅ {success}</div>}

          <form onSubmit={handleRegister}>
            <div style={formGroup}>
              <label htmlFor="reg-name" style={labelStyle}>Full Name</label>
              <input
                id="reg-name"
                type="text"
                placeholder="Enter your name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                onFocus={() => setFocusedField('name')}
                onBlur={() => setFocusedField(null)}
                style={{
                  ...inputStyle,
                  borderColor: focusedField === 'name' ? '#2563eb' : 'var(--border-color)',
                  boxShadow: focusedField === 'name' ? '0 0 0 3px rgba(37, 99, 235, 0.15)' : 'none',
                }}
              />
            </div>

            <div style={formGroup}>
              <label htmlFor="reg-email" style={labelStyle}>Email Address</label>
              <input
                id="reg-email"
                type="email"
                placeholder="Enter email address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onFocus={() => setFocusedField('email')}
                onBlur={() => setFocusedField(null)}
                style={{
                  ...inputStyle,
                  borderColor: focusedField === 'email' ? '#2563eb' : 'var(--border-color)',
                  boxShadow: focusedField === 'email' ? '0 0 0 3px rgba(37, 99, 235, 0.15)' : 'none',
                }}
              />
            </div>

            <div style={formGroup}>
              <label htmlFor="reg-pass" style={labelStyle}>Password</label>
              <input
                id="reg-pass"
                type="password"
                placeholder="Min 6 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onFocus={() => setFocusedField('password')}
                onBlur={() => setFocusedField(null)}
                style={{
                  ...inputStyle,
                  borderColor: focusedField === 'password' ? '#2563eb' : 'var(--border-color)',
                  boxShadow: focusedField === 'password' ? '0 0 0 3px rgba(37, 99, 235, 0.15)' : 'none',
                }}
              />
            </div>

            <div style={formGroup}>
              <label htmlFor="reg-conf-pass" style={labelStyle}>Confirm Password</label>
              <input
                id="reg-conf-pass"
                type="password"
                placeholder="Repeat password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                onFocus={() => setFocusedField('confirm')}
                onBlur={() => setFocusedField(null)}
                style={{
                  ...inputStyle,
                  borderColor: focusedField === 'confirm' ? '#2563eb' : 'var(--border-color)',
                  boxShadow: focusedField === 'confirm' ? '0 0 0 3px rgba(37, 99, 235, 0.15)' : 'none',
                }}
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              style={{ ...buttonStyle, opacity: loading ? 0.7 : 1, cursor: loading ? 'not-allowed' : 'pointer' }}
            >
              {loading ? 'Creating Account...' : 'Register Profile'}
            </button>
          </form>

          <div style={{ textAlign: 'center', marginTop: '24px', fontSize: '0.9rem' }}>
            <span style={{ color: 'var(--text-secondary)' }}>Already have an account? </span>
            <Link to="/login" style={{ color: '#2563eb', fontWeight: 700, textDecoration: 'none' }}>
              Sign In
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export default Register;
