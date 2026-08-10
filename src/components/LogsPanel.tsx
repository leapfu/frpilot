import { useEffect, useMemo, useState } from "react";
import { useLogStore } from "../lib/logStore";
import type { ServerProfileSummary } from "../types/domain";

interface LogsPanelProps {
  profiles: ServerProfileSummary[];
  liveMode: boolean;
}

export function LogsPanel({ profiles, liveMode }: LogsPanelProps) {
  const logs = useLogStore();
  const [profileFilter, setProfileFilter] = useState("all");
  const [levelFilter, setLevelFilter] = useState<"all" | "info" | "warn" | "error">(
    "info",
  );
  const [search, setSearch] = useState("");
  const [paused, setPaused] = useState(false);
  const [frozenLogs, setFrozenLogs] = useState(logs);

  useEffect(() => {
    if (!paused) {
      setFrozenLogs(logs);
    }
  }, [logs, paused]);

  const profileNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const profile of profiles) {
      map.set(profile.id, profile.name);
    }
    return map;
  }, [profiles]);

  const profileName = (profileId: string) =>
    profileNameById.get(profileId) ?? profileId;

  const levelRank = (level: string) => {
    switch (level.toUpperCase()) {
      case "ERROR":
        return 3;
      case "WARN":
      case "WARNING":
        return 2;
      case "INFO":
        return 1;
      default:
        return 0;
    }
  };

  const sourceLogs = paused ? frozenLogs : logs;
  const minRank =
    levelFilter === "error"
      ? 3
      : levelFilter === "warn"
        ? 2
        : levelFilter === "info"
          ? 1
          : 0;
  const keyword = search.trim().toLowerCase();

  const filtered = useMemo(
    () =>
      sourceLogs.filter((entry) => {
        if (profileFilter !== "all" && entry.profileId !== profileFilter) {
          return false;
        }
        if (levelRank(entry.level) < minRank) {
          return false;
        }
        if (!keyword) {
          return true;
        }
        return (
          entry.message.toLowerCase().includes(keyword) ||
          profileName(entry.profileId).toLowerCase().includes(keyword) ||
          entry.level.toLowerCase().includes(keyword)
        );
      }),
    [keyword, minRank, profileFilter, profileNameById, sourceLogs],
  );

  return (
    <section className="page-panel">
      <div className="section-heading">
        <div>
          <span className="eyebrow">LIVE LOGS</span>
          <h2>运行日志</h2>
          <p>
            {liveMode
              ? "实时展示 frpc 输出，敏感字段已脱敏。"
              : "浏览器预览无实时日志，请使用桌面应用。"}
          </p>
        </div>
        <button
          className="filter-button"
          type="button"
          onClick={() => setPaused((current) => !current)}
        >
          {paused ? "继续滚动" : "暂停"}
        </button>
      </div>

      <div className="log-filters">
        <label>
          <span>服务器</span>
          <select
            value={profileFilter}
            aria-label="按服务器筛选日志"
            onChange={(event) => setProfileFilter(event.target.value)}
          >
            <option value="all">全部</option>
            {profiles.map((profile) => (
              <option key={profile.id} value={profile.id}>
                {profile.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>等级</span>
          <select
            value={levelFilter}
            aria-label="按等级筛选日志"
            onChange={(event) =>
              setLevelFilter(event.target.value as "all" | "info" | "warn" | "error")
            }
          >
            <option value="all">全部</option>
            <option value="info">INFO+</option>
            <option value="warn">WARN+</option>
            <option value="error">ERROR</option>
          </select>
        </label>
        <label className="log-search">
          <span>搜索</span>
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="关键词、服务器名…"
            aria-label="搜索日志"
          />
        </label>
      </div>

      <div className="log-console" aria-label="日志输出">
        {filtered.length === 0 ? (
          <div className="log-line">
            <span className="log-message">
              {sourceLogs.length === 0
                ? "暂无日志。连接服务器后会在这里出现。"
                : "没有符合当前筛选条件的日志。"}
            </span>
          </div>
        ) : (
          filtered.map((entry, index) => (
            <div
              className="log-line"
              key={`${entry.profileId}-${entry.timestamp}-${index}`}
            >
              <span className="log-time">
                {entry.timestamp.includes("T")
                  ? new Date(entry.timestamp).toLocaleTimeString("zh-CN", {
                      hour12: false,
                    })
                  : entry.timestamp}
              </span>
              <span
                className={`log-level log-level-${entry.level.toLowerCase()}`}
              >
                {entry.level}
              </span>
              <span className="log-profile">{profileName(entry.profileId)}</span>
              <span className="log-message">{entry.message}</span>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
