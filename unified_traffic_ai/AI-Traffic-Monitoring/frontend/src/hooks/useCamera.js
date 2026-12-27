import { useEffect, useState } from 'react';
import { getCameras } from '../services/cameraService';

export const useCamera = () => {
  const [cameras, setCameras] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const loadCameras = async () => {
      try {
        const data = await getCameras();
        setCameras(data.cameras || data || []);
      } catch (err) {
        setError(err.message || 'Failed to load cameras');
      } finally {
        setLoading(false);
      }
    };

    loadCameras();
  }, []);

  return { cameras, loading, error };
};

export default useCamera;
