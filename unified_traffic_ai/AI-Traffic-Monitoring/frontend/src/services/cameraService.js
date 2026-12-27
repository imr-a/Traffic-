import api from './api';

export const getCameras = async () => {
  const response = await api.get('/camera');
  return response.data;
};

export const getCameraById = async (id) => {
  const response = await api.get(`/camera/${id}`);
  return response.data;
};

export const createCamera = async (payload) => {
  const response = await api.post('/camera', payload);
  return response.data;
};

export const updateCamera = async (id, payload) => {
  const response = await api.put(`/camera/${id}`, payload);
  return response.data;
};

export const deleteCamera = async (id) => {
  const response = await api.delete(`/camera/${id}`);
  return response.data;
};
