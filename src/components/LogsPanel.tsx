import { useEffect, useMemo, useState } from "react";
import { ensureRecentLogsLoaded } from "../lib/connections";
import { useLogStore } from "../lib/logStore";
import { useT } from "../i18n";
import type { ServerProfileSummary } from "../types/domain";
import { VirtualLogList } from "./VirtualLogList";

type LevelFilter = "all" | "debug" | "info" | "warn" | "error";

interface LogsPanelProps {
  profiles: ServerProfileSummary[];
  liveMode: boolean;
  /** 来自设置的默认最低级别 */
  defaultMinLevel?: string;
}

function normalizeLevelFilter(level: string | undefined): LevelFilter {
  switch ((level ?? "info").toLowerCase()) {
    case "all":
      return "all";
    case "debug":
    case "trace":
      return "debug";
    case "warn":
    case "warning":
      return "warn";
    case "error":
      return "error";
    default:
      return "info";
  }
}

export function LogsPanel({
  profiles,
  liveMode,
  defaultMinLevel = "info",
}: LogsPanelProps) {
  const logs = useLogStore();
  const t = useT();
  const [profileFilter, setProfileFilter] = useState("all");
  const [levelFilter, setLevelFilter] = useState<LevelFilter>(() =>
    normalizeLevelFilter(defaultMinLevel),
  );
  const [search, setSearch] = useState("");
  const [paused, setPaused] = useState(false);
  const [frozenLogs, setFrozenLogs] = useState(logs);

  useEffect(() => {
    void ensureRecentLogsLoaded().catch(() => undefined);
  }, []);

  useEffect(() => {
    setLevelFilter(normalizeLevelFilter(defaultMinLevel));
  }, [defaultMinLevel]);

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

  const profileName = (profileId: string) => profileNameById.get(profileId) ?? profileId;

  const levelRank = (level: string) => {
    switch (level.toUpperCase()) {
      case "ERROR":
        return 4;
      case "WARN":
      case "WARNING":
        return 3;
      case "INFO":
        return 2;
      case "DEBUG":
      case "TRACE":
        return 1;
      default:
        return 0;
    }
  };

  const sourceLogs = paused ? frozenLogs : logs;
  const minRank =
    levelFilter === "error"
      ? 4
      : levelFilter === "warn"
        ? 3
        : levelFilter === "info"
          ? 2
          : levelFilter === "debug"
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
        const name = profileNameById.get(entry.profileId) ?? entry.profileId;
        return (
          entry.message.toLowerCase().includes(keyword) ||
          name.toLowerCase().includes(keyword) ||
          entry.level.toLowerCase().includes(keyword)
        );
      }),
    [keyword, minRank, profileFilter, profileNameById, sourceLogs],
  );

  const formatLogTime = (timestamp: string) => {
    if (!timestamp.includes("T")) {
      return timestamp;
    }
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) {
      return timestamp;
    }
    const hh = String(date.getHours()).padStart(2, "0");
    const mm = String(date.getMinutes()).padStart(2, "0");
    const ss = String(date.getSeconds()).padStart(2, "0");
    return `${hh}:${mm}:${ss}`;
  };

  return (
    <section className="page-panel page-panel-wide">
      <div className="surface-panel log-workspace">
        <div className="page-toolbar">
          <p className="page-toolbar-hint">
            {liveMode ? t("logs.liveHint") : t("logs.previewHint")}
          </p>
          <button
            className="secondary-button compact"
            type="button"
            onClick={() => setPaused((current) => !current)}
          >
            {paused ? t("logs.resume") : t("logs.pause")}
          </button>
        </div>

        <div className="log-filters">
          <label>
            <span>{t("common.server")}</span>
            <select
              value={profileFilter}
              aria-label={t("logs.filterByServerAria")}
              onChange={(event) => setProfileFilter(event.target.value)}
            >
              <option value="all">{t("logs.all")}</option>
              {profiles.map((profile) => (
                <option key={profile.id} value={profile.id}>
                  {profile.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>{t("logs.level")}</span>
            <select
              value={levelFilter}
              aria-label={t("logs.filterByLevelAria")}
              onChange={(event) => setLevelFilter(event.target.value as LevelFilter)}
            >
              <option value="all">{t("logs.all")}</option>
              <option value="debug">DEBUG+</option>
              <option value="info">INFO+</option>
              <option value="warn">WARN+</option>
              <option value="error">ERROR</option>
            </select>
          </label>
          <label className="log-search">
            <span>{t("logs.search")}</span>
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t("logs.searchPlaceholder")}
              aria-label={t("logs.searchAria")}
            />
          </label>
        </div>

        <div aria-label={t("logs.outputAria")}>
          {filtered.length === 0 ? (
            <div className="log-console surface-well">
              <div className="log-line">
                <span className="log-message">
                  {sourceLogs.length === 0 ? t("logs.empty") : t("logs.noMatch")}
                </span>
              </div>
            </div>
          ) : (
            <VirtualLogList
              entries={filtered}
              profileName={profileName}
              formatLogTime={formatLogTime}
              followTail={!paused && liveMode}
            />
          )}
        </div>
      </div>
    </section>
  );
}
