import { useEffect, useState } from "react";

/** Shared clock so many live cards tick once per second, not N timers. */
let sharedNow = 0;
const listeners = new Set<() => void>();
let timerId: number | null = null;

function ensureSharedTimer() {
  if (timerId !== null) {
    return;
  }
  sharedNow = Date.now();
  timerId = window.setInterval(() => {
    sharedNow = Date.now();
    for (const listener of listeners) {
      listener();
    }
  }, 1000);
}

function releaseSharedTimer() {
  if (listeners.size > 0 || timerId === null) {
    return;
  }
  window.clearInterval(timerId);
  timerId = null;
}

/** Returns a ticking timestamp while `enabled`, for live uptime display. */
export function useNow(enabled: boolean): number {
  const [now, setNow] = useState(0);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    sharedNow = Date.now();
    setNow(sharedNow);
    const onTick = () => setNow(sharedNow);
    listeners.add(onTick);
    ensureSharedTimer();
    return () => {
      listeners.delete(onTick);
      releaseSharedTimer();
    };
  }, [enabled]);

  return enabled ? now : 0;
}
