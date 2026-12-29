import { useEffect, useRef } from 'react';

/**
 * v0.61.0 Instant-Boot (< 0.3s):
 * Removes the artificial 1.16s blocking boot splash so the main UI renders on frame 1
 * from local cache while network tasks (Supabase, updater, patch-sync, LCU) warm up asynchronously.
 */
export default function BootSplash({ onDone }) {
  const firedRef = useRef(false);
  useEffect(() => {
    if (!firedRef.current) {
      firedRef.current = true;
      onDone && onDone();
    }
  }, [onDone]);
  return null;
}
