# FRPC Desktop 技术架构

- 状态：Draft
- 更新日期：2026-08-07

## 1. 技术选型

推荐基础栈：

- 桌面框架：Tauri 2
- 前端：React + TypeScript
- 状态管理：Zustand
- 样式：Tailwind CSS + 自有设计令牌
- Rust：进程、配置、凭据、文件、诊断和运行时管理
- frpc：官方二进制，作为受控 sidecar/外部运行时
- 本地业务存储：SQLite
- 敏感凭据：macOS Keychain、Windows Credential Manager/DPAPI，必要时由统一适配层封装

选择原则：不修改 frpc，不重新实现 FRP 协议，将桌面应用限定为安全的配置和运行控制层。

## 2. 总体架构

```mermaid
flowchart TB
    UI[React UI] --> APP[应用服务层]
    APP --> PROFILE[服务器与隧道服务]
    APP --> RUNTIME[运行时管理器]
    APP --> PROCESS[frpc 进程管理器]
    APP --> LOG[日志与诊断]
    PROFILE --> DB[(SQLite)]
    PROFILE --> CONFIG[版本感知配置生成器]
    CONFIG --> FILES[配置与备份文件]
    RUNTIME --> BIN[frpc 运行时仓库]
    RUNTIME --> DOWNLOAD[官方版本下载与校验]
    PROCESS --> BIN
    PROCESS --> FILES
    PROCESS --> FRPC[frpc Processes]
    FRPC --> FRPS[Remote frps]
    APP --> SECRETS[凭据适配层]
    SECRETS --> KEYCHAIN[macOS Keychain]
    SECRETS --> CRED[Windows Credential Store]
```

## 3. 进程边界

### 3.1 UI 进程

负责：

- 页面展示和用户交互。
- 表单级同步校验。
- 展示领域状态和订阅事件。

不得负责：

- 拼接任意 shell 命令。
- 直接访问 Token 明文。
- 自己修改 TOML 文件或运行时文件。

### 3.2 Tauri/Rust 主进程

负责：

- 数据访问和 schema 迁移。
- 安全凭据读取与写入。
- 运行时安装、检测、删除和选择。
- 配置生成、验证、备份和原子替换。
- frpc 进程生命周期和日志采集。
- 系统托盘、开机启动、通知和诊断。

### 3.3 frpc 子进程

- 每个运行中的服务器档案最多一个子进程。
- 进程参数由应用代码固定构造。
- 工作目录和配置文件按服务器隔离。
- 日志通过 stdout/stderr 读取并同时轮转落盘。

## 4. 推荐模块结构

```text
src/
├── app/
├── pages/
├── features/
│   ├── profiles/
│   ├── proxies/
│   ├── runtimes/
│   ├── logs/
│   └── settings/
├── components/
├── stores/
└── types/

src-tauri/src/
├── commands/
├── application/
│   ├── profile_service.rs
│   ├── proxy_service.rs
│   ├── runtime_service.rs
│   └── connection_service.rs
├── domain/
│   ├── profile.rs
│   ├── proxy.rs
│   ├── runtime.rs
│   └── connection.rs
├── infrastructure/
│   ├── database/
│   ├── credentials/
│   ├── filesystem/
│   ├── runtime_repository/
│   └── platform/
├── frpc/
│   ├── config_generator.rs
│   ├── config_validator.rs
│   ├── capability_registry.rs
│   ├── process_manager.rs
│   ├── log_parser.rs
│   └── health_checker.rs
└── events/
```

## 5. 核心服务

## 5.1 RuntimeService

职责：

- 列出内置、官方下载和自定义运行时。
- 执行 `frpc --version` 并解析版本。
- 检查平台、架构、文件权限和基本行为。
- 下载指定版本，验证 SHA-256 后原子安装。
- 删除未被引用、未运行的运行时。
- 为 Profile 解析最终运行时：推荐策略或固定版本。

关键约束：

- 下载 URL 不接受来自 UI 的任意地址。
- 自定义运行时必须复制到受管目录，或保存经过用户明确授权的安全引用。
- `runtimeId` 永久稳定，路径可以迁移。

## 5.2 ConfigService

职责：

- 将 Profile + Proxy + Runtime capabilities 转换为 TOML。
- 注入从安全存储临时取得的凭据。
- 为每次验证生成权限受限的临时配置。
- 调用目标运行时执行配置校验。
- 成功后备份旧配置并原子替换。

禁止：

- 在业务数据库保存完整 Token。
- 使用其他 frpc 版本代替目标版本进行验证。
- 校验失败时覆盖最后可用配置。

## 5.3 ProcessManager

职责：

- 保证 Profile 到进程的一对一映射。
- 启动、停止、重启、reload。
- 读取 stdout/stderr、退出状态和 PID。
- 维护运行状态机和重连调度器。
- 应用退出时根据策略停止或保持受控后台运行。

建议内部注册表：

```rust
HashMap<ProfileId, ManagedProcess>
```

`ManagedProcess` 至少包含：

- profile_id
- runtime_id
- pid
- started_at
- current_state
- restart_attempt
- config_revision
- cancellation handle

## 5.4 CredentialService

接口示例：

```rust
trait CredentialStore {
    fn set(&self, id: &str, secret: SecretString) -> Result<()>;
    fn get(&self, id: &str) -> Result<SecretString>;
    fn delete(&self, id: &str) -> Result<()>;
}
```

业务层只保存 `credentialId`。所有日志类型必须避免实现会输出明文的 Debug/Display。

## 5.5 LogService

- 原始日志进入有界队列，避免高速输出拖垮 UI。
- 先进行脱敏，再写文件和发送 UI 事件。
- 结构化解析常见事件：连接成功、认证失败、代理注册失败、重连和退出。
- UI 默认只接收当前可见范围及最近事件。

## 6. 启动流程

```mermaid
sequenceDiagram
    actor User
    participant UI
    participant ConnectionService
    participant RuntimeService
    participant ConfigService
    participant ProcessManager
    participant FRPC

    User->>UI: 点击连接
    UI->>ConnectionService: start(profileId)
    ConnectionService->>RuntimeService: resolve runtime
    RuntimeService-->>ConnectionService: runtime
    ConnectionService->>ConfigService: generate + verify with runtime
    ConfigService-->>ConnectionService: verified config revision
    ConnectionService->>ProcessManager: spawn(profile, runtime, config)
    ProcessManager->>FRPC: start
    FRPC-->>ProcessManager: stdout/stderr
    ProcessManager-->>UI: state/log events
```

启动必须是幂等操作：对已处于 starting/running 状态的 Profile 再次调用，不得启动第二个进程。

## 7. 停止流程

1. 状态切换为 `stopping`。
2. 取消后续自动重连任务。
3. 向 frpc 请求正常终止。
4. 等待最多 5 秒。
5. 超时后强制终止进程树。
6. 关闭日志任务，写入最终退出事件。
7. 状态切换为 `stopped`。

Windows 与 macOS 必须分别验证子进程树清理，避免退出后残留 frpc。

## 8. 配置保存事务

```mermaid
flowchart TD
    A[读取 Profile/Proxy/Runtime] --> B[检查字段和运行时能力]
    B --> C[从安全存储读取凭据]
    C --> D[生成权限受限临时 TOML]
    D --> E[目标 frpc verify]
    E -->|失败| F[删除临时文件并返回结构化错误]
    E -->|成功| G[备份正式配置]
    G --> H[原子替换正式配置]
    H --> I[增加 config revision]
    I --> J[reload 或安全重启]
```

如果 reload/重启失败，配置依然可以保存，但连接状态必须显示失败，并提供恢复上一配置的操作。版本切换事务则必须整体回滚运行时绑定。

## 9. 运行时目录

推荐用户数据目录逻辑结构：

```text
app-data/
├── app.db
├── runtimes/
│   ├── bundled-0.69.0-<platform>-<arch>/
│   │   ├── frpc[.exe]
│   │   └── runtime.json
│   ├── official-<version>-<platform>-<arch>/
│   └── custom-<uuid>/
├── profiles/
│   └── <profile-id>/
│       ├── frpc.toml
│       ├── state.json
│       └── backups/
├── logs/
│   └── <profile-id>/
└── temp/
```

运行时元数据示例：

```json
{
  "id": "official-0.69.0-darwin-arm64",
  "version": "0.69.0",
  "platform": "darwin",
  "architecture": "arm64",
  "source": "official",
  "sha256": "...",
  "verified": true,
  "installedAt": "2026-08-07T10:00:00+08:00"
}
```

## 10. 运行时能力矩阵

不将版本判断散落在 UI 中，统一由 `CapabilityRegistry` 返回：

```ts
interface RuntimeCapabilities {
  configFormats: Array<"toml" | "yaml" | "json">;
  proxyTypes: string[];
  supportsVerify: boolean;
  supportsReload: boolean;
  supportsStoreApi: boolean;
  supportsWireProtocolV2: boolean;
  supportsOidc: boolean;
}
```

初期仅登记应用实际测试过的版本；未知自定义版本使用保守能力集，并以真实 `verify` 结果作为最终判断。

## 11. 前后端通信

Command 用于请求/响应：

- `profile_list/create/update/delete`
- `proxy_create/update/delete`
- `connection_start/stop/restart`
- `runtime_list/import/install/delete`
- `config_preview/validate/restore`
- `diagnostics_run`

Event 用于持续状态：

- `connection://state-changed`
- `connection://log`
- `runtime://download-progress`
- `runtime://installed`
- `diagnostics://progress`

事件载荷必须包含 schema version，避免以后前后端升级时无法兼容。

## 12. 安全设计

### 12.1 命令执行

- 不启动 shell，直接调用已验证的可执行文件。
- 子命令和参数由枚举生成。
- 配置路径由应用生成，不能由页面传入任意路径。
- 自定义二进制必须在导入阶段验证。

### 12.2 凭据

- UI 保存 Token 时通过专用 command 发送，返回后立即清理页面状态。
- Token 不进入 Redux/Zustand 持久化、SQLite、普通日志或崩溃报告。
- 生成配置所需的明文只在最短生命周期内存在。

### 12.3 本地 API

如果启用 frpc webServer/API：

- 地址固定为 `127.0.0.1`。
- 端口由操作系统分配或从受控范围选择。
- 凭据随机生成并存入安全存储。
- 不允许通过隧道配置暴露该端口。

## 13. 跨平台差异

### Windows

- 使用 `.exe` 运行时。
- 验证进程树终止和 Credential Manager/DPAPI。
- 构建 NSIS/MSI 或 MSIX，根据发布渠道决定。
- 正式发布需要代码签名。

### macOS

- 区分 ARM64 和 x86_64。
- 使用 Keychain。
- 正式发布需要 Developer ID 签名、公证和票据装订。
- 处理应用休眠、唤醒和网络切换事件。

## 14. 测试策略

### 单元测试

- 领域字段校验。
- 不同代理类型的 TOML 生成。
- 日志脱敏。
- 版本解析、能力匹配和回滚决策。
- 重连退避和永久错误分类。

### 集成测试

- 使用假 frpc 可执行文件测试启动、输出、异常退出和停止。
- 使用实际支持版本执行 `verify`。
- SQLite 迁移和配置原子写入。
- 运行时下载哈希失败场景。

### 端到端测试

- 添加服务器、TCP 隧道并启动。
- 两台服务器选择不同运行时并同时运行。
- 切换版本失败后恢复旧版本。
- Token 不出现在数据库、日志和导出包。

## 15. 架构决策记录

后续在 `docs/decisions/` 中使用 ADR 记录重要决策，首批包括：

- ADR-001：选择 Tauri 2 而非 Electron/Wails。
- ADR-002：一台服务器对应一个 frpc 进程。
- ADR-003：每台服务器绑定独立运行时。
- ADR-004：凭据与业务数据分离。
- ADR-005：结构化数据为源，TOML 为生成产物。
