import { useEffect, useState } from "react";
import type { LogLineEvent } from "../types/domain";

const MAX_LOG_LINES = 300;

type Listener = () => void;

let logs: LogLineEvent[] = [];
const listeners = new Set<Listener>();

function notify() {
  listeners.forEach((listener) => listener());
}

export const logStore = {
  getLogs(): LogLineEvent[] {
    return logs;
  },

  setLogs(next: LogLineEvent[]) {
    logs = next.slice(-MAX_LOG_LINES);
    notify();
  },

  append(event: LogLineEvent) {
    logs = [...logs.slice(-(MAX_LOG_LINES - 1)), event];
    notify();
  },

  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

export function useLogStore(): LogLineEvent[] {
  const [, tick] = useState(0);
  useEffect(() => logStore.subscribe(() => tick((value) => value + 1)), []);
  return logStore.getLogs();
}
