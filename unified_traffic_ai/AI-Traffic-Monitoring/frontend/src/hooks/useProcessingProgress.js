import { useEffect, useState } from 'react';

/**
 * Smoothly advances an estimated processing progress bar from 8% toward 95%
 * while a backend AI analysis request is running, then snaps to 100% on completion.
 */
export default function useProcessingProgress(isProcessing, isComplete = false) {
  const [progress, setProgress] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (!isProcessing) {
      setProgress(isComplete ? 100 : 0);
      setElapsedSec(0);
      return undefined;
    }
    setProgress(8);
    setElapsedSec(0);

    const barTimer = setInterval(() => {
      setProgress((prev) => {
        if (prev >= 95) return 95;
        const remaining = 95 - prev;
        const step = Math.max(0.45, remaining * 0.045);
        return Math.min(95, Number((prev + step).toFixed(1)));
      });
    }, 650);

    const clockTimer = setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);

    return () => {
      clearInterval(barTimer);
      clearInterval(clockTimer);
    };
  }, [isProcessing, isComplete]);

  return { progress, elapsedSec };
}
