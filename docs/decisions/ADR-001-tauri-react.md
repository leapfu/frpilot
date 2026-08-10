# ADR-001：使用 Tauri 2 + React

- 状态：Accepted
- 日期：2026-08-07

## 背景

产品需要同时支持 Windows 和 macOS，提供现代桌面界面，并可靠地管理本地 frpc 进程、文件、托盘和系统凭据。

## 决策

使用 Tauri 2 作为桌面框架，React + TypeScript 作为 UI，Rust 实现本地能力。

## 结果

- 共享主要 UI 代码。
- Rust 层负责安全和系统集成。
- 团队需要同时维护 TypeScript 和 Rust。
- 正式发布仍需分别完成 Windows 签名和 macOS 签名、公证。
