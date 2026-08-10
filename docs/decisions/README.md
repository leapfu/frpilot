# 架构决策记录（ADR）

本目录记录难以逆转、影响多个模块的技术决策。

| ADR | 状态 | 决策 |
|---|---|---|
| [ADR-001](ADR-001-tauri-react.md) | Accepted | 使用 Tauri 2 + React |
| [ADR-002](ADR-002-process-per-profile.md) | Accepted | 一台服务器对应一个 frpc 进程 |
| [ADR-003](ADR-003-runtime-per-profile.md) | Accepted | 服务器独立绑定 frpc 运行时 |
| [ADR-004](ADR-004-separate-credentials.md) | Accepted | 凭据与业务数据分离 |
| [ADR-005](ADR-005-structured-source.md) | Accepted | 结构化数据为源、TOML 为生成产物 |

ADR 状态使用 `Proposed`、`Accepted`、`Superseded`。
