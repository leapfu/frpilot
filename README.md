# FRPC Desktop

一个计划支持 Windows 和 macOS 的 frpc 图形客户端。

> 当前状态：v0.1.0 工程骨架已建立，前端原型和首批 Rust 运行时探测代码已完成。

## 产品目标

让用户不需要直接维护 TOML 和命令行进程，也能完成：

- 管理多个 frps 服务器。
- 创建和管理 TCP、UDP、HTTP、HTTPS 隧道。
- 为每台服务器选择独立的 frpc 版本。
- 启动、停止、重启并查看连接状态。
- 查看脱敏日志和运行诊断。
- 使用系统托盘、开机启动和后台运行。

## 核心设计决定

- 技术方向：Tauri 2 + React + TypeScript + Rust。
- 不修改 frpc，也不重新实现 FRP 协议。
- 一台服务器对应一个 frpc 进程。
- 每台服务器可以跟随推荐版本或固定特定 frpc 版本。
- 支持内置、官方下载和用户导入三种运行时来源。
- 保存配置前必须使用该服务器绑定的 frpc 执行验证。
- Token 与普通业务数据分开，保存到系统安全凭据库。
- 结构化数据是源，TOML 是按版本生成的运行产物。

## 文档

- [产品需求](docs/product-requirements.md)
- [技术架构](docs/architecture.md)
- [数据模型](docs/data-model.md)
- [页面与交互流程](docs/ui-flow.md)
- [版本路线](docs/roadmap.md)
- [架构决策记录](docs/decisions/README.md)

## 初始版本范围

v0.1.0 首先验证以下完整链路：

```text
添加服务器
→ 安全保存 Token
→ 选择 frpc 运行时
→ 创建 TCP 隧道
→ 生成 TOML
→ 使用所选版本验证
→ 启动 frpc
→ 显示状态与实时日志
→ 停止并确认进程退出
```

v0.1.0 从底层支持多运行时，但暂不包含官方历史版本下载页面、系统托盘和完整代理类型。

## 本地开发

前端预览：

```bash
npm install
npm run dev
```

前端检查和生产构建：

```bash
npm run check
npm run build
```

完整桌面开发需要先安装 Rust 工具链，然后运行：

```bash
npm run tauri dev
```

## 当前实现

- Tauri 2 + React + TypeScript 工程骨架。
- 桌面控制台高保真界面。
- 前端服务器、隧道和运行时类型模型。
- Rust Profile/Runtime 初始领域模型。
- 自定义 frpc 可执行文件版本探测命令。

## 下一步

1. 安装 Rust 工具链并完成 Tauri 桌面构建。
2. 建立 SQLite schema 和迁移。
3. 接入系统安全凭据接口。
4. 实现 TOML 生成和绑定版本 `verify`。
5. 实现真实 frpc 进程启停和日志流。
