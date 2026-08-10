# ADR-004：凭据与业务数据分离

- 状态：Accepted
- 日期：2026-08-07

## 背景

frps Token、管理 API 密码等敏感信息不能出现在普通数据库、日志、导出文件和崩溃报告中。

## 决策

业务数据库仅保存 `credentialId`。实际 Secret 保存到 macOS Keychain、Windows Credential Manager/DPAPI 或等价安全适配层。

## 结果

- 配置生成时临时读取明文，并尽快释放。
- 导出和日志默认不包含 Secret。
- 跨平台凭据接口需要独立测试。
- 如果系统凭据库不可用，应用必须明确失败或使用经过审查的加密降级方案，不能静默明文保存。
