# Frpilot

<p align="center">
  <img src="branding/frpilot-logo.png" alt="Frpilot" width="128" height="128" />
</p>

<p align="center">
  <strong>Frpilot</strong> — 跨平台极简 frpc 桌面控制中心<br />
  Windows / macOS · Tauri 2 · React · TypeScript · Rust · MIT
</p>

用桌面界面管理服务器、隧道和 frpc 版本——不用手写 TOML，也不用自己盯着命令行进程。

> **v0.2.0** 开发者预览。多服务器、多运行时、TCP/UDP/HTTP/HTTPS/STCP/XTCP、官方下载、托盘、诊断与中英界面已可用。安装包默认**未签名**；暂无 Linux 桌面构建。

仓库：https://github.com/leapfu/frpilot

## 界面预览

### 概览

<img src="docs/概览.jpg" alt="概览" width="800" />

### 服务器

<img src="docs/服务器.jpg" alt="服务器" width="800" />

### 隧道

<img src="docs/隧道.png" alt="隧道" width="800" />

### 运行时

<img src="docs/运行时.jpg" alt="运行时" width="800" />

### 日志

<img src="docs/日志.png" alt="日志" width="800" />

### 诊断

<img src="docs/诊断.jpg" alt="诊断" width="800" />

### 设置

<img src="docs/设置.jpg" alt="设置" width="800" />

## 功能

| 能力 | 说明 |
| --- | --- |
| 服务器档案 | 多台 frps 独立管理，一档一进程 |
| 隧道 | TCP / UDP / HTTP / HTTPS / STCP / XTCP（含 subdomain、locations、secretKey） |
| 运行时 | 官方版本下载（SHA-256）、本机发现、自定义导入；引用保护 |
| 连接 | 启停重启、自动重连、永久错误分类、frps 可达性探测 |
| 配置 | 表单编辑 → 按版本生成 TOML；导入、脱敏导出、备份恢复 |
| 日志与诊断 | 过滤 / 搜索、轮转落盘、本地端口检查、配置 verify |
| 桌面 | 托盘按服务器启停、开机启动、通知、深色模式、⌘K、简体中文 / English、检查更新 |

**不做的事：** 不托管 / 不售卖 frps，不做账号与云同步，不重写 FRP 协议——只做本地配置与进程控制层。

## 设计原则

- **不修改 frpc**：永远调用官方二进制，版本差异用能力提示消化
- **一档一进程**：配置与日志按服务器隔离
- **Token 进系统凭据库**（Keychain / Credential Manager），不进 SQLite
- **结构化数据是源**，TOML 是按目标版本生成的运行产物

## 快速开始

### 环境

- [Node.js](https://nodejs.org/) 22+
- [Rust](https://rustup.rs/) stable
- Tauri 2 平台依赖见 [官方文档](https://v2.tauri.app/start/prerequisites/)
  - macOS：Xcode Command Line Tools
  - Windows：WebView2、MSVC 构建工具

### 开发运行

```bash
git clone https://github.com/leapfu/frpilot.git
cd frpilot
npm install
npm run tauri dev
```

常用命令：

```bash
npm run check          # TypeScript 检查
npm run build          # 前端生产构建
npm run dev            # 仅前端预览（无真实进程控制）
npm run tauri build    # 打桌面安装包
```

Rust 侧（在 `src-tauri/`）：

```bash
cargo fmt --all -- --check
cargo clippy --lib -- -D warnings
cargo test --lib
```

### 首次使用

1. 打开应用（无需注册）；界面语言在 **设置** 中切换（简体中文 / English），托盘、通知与诊断文案会一起变
2. **运行时**：从官方列表下载 frpc，或导入本机已有二进制
3. **添加服务器**：地址、端口、Token
4. **添加隧道**（TCP / UDP / HTTP / HTTPS / STCP / XTCP），确认本地服务已在监听
5. **启动**；失败时先看日志，再跑诊断

### 安装包说明

```bash
npm run tauri build
```

产物一般在 `src-tauri/target/release/bundle/`（macOS `.app` / `.dmg`，Windows `.msi` / `.exe`）。

推送 `v*` 标签（或手动跑 **Release** workflow）会在 GitHub Actions 上构建并上传：

- macOS Apple Silicon（`aarch64`）`.dmg`
- macOS Intel（`x64`）`.dmg`
- Windows `.msi` / NSIS `.exe`

- 当前为**未签名**测试包；正式签名计划见 [版本路线](docs/roadmap.md) v0.5.0
- 「设置 → 检查应用更新」读取 GitHub Releases 的 `latest.json`。真正安装更新还需要发布时配置 `TAURI_SIGNING_PRIVATE_KEY`，并把公钥写入 `src-tauri/tauri.conf.json`
- macOS 可能提示无法验证开发者：在「隐私与安全性」中仍允许，或执行  
  `xattr -dr com.apple.quarantine /path/to/Frpilot.app`
- Windows SmartScreen 可能拦截：仅在信任构建来源时选择「仍要运行」

## 数据与安全

应用内也可：**设置 → 打开文件夹**。

| 平台 | 路径 |
| --- | --- |
| macOS | `~/Library/Application Support/com.frpilot.app/` |
| Windows | `%APPDATA%\com.frpilot.app\` |

```text
com.frpilot.app/
├── frpilot.db            # SQLite 业务库
├── settings.json         # 主题、语言、关闭行为、开机启动等
├── runtimes/             # frpc 二进制
├── profiles/<id>/        # 每台服务器的工作目录与 frpc.toml
│   └── backups/
└── logs/<id>/
```

- Token **主存储**在系统凭据库；生成后的 `frpc.toml` 含运行所需密钥，权限受限，属于运行产物
- 迁移机器时复制数据目录后，通常需**重新填写 Token**
- 反馈问题请用脱敏日志 / 脱敏导出，不要贴 Token 或完整带密钥的配置

更细的迁移、卸载与排错见 [安装、迁移与故障排查](docs/install-and-troubleshooting.md)。

## 技术栈

| 层 | 技术 |
| --- | --- |
| 桌面壳 | Tauri 2 |
| 前端 | React 19、TypeScript、Vite |
| 后端 | Rust（进程、配置、凭据、诊断、运行时） |
| 存储 | SQLite + 系统凭据库 |
| CI | GitHub Actions（检查 + 多平台 Release：Windows / macOS Intel / Apple Silicon） |

## 项目结构

```text
frpilot/
├── branding/               # Logo
├── src/                    # React 前端
│   ├── components/
│   ├── lib/
│   ├── types/
│   └── i18n.ts             # 界面中英词典
├── src-tauri/              # Rust / Tauri 后端
│   ├── src/
│   │   ├── application/
│   │   ├── commands/
│   │   ├── domain/
│   │   ├── frpc/
│   │   ├── infrastructure/
│   │   ├── desktop/
│   │   └── i18n.rs         # 托盘 / 通知 / 诊断文案
│   └── capabilities/
├── docs/
└── .github/workflows/
```

## 路线图

| 版本 | 目标 |
| --- | --- |
| **v0.2.0**（当前） | 六种代理（含 STCP/XTCP）、官方运行时、诊断、托盘、中英界面、检查更新 |
| v0.3.0 | 桌面体验打磨，可邀请外部试用 |
| v0.5.0 | 签名安装包、可安装的自动更新、发布流水线 |
| v1.0.0 | 高级 TLS、完整测试与稳定迁移 |

细节与验收条件见 [docs/roadmap.md](docs/roadmap.md)。

## 贡献

欢迎 Issue 与 Pull Request。提交前请尽量跑通：

```bash
npm run check
npm run build
cd src-tauri && cargo fmt --all -- --check && cargo clippy --lib -- -D warnings && cargo test --lib
```

## 致谢

感谢 [LINUX DO](https://linux.do) 社区。

## 许可

本项目以 [MIT License](LICENSE) 发布。

捆绑或下载的 **frpc 官方二进制**遵循其上游许可证（与本仓库 LICENSE 独立）。
