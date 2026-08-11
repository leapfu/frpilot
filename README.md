# FRPC Desktop

跨平台 frpc 图形客户端（Windows / macOS），基于 Tauri 2 + React + TypeScript + Rust。

> 当前状态：**v0.2.0** — 多服务器、多运行时、四种代理类型、官方下载、托盘与诊断已可用。

## 产品目标

- 管理多台 frps 服务器与 TCP / UDP / HTTP / HTTPS 隧道
- 为每台服务器选择推荐或固定 frpc 版本
- 启动前验证配置，启动后查看状态与脱敏日志
- 系统托盘、开机启动、通知与深色模式

## 核心设计

- 不修改 frpc，也不重实现 FRP 协议
- 一台服务器对应一个 frpc 进程
- Token 存入系统安全凭据库，不进 SQLite
- 结构化数据是源，TOML 是按版本生成的运行产物

## 文档

- [产品需求](docs/product-requirements.md)
- [技术架构](docs/architecture.md)
- [数据模型](docs/data-model.md)
- [页面与交互流程](docs/ui-flow.md)
- [版本路线](docs/roadmap.md)
- [架构决策记录](docs/decisions/README.md)

## 本地开发

```bash
npm install
npm run tauri dev
```

前端检查与构建：

```bash
npm run check
npm run build
```

仅前端预览（无真实进程控制）：

```bash
npm run dev
```

## 当前实现（v0.2）

- 服务器 / 隧道 CRUD，Token 安全存储
- 官方运行时下载（SHA-256）、自定义导入、引用保护
- 配置导入 / 脱敏导出 / 备份恢复 / 软删除撤销
- 自动重连、永久错误分类、frps 可达性健康探测
- 日志过滤与轮转、本地端口与配置验证诊断
- 系统托盘（含按服务器启停）、开机启动、通知、主题

## 数据目录

macOS：

`~/Library/Application Support/com.frpc.desktop/`

应用内也可在「设置 → 打开文件夹」直接打开。

## 打包测试安装包

```bash
npm run tauri build
```

产物为未签名测试包；签名与公证见路线图 v0.5.0。

## 下一步

1. Windows / macOS 非签名安装包回归
2. 唤醒 / 网络切换后的连接韧性验证
3. 安装、迁移与故障排查文档
