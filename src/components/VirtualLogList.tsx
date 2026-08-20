import { useCallback, useEffect, useRef, useState } from "react";
import { stripAnsi } from "../lib/stripAnsi";
import type { LogLineEvent } from "../types/domain";

const ROW_HEIGHT = 24;
const OVERSCAN = 6;

interface VirtualLogListProps {
  entries: LogLineEvent[];
  profileName: (profileId: string) => string;
  formatLogTime: (timestamp: string) => string;
  followTail: boolean;
}

export function VirtualLogList({
  entries,
  profileName,
  formatLogTime,
  followTail,
}: VirtualLogListProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [viewportHeight, setViewportHeight] = useState(320);
  const [scrollTop, setScrollTop] = useState(0);
  const stickToBottomRef = useRef(true);

  useEffect(() => {
    const node = containerRef.current;
    if (!node) {
      return;
    }
    const observer = new ResizeObserver(([entry]) => {
      setViewportHeight(entry.contentRect.height);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!followTail || !stickToBottomRef.current) {
      return;
    }
    const node = containerRef.current;
    if (!node) {
      return;
    }
    node.scrollTop = node.scrollHeight;
    setScrollTop(node.scrollTop);
  }, [entries.length, followTail]);

  const onScroll = useCallback(() => {
    const node = containerRef.current;
    if (!node) {
      return;
    }
    setScrollTop(node.scrollTop);
    const distanceFromBottom = node.scrollHeight - node.scrollTop - node.clientHeight;
    stickToBottomRef.current = distanceFromBottom < ROW_HEIGHT * 2;
  }, []);

  const totalHeight = entries.length * ROW_HEIGHT;
  const startIndex = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const visibleCount = Math.ceil(viewportHeight / ROW_HEIGHT) + OVERSCAN * 2;
  const endIndex = Math.min(entries.length, startIndex + visibleCount);
  const offsetY = startIndex * ROW_HEIGHT;

  return (
    <div
      ref={containerRef}
      className="log-console surface-well log-console-virtual"
      onScroll={onScroll}
    >
      <div className="log-virtual-spacer" style={{ height: totalHeight }}>
        <div
          className="log-virtual-window"
          style={{ transform: `translateY(${offsetY}px)` }}
        >
          {entries.slice(startIndex, endIndex).map((entry, index) => (
            <div
              className="log-line"
              key={`${entry.profileId}-${entry.timestamp}-${startIndex + index}`}
            >
              <span className="log-time">{formatLogTime(entry.timestamp)}</span>
              <span className={`log-level log-level-${entry.level.toLowerCase()}`}>
                {entry.level}
              </span>
              <span className="log-profile">{profileName(entry.profileId)}</span>
              <span className="log-message">{stripAnsi(entry.message)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
