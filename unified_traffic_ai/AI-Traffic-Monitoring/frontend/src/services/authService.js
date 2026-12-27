import api from './api';
import { signOutGoogleSession } from './firebase';
import { clearSession } from './session';

export const login = async (email, password) => {
  const response = await api.post('/auth/login', { email, password });
  return response.data;
};

export const loginWithFirebase = async (idToken) => {
  const response = await api.post('/auth/firebase', { idToken });
  return response.data;
};

export const register = async (userData) => {
  const response = await api.post('/auth/register', userData);
  return response.data;
};

export const logout = () => {
  clearSession();
  signOutGoogleSession();
};

export const getProfile = async () => {
  const response = await api.get('/auth/profile');
  return response.data;
};
