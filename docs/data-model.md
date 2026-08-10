# FRPC Desktop 数据模型

- 状态：Draft
- Schema 初始版本：1
- 更新日期：2026-08-07

## 1. 建模原则

- SQLite 保存结构化业务数据。
- 安全凭据只保存外部引用，不保存明文。
- TOML 是生成产物，不是唯一数据源。
- 每个重要表包含创建时间、更新时间和 schema 迁移策略。
- 删除服务器或隧道初期采用软删除，便于撤销和恢复。

## 2. 实体关系

```mermaid
erDiagram
    PROFILE ||--o{ PROXY : contains
    RUNTIME ||--o{ PROFILE : selected_by
    CREDENTIAL ||--o{ PROFILE : authenticates
    PROFILE ||--o{ CONFIG_REVISION : has
    PROFILE ||--o{ CONNECTION_SESSION : runs
    CONNECTION_SESSION ||--o{ LOG_FILE : produces

    PROFILE {
      uuid id PK
      string name
      string server_addr
      int server_port
      string runtime_policy
      uuid runtime_id FK
      string credential_id FK
      bool auto_start
      string state
      int schema_version
    }

    PROXY {
      uuid id PK
      uuid profile_id FK
      string name
      string proxy_type
      bool enabled
      string local_ip
      int local_port
      int remote_port
      json options
    }

    RUNTIME {
      uuid id PK
      string version
      string source
      string platform
      string architecture
      string managed_path
      string sha256
      bool verified
    }
```

## 3. Profile

```ts
interface Profile {
  id: string;
  name: string;
  serverAddr: string;
  serverPort: number;
  authType: "token";
  credentialId: string | null;
  runtimePolicy: "recommended" | "pinned";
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
```

约束：

- `name`：1-80 字符。
- `serverAddr`：域名、IPv4 或 IPv6，不包含协议头。
- `serverPort`：1-65535。
- `runtimePolicy = pinned` 时必须有 `runtimeId`。
- `runtimePolicy = recommended` 时运行前解析为当前推荐运行时，并记录本次实际使用的 runtimeId。

## 4. Proxy

使用公共字段加类型专属 options：

```ts
interface ProxyBase {
  id: string;
  profileId: string;
  name: string;
  type: "tcp" | "udp" | "http" | "https";
  enabled: boolean;
  localIp: string;
  localPort: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

type ProxyConfig =
  | (ProxyBase & { type: "tcp"; options: TcpOptions })
  | (ProxyBase & { type: "udp"; options: UdpOptions })
  | (ProxyBase & { type: "http"; options: HttpOptions })
  | (ProxyBase & { type: "https"; options: HttpsOptions });
```

```ts
interface TcpOptions {
  remotePort: number;
}

interface UdpOptions {
  remotePort: number;
}

interface HttpOptions {
  customDomains: string[];
  subdomain?: string;
  locations: string[];
  hostHeaderRewrite?: string;
}

interface HttpsOptions {
  customDomains: string[];
  subdomain?: string;
}
```

约束：

- 同一 Profile 下代理名称唯一。
- `localIp` 默认 `127.0.0.1`。
- 本地和远程端口范围 1-65535。
- HTTP/HTTPS 至少包含 customDomains 或 subdomain 之一。

## 5. Runtime

```ts
interface Runtime {
  id: string;
  version: string;
  source: "bundled" | "official" | "custom";
  platform: "windows" | "darwin";
  architecture: "x86_64" | "aarch64";
  managedPath: string;
  sha256: string | null;
  verificationState: "pending" | "verified" | "failed";
  verificationError: string | null;
  capabilitiesKey: string;
  installedAt: string;
  lastCheckedAt: string;
}
```

版本号不能假设永远满足严格 SemVer。自定义构建额外保存 `rawVersionOutput`，排序时优先使用解析后的版本，无法解析时放入“自定义/未知”。

## 6. Credential Reference

SQLite 中只保存：

```ts
interface CredentialReference {
  id: string;
  kind: "frps-token" | "frpc-admin";
  provider: "macos-keychain" | "windows-credential" | "encrypted-fallback";
  providerKey: string;
  createdAt: string;
  updatedAt: string;
}
```

实际 Secret 由系统凭据库保存。

## 7. ConfigRevision

```ts
interface ConfigRevision {
  id: string;
  profileId: string;
  revision: number;
  runtimeId: string;
  filePath: string;
  sha256: string;
  validationState: "valid" | "invalid";
  createdReason: "save" | "import" | "runtime-switch" | "restore";
  createdAt: string;
}
```

只保留最近 5 个有效版本；用户手动标记为保留的版本不参与自动清理。

## 8. Connection Session

运行态不完全依赖数据库，但历史会话可用于诊断：

```ts
interface ConnectionSession {
  id: string;
  profileId: string;
  runtimeId: string;
  configRevision: number;
  processId: number | null;
  startedAt: string;
  endedAt: string | null;
  endReason: "user" | "crash" | "auth-error" | "config-error" | "app-exit" | null;
  exitCode: number | null;
  lastErrorCode: string | null;
}
```

## 9. Settings

```ts
interface AppSettings {
  schemaVersion: number;
  locale: "zh-CN" | "en-US";
  theme: "system" | "light" | "dark";
  closeBehavior: "tray" | "quit" | "ask";
  launchAtLogin: boolean;
  launchMinimized: boolean;
  defaultStartDelaySeconds: number;
  notifications: {
    connected: boolean;
    disconnected: boolean;
    authFailed: boolean;
    updateAvailable: boolean;
  };
  logs: {
    level: "debug" | "info" | "warn" | "error";
    retentionDays: number;
    maxFileSizeMb: number;
    maxFilesPerProfile: number;
  };
}
```

## 10. 状态不落库原则

以下内容以运行内存和事件为准，不作为可恢复的事实直接落库：

- `starting`、`connecting`、`reconnecting` 等瞬时状态。
- 当前 PID 是否仍存活。
- 当前隧道实时状态。
- 下载进度。

数据库只记录历史和最后已知摘要。应用启动时必须重新探测，不得把上次关闭前的 `running` 当作当前运行事实。

## 11. 建议 SQLite 表

```text
schema_migrations
profiles
proxies
runtimes
credential_references
config_revisions
connection_sessions
app_settings
```

日志不存 SQLite，使用轮转文件；UI 搜索初期仅搜索加载范围，后续需要全文索引时再单独设计。

## 12. 删除策略

- Profile/Proxy：先软删除，默认保留 7 天。
- Runtime：不软删除；检查引用和运行状态后物理删除受管目录。
- Credential：最后一个引用移除后，从系统凭据库删除。
- ConfigRevision：按保留策略物理清理。
- Log：按日志设置轮转和过期清理。
