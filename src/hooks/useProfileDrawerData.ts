import { useCallback, useEffect, useRef, useState } from "react";
import { desktopOnlyMessage, useT } from "../i18n";
import { formatError } from "../lib/errors";
import {
  deleteConfigBackup,
  exportProfileConfig,
  isTauri,
  listConfigBackups,
  listProxies,
  previewProfileConfig,
  restoreConfigBackup,
  runDiagnostics,
  verifyAndSaveProfileConfig,
} from "../lib/tauri";
import type {
  ConfigBackupInfo,
  ConfigPreview,
  ConfigVerifyResult,
  DiagnosticsReport,
  ProxyRecord,
  ServerProfileSummary,
} from "../types/domain";

export function useProfileDrawerData(profile: ServerProfileSummary, liveMode: boolean) {
  const t = useT();
  const [proxies, setProxies] = useState<ProxyRecord[]>([]);
  const [preview, setPreview] = useState<ConfigPreview | null>(null);
  const [verifyResult, setVerifyResult] = useState<ConfigVerifyResult | null>(null);
  const [backups, setBackups] = useState<ConfigBackupInfo[]>([]);
  const [diagnostics, setDiagnostics] = useState<DiagnosticsReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [restoreMessage, setRestoreMessage] = useState<string | null>(null);
  const verifyResultRef = useRef<HTMLParagraphElement | null>(null);

  const refreshBackups = useCallback(async () => {
    const backupList = await listConfigBackups(profile.id).catch(
      () => [] as ConfigBackupInfo[],
    );
    setBackups(backupList);
  }, [profile.id]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      if (!isTauri()) {
        setProxies([]);
        setPreview(null);
        setBackups([]);
        setDiagnostics(null);
        return;
      }
      try {
        const [proxyList, backupList] = await Promise.all([
          listProxies(profile.id),
          listConfigBackups(profile.id).catch(() => [] as ConfigBackupInfo[]),
        ]);
        if (!cancelled) {
          setProxies(proxyList);
          setBackups(backupList);
          setError(null);
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(formatError(loadError));
        }
      }
    }

    load().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [profile.id, profile.tunnels]);

  useEffect(() => {
    if (!liveMode || !isTauri()) {
      return;
    }
    const shouldAutoDiagnose =
      profile.state === "failed" || profile.state === "reconnecting";
    if (!shouldAutoDiagnose) {
      return;
    }
    let cancelled = false;
    runDiagnostics(profile.id)
      .then((report) => {
        if (!cancelled) {
          setDiagnostics(report);
        }
      })
      .catch((diagError) => {
        if (!cancelled) {
          setError(formatError(diagError));
        }
      });
    return () => {
      cancelled = true;
    };
    // Only auto-diagnose once when opening a server, not on every state flicker.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional
  }, [profile.id, liveMode]);

  const handlePreview = useCallback(async () => {
    if (!isTauri()) {
      setError(desktopOnlyMessage(t, "previewConfig"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setPreview(await previewProfileConfig(profile.id));
    } catch (previewError) {
      setError(formatError(previewError));
    } finally {
      setBusy(false);
    }
  }, [profile.id, t]);

  const handleExport = useCallback(async () => {
    if (!isTauri()) {
      setError(desktopOnlyMessage(t, "exportConfig"));
      return;
    }
    setBusy(true);
    setError(null);
    setRestoreMessage(null);
    try {
      const exported = await exportProfileConfig(profile.id);
      const blob = new Blob([exported.content], {
        type: "text/plain;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = exported.fileName;
      anchor.click();
      URL.revokeObjectURL(url);
      setPreview({
        profileId: exported.profileId,
        content: exported.content,
        redacted: exported.redacted,
        proxyCount: exported.proxyCount,
      });
      setRestoreMessage(t("drawer.exported", { fileName: exported.fileName }));
    } catch (exportError) {
      setError(formatError(exportError));
    } finally {
      setBusy(false);
    }
  }, [profile.id, t]);

  const handleVerify = useCallback(async () => {
    if (!isTauri()) {
      setError(desktopOnlyMessage(t, "verifyConfig"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await verifyAndSaveProfileConfig(profile.id);
      setVerifyResult(result);
      if (!result.valid) {
        setError(result.message);
      } else {
        await refreshBackups();
        window.requestAnimationFrame(() => {
          verifyResultRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "nearest",
          });
        });
      }
    } catch (verifyError) {
      setError(formatError(verifyError));
    } finally {
      setBusy(false);
    }
  }, [profile.id, refreshBackups, t]);

  const handleDiagnostics = useCallback(async () => {
    if (!isTauri()) {
      setError(desktopOnlyMessage(t, "runDiagnostics"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setDiagnostics(await runDiagnostics(profile.id));
    } catch (diagError) {
      setError(formatError(diagError));
    } finally {
      setBusy(false);
    }
  }, [profile.id, t]);

  const handleRestoreBackup = useCallback(
    async (fileName: string) => {
      if (!isTauri()) {
        setError(desktopOnlyMessage(t, "restoreConfig"));
        return;
      }
      setBusy(true);
      setError(null);
      setRestoreMessage(null);
      try {
        const result = await restoreConfigBackup(profile.id, fileName);
        setRestoreMessage(result.message);
        await refreshBackups();
        const next = await previewProfileConfig(profile.id).catch(() => null);
        if (next) {
          setPreview(next);
        }
      } catch (restoreError) {
        setError(formatError(restoreError));
      } finally {
        setBusy(false);
      }
    },
    [profile.id, refreshBackups, t],
  );

  const handleDeleteBackup = useCallback(
    async (fileName: string) => {
      if (!isTauri()) {
        setError(desktopOnlyMessage(t, "deleteBackup"));
        return;
      }
      setBusy(true);
      setError(null);
      setRestoreMessage(null);
      try {
        const result = await deleteConfigBackup(profile.id, fileName);
        setRestoreMessage(result.message);
        await refreshBackups();
      } catch (deleteError) {
        setError(formatError(deleteError));
      } finally {
        setBusy(false);
      }
    },
    [profile.id, refreshBackups, t],
  );

  return {
    proxies,
    preview,
    verifyResult,
    backups,
    diagnostics,
    busy,
    error,
    restoreMessage,
    verifyResultRef,
    handlePreview,
    handleExport,
    handleVerify,
    handleDiagnostics,
    handleRestoreBackup,
    handleDeleteBackup,
  };
}
