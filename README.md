# FRPC Desktop

<p align="center">
  <img src="branding/frpc-desktop-logo.png" alt="FRPC Desktop" width="128" height="128" />
</p>

<p align="center">
  <img src="branding/frpc-desktop-wordmark.png" alt="FRPC Desktop wordmark" width="480" />
</p>

跨平台 frpc 图形客户端（Windows / macOS），基于 **Tauri 2 + React + TypeScript + Rust**。

自备 frps，通过桌面界面管理服务器、隧道与 frpc 版本，无需手写 TOML 或维护命令行进程。

> 当前版本：**v0.2.0** — 开发者预览。多服务器、多运行时、TCP/UDP/HTTP/HTTPS、官方下载、托盘与诊断已可用。安装包默认未签名。

## 功能概览

| 能力 | 说明 |
| --- | --- |
| 服务器档案 | 多台 frps 独立管理，一档一进程 |
| 隧道类型 | TCP / UDP / HTTP / HTTPS（含 subdomain、locations） |
| 运行时 | 官方版本下载（SHA-256）、系统发现、自定义导入；引用保护与磁盘占用 |
| 连接控制 | 启动 / 停止 / 重启、自动重连、永久错误分类、frps 可达性探测 |
| 配置 | 结构化编辑 → 按版本生成 TOML；导入、脱敏导出、备份恢复、软删除撤销 |
| 日志与诊断 | 过滤 / 搜索 / 暂停、轮转落盘、本地端口检查、配置 verify |
| 桌面体验 | 系统托盘（按服务器启停）、开机启动、通知、深色模式、⌘K 命令面板 |

## 设计原则

- **不修改 frpc**，也不重实现 FRP 协议；客户端只做配置与进程控制层
- **一台服务器对应一个 frpc 进程**，配置与日志按档案隔离
- **Token 存系统凭据库**（macOS Keychain / Windows Credential Manager），不进 SQLite
- **结构化数据是源**，TOML 是按目标版本生成的运行产物

## 技术栈

| 层 | 技术 |
| --- | --- |
| 桌面壳 | Tauri 2 |
| 前端 | React 19、TypeScript、Vite |
| 后端 | Rust（进程、配置、凭据、诊断、运行时） |
| 存储 | SQLite（业务数据）+ 系统凭据库（密钥） |
| CI | GitHub Actions（`cargo fmt` / `clippy` / `test` + 前端 `check` / `build`） |

## 环境要求

- [Node.js](https://nodejs.org/) 22+（与 CI 一致）
- [Rust](https://rustup.rs/) stable
- Tauri 2 平台依赖：[官方文档](https://v2.tauri.app/start/prerequisites/)
  - macOS：Xcode Command Line Tools
  - Windows：WebView2、MSVC 构建工具

## 本地开发

```bash
npm install
npm run tauri dev
```

常用命令：

```bash
npm run check          # TypeScript 类型检查
npm run build          # 前端生产构建
npm run dev            # 仅前端预览（无真实进程控制）
npm run tauri build    # 打包桌面安装包
```

Rust 侧（在 `src-tauri/`）：

```bash
cargo fmt --all -- --check
cargo clippy --lib -- -D warnings
cargo test --lib
```

## 项目结构

```text
frpc/
├── branding/               # Logo 与字标
├── src/                    # React 前端
│   ├── components/         # UI 组件
│   ├── lib/                # Tauri 调用、主题、日志状态等
│   └── types/              # 领域类型
├── src-tauri/              # Rust / Tauri 后端
│   ├── icons/              # 应用图标
│   ├── src/
│   │   ├── application/    # 应用服务
│   │   ├── commands/       # Tauri 命令入口
│   │   ├── domain/         # 领域模型
│   │   ├── frpc/           # 进程、配置、探测、日志
│   │   ├── infrastructure/ # SQLite、凭据、设置、官方下载
│   │   └── desktop/        # 托盘、通知
│   └── capabilities/
├── docs/                   # 产品与架构文档
└── .github/workflows/      # CI
```

## 数据目录

应用数据由 Tauri 管理，也可在应用内 **设置 → 打开文件夹** 直接打开。

| 平台 | 路径 |
| --- | --- |
| macOS | `~/Library/Application Support/com.frpc.desktop/` |
| Windows | `%APPDATA%\com.frpc.desktop\` |

目录内容大致为：

```text
com.frpc.desktop/
├── frpc-desktop.db       # SQLite 业务库
├── settings.json         # 主题、关闭行为、开机启动、日志策略等
├── runtimes/             # 已下载/导入的 frpc 二进制
├── profiles/<id>/        # 每台服务器的工作目录与 frpc.toml
│   └── backups/          # 配置备份
└── logs/<id>/            # 按服务器轮转的日志
```

Token 等敏感凭据不在此目录的明文文件中，而在系统凭据库。

## 打包

```bash
npm run tauri build
```

当前产物为**未签名**测试包，便于本机安装验证。macOS Developer ID 签名 / 公证与 Windows 代码签名见 [版本路线](docs/roadmap.md) 中的 v0.5.0。

## 文档

| 文档 | 说明 |
| --- | --- |
| [安装、迁移与故障排查](docs/install-and-troubleshooting.md) | 安装包、数据目录、迁移卸载、常见问题 |
| [产品需求](docs/product-requirements.md) | 定位、边界与功能需求 |
| [技术架构](docs/architecture.md) | 模块划分与进程边界 |
| [数据模型](docs/data-model.md) | Profile / Proxy / Runtime 等 |
| [页面与交互](docs/ui-flow.md) | 导航与关键流程 |
| [版本路线](docs/roadmap.md) | v0.1 → v1.0 里程碑 |
| [架构决策](docs/decisions/README.md) | ADR 索引 |

## 路线图摘要

| 版本 | 目标 |
| --- | --- |
| **v0.2.0**（当前） | 基本可用：四种代理、官方运行时、诊断与桌面基础能力 |
| v0.3.0 | 桌面体验完善，达到可邀请外部试用 |
| v0.5.0 | 签名安装包、自动更新、发布流水线 |
| v1.0.0 | STCP/XTCP、高级 TLS、完整测试与稳定迁移 |

近期仍待验证：跨平台非签名安装包回归、唤醒 / 网络切换后的连接韧性。

## 贡献

欢迎 Issue 与 Pull Request。提交前请尽量跑通：

```bash
npm run check
npm run build
cd src-tauri && cargo fmt --all -- --check && cargo clippy --lib -- -D warnings && cargo test --lib
```

反馈问题时请使用脱敏日志与诊断结果，不要附带 Token 或含密钥的配置。

## 许可

本项目以 [MIT License](LICENSE) 发布。

捆绑或下载的 **frpc 官方二进制**遵循其上游许可证（与本仓库 LICENSE 独立）。
