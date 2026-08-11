import { invoke } from "@tauri-apps/api/core";
import type {
  AppInfo,
  AppSettings,
  BatchConnectionResult,
  ConfigPreview,
  ConfigVerifyResult,
  ConfigBackupInfo,
  ConfigRestoreResult,
  ExportConfigResult,
  ImportTomlPreview,
  ImportTomlResult,
  DiagnosticsReport,
  PortCheckResult,
  ConnectionSnapshot,
  CreateProfileRequest,
  CreateProxyRequest,
  CreateTcpProxyRequest,
  CleanupUnusedRuntimesResult,
  LogLineEvent,
  OfficialCatalog,
  ProxyRecord,
  RuntimeProbeRequest,
  RuntimeProbeResult,
  RuntimeRecord,
  RuntimePolicy,
  RuntimeReferrer,
  RuntimeSummary,
  DiscoveredSystemRuntime,
  ServerProfile,
  ServerProfileSummary,
  SwitchProfileRuntimeRequest,
  SwitchProfileRuntimeResult,
  UpdateProfileRequest,
  UpdateProxyRequest,
  UpdateSettingsRequest,
  UpdateTcpProxyRequest,
} from "../types/domain";

export const isTauri = () => "__TAURI_INTERNALS__" in window;

function requireTauri() {
  if (!isTauri()) {
    throw new Error("This action requires the Tauri desktop runtime");
  }
}

export async function getAppInfo(): Promise<AppInfo> {
  if (!isTauri()) {
    return {
      appName: "FRPC Desktop",
      appVersion: "0.1.0",
      platform: "Browser preview",
      architecture: "web",
      tauriAvailable: false,
    };
  }

  return invoke<AppInfo>("get_app_info");
}

export async function probeRuntime(
  request: RuntimeProbeRequest,
): Promise<RuntimeProbeResult> {
  requireTauri();
  return invoke<RuntimeProbeResult>("probe_frpc_runtime", { request });
}

export async function listProfileSummaries(): Promise<ServerProfileSummary[]> {
  requireTauri();
  return invoke<ServerProfileSummary[]>("list_profile_summaries");
}

export async function listRuntimeSummaries(): Promise<RuntimeSummary[]> {
  requireTauri();
  return invoke<RuntimeSummary[]>("list_runtime_summaries");
}

export async function listProfiles(): Promise<ServerProfile[]> {
  requireTauri();
  return invoke<ServerProfile[]>("list_profiles");
}

export async function getProfile(id: string): Promise<ServerProfile> {
  requireTauri();
  return invoke<ServerProfile>("get_profile", { id });
}

export async function createProfile(
  request: CreateProfileRequest,
): Promise<ServerProfile> {
  requireTauri();
  return invoke<ServerProfile>("create_profile", { request });
}

export async function updateProfile(
  id: string,
  request: UpdateProfileRequest,
): Promise<ServerProfile> {
  requireTauri();
  return invoke<ServerProfile>("update_profile", { id, request });
}

export async function switchProfileRuntime(
  id: string,
  request: SwitchProfileRuntimeRequest,
): Promise<SwitchProfileRuntimeResult> {
  requireTauri();
  return invoke<SwitchProfileRuntimeResult>("switch_profile_runtime", {
    id,
    request,
  });
}

export async function setProfileToken(
  id: string,
  token: string,
): Promise<ServerProfile> {
  requireTauri();
  return invoke<ServerProfile>("set_profile_token", { id, token });
}

export async function deleteProfile(id: string): Promise<void> {
  requireTauri();
  return invoke<void>("delete_profile", { id });
}

export async function listDeletedProfiles(): Promise<ServerProfile[]> {
  requireTauri();
  return invoke<ServerProfile[]>("list_deleted_profiles");
}

export async function restoreProfile(id: string): Promise<ServerProfile> {
  requireTauri();
  return invoke<ServerProfile>("restore_profile", { id });
}

export async function listProxies(profileId: string): Promise<ProxyRecord[]> {
  requireTauri();
  return invoke<ProxyRecord[]>("list_proxies", { profileId });
}

export async function getProxy(id: string): Promise<ProxyRecord> {
  requireTauri();
  return invoke<ProxyRecord>("get_proxy", { id });
}

export async function createProxy(
  request: CreateProxyRequest,
): Promise<ProxyRecord> {
  requireTauri();
  return invoke<ProxyRecord>("create_proxy", { request });
}

export async function updateProxy(
  id: string,
  request: UpdateProxyRequest,
): Promise<ProxyRecord> {
  requireTauri();
  return invoke<ProxyRecord>("update_proxy", { id, request });
}

export async function createTcpProxy(
  request: CreateTcpProxyRequest,
): Promise<ProxyRecord> {
  requireTauri();
  return invoke<ProxyRecord>("create_tcp_proxy", { request });
}

export async function updateTcpProxy(
  id: string,
  request: UpdateTcpProxyRequest,
): Promise<ProxyRecord> {
  requireTauri();
  return invoke<ProxyRecord>("update_tcp_proxy", { id, request });
}

export async function deleteProxy(id: string): Promise<void> {
  requireTauri();
  return invoke<void>("delete_proxy", { id });
}

export async function importCustomRuntime(path: string): Promise<RuntimeRecord> {
  requireTauri();
  return invoke<RuntimeRecord>("import_custom_runtime", { path });
}

export async function listRuntimeReferrers(
  runtimeId: string,
): Promise<RuntimeReferrer[]> {
  requireTauri();
  return invoke<RuntimeReferrer[]>("list_runtime_referrers", { runtimeId });
}

export async function deleteRuntime(runtimeId: string): Promise<void> {
  requireTauri();
  return invoke<void>("delete_runtime", { runtimeId });
}

export async function cleanupUnusedRuntimes(): Promise<CleanupUnusedRuntimesResult> {
  requireTauri();
  return invoke<CleanupUnusedRuntimesResult>("cleanup_unused_runtimes");
}

export async function discoverSystemRuntimes(
  deep = false,
): Promise<DiscoveredSystemRuntime[]> {
  requireTauri();
  return invoke<DiscoveredSystemRuntime[]>("discover_system_runtimes", { deep });
}

export async function discoverRuntimesInFolder(
  folder: string,
): Promise<DiscoveredSystemRuntime[]> {
  requireTauri();
  return invoke<DiscoveredSystemRuntime[]>("discover_runtimes_in_folder", {
    folder,
  });
}

export async function listOfficialReleases(): Promise<OfficialCatalog> {
  requireTauri();
  return invoke<OfficialCatalog>("list_official_releases");
}

export async function downloadOfficialRuntime(
  version: string,
): Promise<RuntimeRecord> {
  requireTauri();
  return invoke<RuntimeRecord>("download_official_runtime", {
    request: { version },
  });
}

export async function previewProfileConfig(
  profileId: string,
): Promise<ConfigPreview> {
  requireTauri();
  return invoke<ConfigPreview>("preview_profile_config", { profileId });
}

export async function exportProfileConfig(
  profileId: string,
): Promise<ExportConfigResult> {
  requireTauri();
  return invoke<ExportConfigResult>("export_profile_config", { profileId });
}

export async function previewImportToml(
  content: string,
): Promise<ImportTomlPreview> {
  requireTauri();
  return invoke<ImportTomlPreview>("preview_import_toml", { content });
}

export async function importProfileToml(request: {
  content: string;
  name?: string | null;
  applyToken?: boolean;
  runtimePolicy?: RuntimePolicy;
  runtimeId?: string | null;
}): Promise<ImportTomlResult> {
  requireTauri();
  return invoke<ImportTomlResult>("import_profile_toml", { request });
}

export async function verifyAndSaveProfileConfig(
  profileId: string,
): Promise<ConfigVerifyResult> {
  requireTauri();
  return invoke<ConfigVerifyResult>("verify_and_save_profile_config", {
    profileId,
  });
}

export async function listConfigBackups(
  profileId: string,
): Promise<ConfigBackupInfo[]> {
  requireTauri();
  return invoke<ConfigBackupInfo[]>("list_config_backups", { profileId });
}

export async function restoreConfigBackup(
  profileId: string,
  fileName: string,
): Promise<ConfigRestoreResult> {
  requireTauri();
  return invoke<ConfigRestoreResult>("restore_config_backup", {
    profileId,
    fileName,
  });
}

export async function checkLocalPort(
  host: string,
  port: number,
): Promise<PortCheckResult> {
  requireTauri();
  return invoke<PortCheckResult>("check_local_port", { host, port });
}

export async function runDiagnostics(
  profileId: string,
): Promise<DiagnosticsReport> {
  requireTauri();
  return invoke<DiagnosticsReport>("run_diagnostics", { profileId });
}

export async function startProfile(
  profileId: string,
): Promise<ConnectionSnapshot> {
  requireTauri();
  return invoke<ConnectionSnapshot>("start_profile", { profileId });
}

export async function stopProfile(
  profileId: string,
): Promise<ConnectionSnapshot> {
  requireTauri();
  return invoke<ConnectionSnapshot>("stop_profile", { profileId });
}

export async function restartProfile(
  profileId: string,
): Promise<ConnectionSnapshot> {
  requireTauri();
  return invoke<ConnectionSnapshot>("restart_profile", { profileId });
}

export async function startAllProfiles(): Promise<BatchConnectionResult> {
  requireTauri();
  return invoke<BatchConnectionResult>("start_all_profiles");
}

export async function stopAllProfiles(): Promise<BatchConnectionResult> {
  requireTauri();
  return invoke<BatchConnectionResult>("stop_all_profiles");
}

export async function listConnections(): Promise<ConnectionSnapshot[]> {
  requireTauri();
  return invoke<ConnectionSnapshot[]>("list_connections");
}

export async function recentLogs(options?: {
  profileId?: string;
  limit?: number;
}): Promise<LogLineEvent[]> {
  requireTauri();
  return invoke<LogLineEvent[]>("recent_logs", {
    profileId: options?.profileId ?? null,
    limit: options?.limit ?? 200,
  });
}

export async function getSettings(): Promise<AppSettings> {
  requireTauri();
  return invoke<AppSettings>("get_settings");
}

export async function updateSettings(
  request: UpdateSettingsRequest,
): Promise<AppSettings> {
  requireTauri();
  return invoke<AppSettings>("update_settings", { request });
}

export async function hideToTray(): Promise<void> {
  requireTauri();
  return invoke<void>("hide_to_tray");
}

export async function quitApplication(): Promise<void> {
  requireTauri();
  return invoke<void>("quit_application");
}

export async function openAppDataDir(): Promise<void> {
  requireTauri();
  return invoke<void>("open_app_data_dir");
}

