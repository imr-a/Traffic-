import axios from 'axios';
import { clearSession, getUsableToken } from './session';

// Use the explicit IPv4 loopback address for local development. On some Windows
// setups `localhost` resolves to IPv6 first while the Flask dev server is bound
// only to IPv4, which surfaces in Axios as an unhelpful "Network Error".
const configuredApiUrl = import.meta.env.VITE_API_URL || 'http://127.0.0.1:5001';
const normalizedApiUrl = configuredApiUrl.replace(/\/$/, '');
const apiBaseUrl = normalizedApiUrl.endsWith('/api') ? normalizedApiUrl : `${normalizedApiUrl}/api`;

export const assetUrl = (path) => {
  if (!path) return '';
  if (/^https?:\/\//i.test(path)) return path;
  return `${normalizedApiUrl}${path.startsWith('/') ? path : `/${path}`}`;
};

const api = axios.create({
  baseURL: apiBaseUrl,
  timeout: 15000,
});

api.interceptors.request.use((config) => {
  const token = getUsableToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const requestUrl = error.config?.url || '';
    const isAuthRequest = requestUrl.startsWith('/auth/');

    // A stale session should never leave a protected screen full of unrelated
    // "camera" or "analytics" errors. Clear it once and return to sign-in.
    if (status === 401 && !isAuthRequest) {
      clearSession();
      if (window.location.pathname !== '/login') window.location.assign('/login');
    }
    return Promise.reject(error);
  }
);

export default api;
