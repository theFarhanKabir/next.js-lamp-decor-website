import { useEffect, useRef, useState } from "react";

export function useDelayedLoading(isLoading: boolean, delayMs = 250, minimumVisibleMs = 400) {
  const [visible, setVisible] = useState(false);
  const shownAtRef = useRef<number | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (isLoading) {
      if (shownAtRef.current !== null) {
        setVisible(true);
      } else {
        timer = setTimeout(() => {
          shownAtRef.current = Date.now();
          setVisible(true);
        }, delayMs);
      }
    } else if (shownAtRef.current !== null) {
      const remaining = Math.max(0, minimumVisibleMs - (Date.now() - shownAtRef.current));
      timer = setTimeout(() => {
        shownAtRef.current = null;
        setVisible(false);
      }, remaining);
    }
    return () => { if (timer) clearTimeout(timer); };
  }, [delayMs, isLoading, minimumVisibleMs]);

  return visible;
}
