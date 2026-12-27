import api from './api';

export const getDetections = async (params = {}) => {
  const response = await api.get('/detection', { params });
  return response.data;
};

export const getDetectionById = async (id) => {
  const response = await api.get(`/detection/${id}`);
  return response.data;
};

export const uploadVideo = async (formData) => {
  const response = await api.post('/detection/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return response.data;
};

export const getLiveFeed = async () => {
  const response = await api.get('/detection/live');
  return response.data;
};
