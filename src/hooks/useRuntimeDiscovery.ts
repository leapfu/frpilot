import { useCallback, useEffect, useRef, useState } from "react";
import { mergeDiscoveredRuntimes } from "../lib/runtimeDiscovery";
import { formatError } from "../lib/errors";
import { discoverRuntimesInFolder, discoverSystemRuntimes, isTauri } from "../lib/tauri";
import type { DiscoveredSystemRuntime } from "../types/domain";
import { desktopOnlyMessage, type MessageKey } from "../i18n";

export function useRuntimeDiscovery(
  activeNavigation: string,
  t: (key: MessageKey) => string,
) {
  const [discoveredRuntimes, setDiscoveredRuntimes] = useState<DiscoveredSystemRuntime[]>(
    [],
  );
  const [discoveringRuntimes, setDiscoveringRuntimes] = useState(false);
  const [scanMessage, setScanMessage] = useState<string | null>(null);
  const [importingRuntimePath, setImportingRuntimePath] = useState<string | null>(null);
  const [panelError, setPanelError] = useState<string | null>(null);
  const [runtimeNotice, setRuntimeNotice] = useState<string | null>(null);
  const hasAutoScannedRef = useRef(false);

  const refreshDiscoveredRuntimes = useCallback(
    async (deep = true) => {
      if (!isTauri()) {
        setDiscoveredRuntimes([]);
        return;
      }
      setDiscoveringRuntimes(true);
      setScanMessage(deep ? t("runtimes.scanDeep") : t("runtimes.scanQuick"));
      setPanelError(null);
      await new Promise<void>((resolve) => {
        window.requestAnimationFrame(() => resolve());
      });
      try {
        const found = await discoverSystemRuntimes(deep);
        setDiscoveredRuntimes(found);
      } catch (error) {
        setDiscoveredRuntimes([]);
        setPanelError(formatError(error));
      } finally {
        setDiscoveringRuntimes(false);
        setScanMessage(null);
      }
    },
    [t],
  );

  const scanFolderForRuntimes = useCallback(async () => {
    if (!isTauri()) {
      setPanelError(desktopOnlyMessage(t, "scanFolder"));
      return;
    }
    setPanelError(null);
    try {
      const { open } = await import("@tauri-apps/plugin-dialog");
      const selected = await open({
        directory: true,
        multiple: false,
        title: t("runtimes.pickFolderTitle"),
      });
      if (!selected || Array.isArray(selected)) {
        return;
      }
      setDiscoveringRuntimes(true);
      setScanMessage(t("runtimes.scanFolder"));
      await new Promise<void>((resolve) => {
        window.requestAnimationFrame(() => resolve());
      });
      const found = await discoverRuntimesInFolder(selected);
      setDiscoveredRuntimes((current) => mergeDiscoveredRuntimes(current, found));
      if (found.length === 0) {
        setPanelError(t("runtimes.folderEmpty"));
      }
    } catch (error) {
      setPanelError(formatError(error));
    } finally {
      setDiscoveringRuntimes(false);
      setScanMessage(null);
    }
  }, [t]);

  useEffect(() => {
    if (activeNavigation !== "runtimes") {
      setRuntimeNotice(null);
    }
  }, [activeNavigation]);

  useEffect(() => {
    if (activeNavigation !== "runtimes") {
      return;
    }
    if (hasAutoScannedRef.current) {
      return;
    }
    hasAutoScannedRef.current = true;
    refreshDiscoveredRuntimes(false).catch(() => undefined);
  }, [activeNavigation, refreshDiscoveredRuntimes]);

  return {
    discoveredRuntimes,
    discoveringRuntimes,
    scanMessage,
    importingRuntimePath,
    setImportingRuntimePath,
    panelError,
    setPanelError,
    runtimeNotice,
    refreshDiscoveredRuntimes,
    scanFolderForRuntimes,
  };
}
