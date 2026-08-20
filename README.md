# Frpilot

<p align="center">
  <img src="branding/frpilot-logo.png" alt="Frpilot" width="128" height="128" />
</p>

<p align="center">
  <strong>Frpilot</strong> — 跨平台极简 frpc 桌面控制中心<br />
  Windows / macOS · Tauri 2 · React · TypeScript · Rust · MIT
</p>

用桌面界面管理服务器、隧道和 frpc 版本——不用手写 TOML，也不用自己盯着命令行进程。

> **v1.0.0** 正式版（功能冻结）。安装包当前**未签名**——可正常使用，首次打开需按系统提示放行；应用内「检查更新」可提示新版本，**自动安装**需后续配置签名发布。暂无 Linux 桌面构建。

仓库：https://github.com/leapfu/frpilot

## 界面预览

### 概览

<img src="docs/概览.png" alt="概览" width="800" />

### 服务器

<img src="docs/服务器.png" alt="服务器" width="800" />

### 隧道

<img src="docs/隧道.png" alt="隧道" width="800" />

### 运行时

<img src="docs/运行时.png" alt="运行时" width="800" />

### 日志

<img src="docs/日志.png" alt="日志" width="800" />

### 诊断

<img src="docs/诊断.png" alt="诊断" width="800" />

### 设置

<img src="docs/设置.png" alt="设置" width="800" />

## 功能

| 能力       | 说明                                                                                         |
| ---------- | -------------------------------------------------------------------------------------------- |
| 服务器档案 | 多台 frps 独立管理，一档一进程；详情抽屉含隧道 / 配置 / 备份 / 诊断                          |
| 隧道       | TCP / UDP / HTTP / HTTPS / STCP / XTCP（含 subdomain、locations、secretKey）                 |
| 运行时     | 官方版本下载（SHA-256）、本机发现、自定义导入；引用保护、能力矩阵提示                        |
| 连接       | 启停重启、批量启停、自动重连、永久错误分类、frps 可达性探测；唤醒 / 网络恢复后可提示重连     |
| 配置       | 表单编辑 → 按版本生成 TOML；导入、脱敏导出、备份恢复、`frpc verify`                          |
| 日志与诊断 | 过滤 / 搜索、虚拟列表、轮转落盘；本地端口检查与诊断汇总                                      |
| 桌面       | 托盘（按服务器启停）、关闭最小化到托盘、开机启动 / 启动最小化、通知、系统主题、⌘K 命令面板 |
| 界面       | 简体中文 / English；可检查更新（未签名包暂不支持应用内自动安装）                             |

**不做的事：** 不托管 / 不售卖 frps，不做账号与云同步，不重写 FRP 协议——只做本地配置与进程控制层。

## 设计原则

- **不修改 frpc**：永远调用官方二进制，版本差异用能力提示消化
- **一档一进程**：配置与日志按服务器隔离
- **Token 进系统凭据库**（Keychain / Credential Manager），不进 SQLite
- **结构化数据是源**，TOML 是按目标版本生成的运行产物

## 快速开始

### 环境要求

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
npm run lint           # ESLint
npm run format:check   # Prettier 检查
npm test               # 前端单元测试（Vitest）
npm run verify         # check + lint + format + test + build（CI 同款）
npm run build          # 前端生产构建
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

- 当前安装包**未签名**（正式功能已冻结；签名与可安装自动更新计划后续补齐）
- 「设置 → 检查应用更新」读取 GitHub Releases 的 `latest.json`。在未配置更新签名密钥前，一般只能获知新版本，需手动下载安装包
- macOS 可能提示无法验证开发者：在「隐私与安全性」中仍允许，或执行  
  `xattr -dr com.apple.quarantine /path/to/Frpilot.app`
- Windows SmartScreen 可能拦截：仅在信任构建来源时选择「仍要运行」

## 数据与安全

应用内也可：**设置 → 打开文件夹**。

| 平台    | 路径                                             |
| ------- | ------------------------------------------------ |
| macOS   | `~/Library/Application Support/com.frpilot.app/` |
| Windows | `%APPDATA%\com.frpilot.app\`                     |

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
- **迁移**：完全退出后复制整个数据目录；到新机器后通常需**重新填写 Token**（凭据库不会随文件夹带走）。跨平台请重建配置，不要直接拷目录
- **卸载**：退出应用 → 卸载程序 → 如需清数据再删上述目录；可选清理系统凭据中与 `com.frpilot.app` 相关的条目
- **排障顺序**：日志 → 诊断（含 `frpc verify`）→ 设置中打开数据目录核对；反馈时用脱敏日志 / 脱敏导出，不要贴 Token
## 技术栈

| 层     | 技术                                                                           |
| ------ | ------------------------------------------------------------------------------ |
| 桌面壳 | Tauri 2                                                                        |
| 前端   | React 19、TypeScript、Vite、Vitest、ESLint、Prettier                           |
| 后端   | Rust（进程、配置、凭据、诊断、运行时、托盘）                                   |
| 存储   | SQLite + 系统凭据库                                                            |
| CI     | GitHub Actions（`npm run verify` + Rust fmt/clippy/test；多平台 Release 产物） |

## 项目结构

```text
frpilot/
├── branding/                 # Logo
├── src/                      # React 前端
│   ├── components/           # 面板、弹窗、详情抽屉
│   ├── hooks/                # 启动、工作区、设置、运行时发现等
│   ├── lib/                  # 导航、诊断提示、格式化等工具
│   ├── styles/               # 设计令牌与布局样式
│   ├── types/
│   └── i18n.ts               # 界面中英词典
├── src-tauri/                # Rust / Tauri 后端
│   ├── src/
│   │   ├── application/      # 业务服务（含 config_service）
│   │   ├── commands/
│   │   ├── domain/
│   │   ├── frpc/             # 进程管理
│   │   ├── infrastructure/   # 数据库、凭据、官方发布
│   │   ├── desktop/          # 托盘、通知
│   │   └── i18n.rs           # 托盘 / 通知 / 诊断文案
│   └── icons/
├── docs/                     # README 截图等静态资源
└── .github/workflows/
```

## 路线图

阶段目标以可验收为准，不承诺具体发布日期。不引入账户、云同步、计费或托管 frps。

| 版本                 | 目标                                                                 |
| -------------------- | -------------------------------------------------------------------- |
| v0.1.0               | 技术 MVP：结构化配置 → 校验 → 启停 frpc → 日志                       |
| v0.2.x – v0.3.x      | 六种代理、官方运行时、诊断、托盘 / 通知 / 主题、中英界面等桌面能力   |
| **v1.0.0**（当前）   | 功能正式冻结；公开安装包（**暂未代码签名**）；手动升级为主           |
| 后续                 | 代码签名与公证、可安装的自动更新、高级 TLS / OIDC、测试与迁移加固等  |

### v1.0.0 包含

- 服务器 / 隧道 CRUD，TCP/UDP/HTTP/HTTPS/STCP/XTCP，Token 进系统凭据库
- 官方运行时下载（SHA-256）、本机发现、自定义导入、引用保护、能力矩阵
- 配置导入 / 脱敏导出 / 备份恢复、`frpc verify`、详情抽屉
- 自动重连与永久错误分类、frps 健康探测、唤醒 / 网络恢复提示
- 日志过滤搜索与虚拟列表、本地端口与诊断汇总
- 托盘按服务器启停、关闭到托盘、开机启动 / 启动最小化、通知、系统主题、⌘K
- 简体中文 / English；设置中可检查更新（自动安装待签名发布后启用）
- CI：`npm run verify` + Rust fmt / clippy / test；多平台 Release 产物

### 已知限制

- 安装包未签名 / 未公证；macOS / Windows 可能拦截，需手动放行
- 应用内更新目前以「检查到新版本」为主，完整自动安装依赖后续签名密钥与产物
- 暂无 Linux GUI；OIDC / 高级 TLS 表单、流量统计等不在 1.0 范围

### 后续方向（不承诺排期）

代码签名与可安装自动更新、推荐运行时更新机制、脱敏诊断包、OIDC / 高级 TLS、连接统计、SUDP / 插件、配置模板等。

## 贡献

欢迎 Issue 与 Pull Request。提交前请尽量跑通：

```bash
npm run verify
cd src-tauri && cargo fmt --all -- --check && cargo clippy --lib -- -D warnings && cargo test --lib
```

## 致谢

感谢 [LINUX DO](https://linux.do) 社区。

## 许可

本项目以 [MIT License](LICENSE) 发布。

捆绑或下载的 **frpc 官方二进制**遵循其上游许可证（与本仓库 LICENSE 独立）。
