export type NavigationId =
  "overview" | "servers" | "tunnels" | "logs" | "diagnostics" | "runtimes" | "settings";

export type ConnectionState =
  "running" | "reconnecting" | "starting" | "stopping" | "stopped" | "failed";

export type TunnelState = "online" | "offline" | "error";

export interface RuntimeSummary {
  id: string;
  version: string;
  source: "bundled" | "official" | "custom";
  platform: string;
  architecture: string;
  verified: boolean;
  recommended: boolean;
  profileCount: number;
  size: string;
  sizeBytes?: number;
}

export interface CleanupUnusedRuntimesResult {
  deleted: string[];
  freedBytes: number;
  message: string;
}

export interface TunnelSummary {
  id: string;
  name: string;
  type: "TCP" | "UDP" | "HTTP" | "HTTPS";
  localAddress: string;
  publicAddress: string;
  state: TunnelState;
}

export interface ServerProfileSummary {
  id: string;
  name: string;
  address: string;
  runtimeVersion: string;
  runtimeSource: string;
  state: ConnectionState;
  uptime?: string;
  latency?: number;
  lastError?: string;
  tunnels: TunnelSummary[];
}

export interface AppInfo {
  appName: string;
  appVersion: string;
  platform: string;
  architecture: string;
  tauriAvailable: boolean;
  appDataDir?: string | null;
}

export type RuntimePolicy = "recommended" | "pinned";

export interface ServerProfile {
  id: string;
  name: string;
  serverAddr: string;
  serverPort: number;
  authType: string;
  credentialId: string | null;
  runtimePolicy: RuntimePolicy;
  runtimeId: string | null;
  autoStart: boolean;
  startDelaySeconds: number;
  connectTimeoutSeconds: number;
  reconnectEnabled: boolean;
  note: string | null;
  configRevision: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface CreateProfileRequest {
  name: string;
  serverAddr: string;
  serverPort: number;
  token?: string | null;
  runtimePolicy?: RuntimePolicy;
  runtimeId?: string | null;
  autoStart?: boolean;
  startDelaySeconds?: number;
  connectTimeoutSeconds?: number;
  reconnectEnabled?: boolean;
  note?: string | null;
}

export interface UpdateProfileRequest {
  name?: string;
  serverAddr?: string;
  serverPort?: number;
  runtimePolicy?: RuntimePolicy;
  runtimeId?: string | null;
  autoStart?: boolean;
  startDelaySeconds?: number;
  connectTimeoutSeconds?: number;
  reconnectEnabled?: boolean;
  note?: string | null;
  credentialId?: string | null;
}

export interface SwitchProfileRuntimeRequest {
  runtimePolicy: RuntimePolicy;
  runtimeId?: string | null;
}

export interface SwitchProfileRuntimeResult {
  profile: ServerProfile;
  previousRuntimeId: string | null;
  previousRuntimeVersion: string | null;
  targetRuntimeId: string;
  targetRuntimeVersion: string;
  wasRunning: boolean;
  rolledBack: boolean;
  restarted: boolean;
  message: string;
}

export type ProxyType = "tcp" | "udp" | "http" | "https" | "stcp" | "xtcp";

export type SecretProxyRole = "server" | "visitor";

export interface ProxyRecord {
  id: string;
  profileId: string;
  name: string;
  type: ProxyType;
  enabled: boolean;
  localIp: string;
  localPort: number;
  options: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface CreateProxyRequest {
  profileId: string;
  name: string;
  type: ProxyType;
  localIp?: string;
  localPort: number;
  remotePort?: number;
  customDomains?: string[];
  subdomain?: string;
  locations?: string[];
  secretKey?: string;
  role?: SecretProxyRole;
  serverName?: string;
  enabled?: boolean;
}

export interface UpdateProxyRequest {
  name?: string;
  localIp?: string;
  localPort?: number;
  remotePort?: number;
  customDomains?: string[];
  subdomain?: string;
  locations?: string[];
  secretKey?: string;
  role?: SecretProxyRole;
  serverName?: string;
  enabled?: boolean;
}

export interface RuntimeRecord {
  id: string;
  version: string;
  source: "bundled" | "official" | "custom";
  platform: string;
  architecture: string;
  managedPath: string;
  sha256: string | null;
  verificationState: "pending" | "verified" | "failed";
  verificationError: string | null;
  capabilitiesKey: string;
  rawVersionOutput: string | null;
  installedAt: string;
  lastCheckedAt: string;
}

export interface DiscoveredSystemRuntime {
  path: string;
  version: string;
  platform: string;
  architecture: string;
  sourceHint: string;
  alreadyImported: boolean;
  sha256: string | null;
}

export interface ConfigPreview {
  profileId: string;
  content: string;
  redacted: boolean;
  proxyCount: number;
}

export interface ConfigVerifyResult {
  valid: boolean;
  profileId: string;
  runtimeId: string;
  runtimeVersion: string;
  configPath?: string | null;
  configRevision?: number | null;
  sha256?: string | null;
  message: string;
  rawOutput: string;
  backupCreated?: boolean;
}

export interface ConfigBackupInfo {
  profileId: string;
  fileName: string;
  path: string;
  sizeBytes: number;
  modifiedAt?: string | null;
}

export interface ConfigRestoreResult {
  profileId: string;
  restoredFrom: string;
  configPath: string;
  message: string;
}

export interface ConfigDeleteBackupResult {
  profileId: string;
  fileName: string;
  message: string;
}

export interface ImportTomlPreview {
  serverAddr: string;
  serverPort: number;
  tokenPresent: boolean;
  proxies: Array<{
    name: string;
    type: string;
    localIp: string;
    localPort: number;
    remotePort?: number | null;
    customDomains?: string[] | null;
    enabled: boolean;
  }>;
  warnings: string[];
}

export interface ImportTomlResult {
  profile: ServerProfile;
  proxyCount: number;
  warnings: string[];
  tokenApplied: boolean;
}

export interface ExportConfigResult {
  profileId: string;
  fileName: string;
  content: string;
  redacted: boolean;
  proxyCount: number;
}

export type CheckStatus = "pass" | "warn" | "fail" | "skip";

export interface DiagnosticsCheck {
  id: string;
  status: CheckStatus;
  title: string;
  detail: string;
  fixHint?: string | null;
}

export interface DiagnosticsReport {
  profileId: string;
  checks: DiagnosticsCheck[];
  finishedAt: string;
}

export interface PortCheckResult {
  host: string;
  port: number;
  status: CheckStatus;
  listening: boolean;
  detail: string;
}

export interface HostTarget {
  platform: string;
  architecture: string;
  assetSuffix: string;
}

export interface OfficialRelease {
  version: string;
  tagName: string;
  publishedAt?: string | null;
  prerelease: boolean;
  compatible: boolean;
  installed: boolean;
  recommended: boolean;
  latest: boolean;
  assetName?: string | null;
  downloadUrl?: string | null;
  size?: number | null;
  checksumUrl?: string | null;
}

export interface OfficialCatalog {
  host: HostTarget;
  releases: OfficialRelease[];
  fetchedAt: string;
  recommendedVersion: string;
  recommendedFallback: boolean;
}

export interface TunnelRuntimeState {
  name: string;
  state: TunnelState | string;
}

export interface ConnectionSnapshot {
  profileId: string;
  state: ConnectionState;
  pid?: number | null;
  runtimeId?: string | null;
  runtimeVersion?: string | null;
  startedAt?: string | null;
  lastError?: string | null;
  tunnelStates?: TunnelRuntimeState[];
  latencyMs?: number | null;
}

export interface BatchFailure {
  profileId: string;
  profileName: string;
  error: string;
}

export interface BatchConnectionResult {
  succeeded: ConnectionSnapshot[];
  failed: BatchFailure[];
}

export type CloseBehavior = "tray" | "quit" | "ask";
export type ThemePreference = "light" | "dark" | "system";

export interface UpdateCheckResult {
  available: boolean;
  currentVersion: string;
  version?: string | null;
  notes?: string | null;
  message: string;
}

export interface NotificationSettings {
  connected: boolean;
  disconnected: boolean;
  authFailed: boolean;
  /** 发现应用新版本时是否发送系统通知 */
  updateAvailable: boolean;
}

export interface LogSettings {
  level: string;
  retentionDays: number;
  maxFileSizeMb: number;
  maxFilesPerProfile: number;
}

export interface AppSettings {
  schemaVersion: number;
  locale: string;
  theme: ThemePreference;
  closeBehavior: CloseBehavior;
  launchAtLogin: boolean;
  launchMinimized: boolean;
  defaultStartDelaySeconds: number;
  notifications: NotificationSettings;
  logs: LogSettings;
}

export interface UpdateSettingsRequest {
  closeBehavior?: CloseBehavior;
  launchAtLogin?: boolean;
  launchMinimized?: boolean;
  defaultStartDelaySeconds?: number;
  locale?: string;
  theme?: ThemePreference;
  notifications?: NotificationSettings;
  logs?: LogSettings;
}

export interface LogLineEvent {
  profileId: string;
  stream: string;
  level: string;
  message: string;
  timestamp: string;
}
