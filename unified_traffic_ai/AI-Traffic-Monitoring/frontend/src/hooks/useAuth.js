import { useState, useEffect } from 'react';
import { getProfile, logout as logoutUser } from '../services/authService';

export const useAuth = () => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const loadUser = async () => {
      try {
        const token = localStorage.getItem('token');
        if (!token) {
          setUser(null);
          setLoading(false);
          return;
        }

        const profile = await getProfile();
        setUser(profile);
      } catch (err) {
        setError(err.message || 'Failed to load user');
      } finally {
        setLoading(false);
      }
    };

    loadUser();
  }, []);

  const login = (token, profile) => {
    localStorage.setItem('token', token);
    setUser(profile);
  };

  const logout = () => {
    logoutUser();
    setUser(null);
  };

  return { user, loading, error, login, logout };
};

export default useAuth;
