import { useMemo, useState } from 'react';
import { AuthContext } from './authContextDefinition';
import { signOutGoogleSession } from '../services/firebase';
import { clearSession, getUsableToken } from '../services/session';

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => {
    if (!getUsableToken()) return null;
    try {
      return JSON.parse(localStorage.getItem('user') || 'null');
    } catch {
      return null;
    }
  });
  const [token, setToken] = useState(getUsableToken);

  const login = (userData, authToken) => {
    localStorage.setItem('user', JSON.stringify(userData));
    localStorage.setItem('token', authToken);
    setUser(userData);
    setToken(authToken);
  };

  const logout = () => {
    clearSession();
    setUser(null);
    setToken('');
    signOutGoogleSession();
  };

  const currentToken = token || getUsableToken();
  const isAuthenticated = Boolean(currentToken);

  const value = useMemo(
    () => ({ user, token: currentToken, login, logout, isAuthenticated }),
    [user, currentToken, isAuthenticated]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

