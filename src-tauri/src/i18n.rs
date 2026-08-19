//! Minimal zh-CN / en-US strings for tray, notifications, diagnostics, and summary views.

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Locale {
    #[default]
    ZhCn,
    EnUs,
}

impl Locale {
    pub fn parse(value: &str) -> Self {
        if value.eq_ignore_ascii_case("en-US") || value.eq_ignore_ascii_case("en") {
            Self::EnUs
        } else {
            Self::ZhCn
        }
    }
}

pub fn t(locale: Locale, key: &str) -> &'static str {
    match (locale, key) {
        // Tray
        (Locale::ZhCn, "tray.show") => "打开主窗口",
        (Locale::EnUs, "tray.show") => "Show window",
        (Locale::ZhCn, "tray.start_all") => "启动全部",
        (Locale::EnUs, "tray.start_all") => "Start all",
        (Locale::ZhCn, "tray.stop_all") => "停止全部",
        (Locale::EnUs, "tray.stop_all") => "Stop all",
        (Locale::ZhCn, "tray.quit") => "退出",
        (Locale::EnUs, "tray.quit") => "Quit",
        (Locale::ZhCn, "tray.start") => "启动",
        (Locale::EnUs, "tray.start") => "Start",
        (Locale::ZhCn, "tray.stop") => "停止",
        (Locale::EnUs, "tray.stop") => "Stop",
        (Locale::ZhCn, "tray.open") => "打开",
        (Locale::EnUs, "tray.open") => "Open",
        (Locale::ZhCn, "tray.tooltip_ok") => "Frpilot · {running} 已连接",
        (Locale::EnUs, "tray.tooltip_ok") => "Frpilot · {running} connected",
        (Locale::ZhCn, "tray.tooltip_fail") => "Frpilot · {running} 已连接 · {failed} 异常",
        (Locale::EnUs, "tray.tooltip_fail") => {
            "Frpilot · {running} connected · {failed} failed"
        }

        // Notifications
        (Locale::ZhCn, "notify.connected_title") => "连接成功",
        (Locale::EnUs, "notify.connected_title") => "Connected",
        (Locale::ZhCn, "notify.connected_body") => "{name} 已连接",
        (Locale::EnUs, "notify.connected_body") => "{name} is connected",
        (Locale::ZhCn, "notify.auth_title") => "认证失败",
        (Locale::EnUs, "notify.auth_title") => "Authentication failed",
        (Locale::ZhCn, "notify.auth_body") => "{name}：{error}",
        (Locale::EnUs, "notify.auth_body") => "{name}: {error}",
        (Locale::ZhCn, "notify.error_title") => "连接异常",
        (Locale::EnUs, "notify.error_title") => "Connection error",
        (Locale::ZhCn, "notify.error_body") => "{name}：{error}",
        (Locale::EnUs, "notify.error_body") => "{name}: {error}",
        (Locale::ZhCn, "notify.reconnect_title") => "连接中断",
        (Locale::EnUs, "notify.reconnect_title") => "Connection interrupted",
        (Locale::ZhCn, "notify.reconnect_body") => "{name}：{error}",
        (Locale::EnUs, "notify.reconnect_body") => "{name}: {error}",
        (Locale::ZhCn, "notify.unknown_error") => "未知错误",
        (Locale::EnUs, "notify.unknown_error") => "Unknown error",
        (Locale::ZhCn, "notify.reconnect_ready") => "准备自动重连",
        (Locale::EnUs, "notify.reconnect_ready") => "Preparing to reconnect",
        (Locale::ZhCn, "notify.update_title") => "发现新版本",
        (Locale::EnUs, "notify.update_title") => "Update available",
        (Locale::ZhCn, "notify.update_body") => "Frpilot v{version} 已发布，可在设置中查看。",
        (Locale::EnUs, "notify.update_body") => {
            "Frpilot v{version} is available. Check Settings for details."
        }

        // Updater command
        (Locale::ZhCn, "update.found") => "发现新版本 v{version}",
        (Locale::EnUs, "update.found") => "Update available: v{version}",
        (Locale::ZhCn, "update.latest") => "当前已是最新版本",
        (Locale::EnUs, "update.latest") => "You are on the latest version",
        (Locale::ZhCn, "update.check_failed") => {
            "暂时无法检查更新：{error}。自动更新需签名发布包与 GitHub latest.json。"
        }
        (Locale::EnUs, "update.check_failed") => {
            "Could not check for updates: {error}. Signed releases and GitHub latest.json are required."
        }

        // Profile summary views
        (Locale::ZhCn, "view.runtime_none") => "未选择",
        (Locale::EnUs, "view.runtime_none") => "Not set",
        (Locale::ZhCn, "view.follow_recommended") => "跟随推荐",
        (Locale::EnUs, "view.follow_recommended") => "Follow recommended",
        (Locale::ZhCn, "view.bundled_recommended") => "内置推荐",
        (Locale::EnUs, "view.bundled_recommended") => "Bundled recommended",
        (Locale::ZhCn, "view.pinned_official") => "固定官方版本",
        (Locale::EnUs, "view.pinned_official") => "Pinned official",
        (Locale::ZhCn, "view.custom_version") => "自定义版本",
        (Locale::EnUs, "view.custom_version") => "Custom version",
        (Locale::ZhCn, "view.pinned_version") => "固定版本",
        (Locale::EnUs, "view.pinned_version") => "Pinned version",
        (Locale::ZhCn, "view.private") => "私密",
        (Locale::EnUs, "view.private") => "Private",

        // Diagnostics titles
        (Locale::ZhCn, "diag.process") => "进程状态",
        (Locale::EnUs, "diag.process") => "Process",
        (Locale::ZhCn, "diag.runtime") => "运行时",
        (Locale::EnUs, "diag.runtime") => "Runtime",
        (Locale::ZhCn, "diag.credential") => "认证令牌",
        (Locale::EnUs, "diag.credential") => "Auth token",
        (Locale::ZhCn, "diag.dns") => "DNS 解析",
        (Locale::EnUs, "diag.dns") => "DNS lookup",
        (Locale::ZhCn, "diag.frps_port") => "frps 端口",
        (Locale::EnUs, "diag.frps_port") => "frps port",
        (Locale::ZhCn, "diag.local_port") => "本地端口",
        (Locale::EnUs, "diag.local_port") => "Local port",
        (Locale::ZhCn, "diag.local_port_named") => "本地端口 · {name}",
        (Locale::EnUs, "diag.local_port_named") => "Local port · {name}",
        (Locale::ZhCn, "diag.config_verify") => "配置验证",
        (Locale::EnUs, "diag.config_verify") => "Config verify",
        (Locale::ZhCn, "diag.auth_hint") => "鉴权结果",
        (Locale::EnUs, "diag.auth_hint") => "Auth result",

        // Diagnostics details / hints
        (Locale::ZhCn, "diag.process_running") => "运行中{pid}",
        (Locale::EnUs, "diag.process_running") => "Running{pid}",
        (Locale::ZhCn, "diag.process_reconnecting") => "正在重连",
        (Locale::EnUs, "diag.process_reconnecting") => "Reconnecting",
        (Locale::ZhCn, "diag.process_starting") => "正在启动",
        (Locale::EnUs, "diag.process_starting") => "Starting",
        (Locale::ZhCn, "diag.process_failed") => "连接失败",
        (Locale::EnUs, "diag.process_failed") => "Connection failed",
        (Locale::ZhCn, "diag.process_stopped") => "当前未连接",
        (Locale::EnUs, "diag.process_stopped") => "Not connected",
        (Locale::ZhCn, "diag.fix_wait_logs") => "等待连接稳定，或查看实时日志",
        (Locale::EnUs, "diag.fix_wait_logs") => "Wait for the connection to stabilize, or check live logs",
        (Locale::ZhCn, "diag.fix_retry_conn") => "检查 Token、运行时和 frps 连通性后重试",
        (Locale::EnUs, "diag.fix_retry_conn") => {
            "Check the token, runtime, and frps connectivity, then retry"
        }
        (Locale::ZhCn, "diag.fix_start_conn") => "可在概览或服务器页启动连接",
        (Locale::EnUs, "diag.fix_start_conn") => "Start the connection from Overview or Servers",
        (Locale::ZhCn, "diag.fix_runtime_arch") => {
            "当前运行时平台/架构与本机不一致，建议重新下载或导入"
        }
        (Locale::EnUs, "diag.fix_runtime_arch") => {
            "Runtime platform/arch does not match this machine; re-download or import"
        }
        (Locale::ZhCn, "diag.fix_import_runtime") => "在运行时页导入或下载可用的 frpc",
        (Locale::EnUs, "diag.fix_import_runtime") => "Import or download a usable frpc on the Runtimes page",
        (Locale::ZhCn, "diag.cred_ok") => "系统凭据库中已保存 Token",
        (Locale::EnUs, "diag.cred_ok") => "Token is stored in the system credential store",
        (Locale::ZhCn, "diag.cred_empty") => "Token 为空",
        (Locale::EnUs, "diag.cred_empty") => "Token is empty",
        (Locale::ZhCn, "diag.cred_missing") => "未配置 Token",
        (Locale::EnUs, "diag.cred_missing") => "No token configured",
        (Locale::ZhCn, "diag.fix_edit_token") => "编辑服务器并重新填写 Token",
        (Locale::EnUs, "diag.fix_edit_token") => "Edit the server and enter the token again",
        (Locale::ZhCn, "diag.fix_add_token") => "编辑服务器并填写 Token",
        (Locale::EnUs, "diag.fix_add_token") => "Edit the server and enter a token",
        (Locale::ZhCn, "diag.reachable") => "{target} 可连接",
        (Locale::EnUs, "diag.reachable") => "{target} is reachable",
        (Locale::ZhCn, "diag.unreachable") => "{target} 无法连接：{error}",
        (Locale::EnUs, "diag.unreachable") => "{target} unreachable: {error}",
        (Locale::ZhCn, "diag.fix_network") => "检查服务器地址、端口和网络连通性",
        (Locale::EnUs, "diag.fix_network") => "Check server address, port, and network connectivity",
        (Locale::ZhCn, "diag.dns_empty") => "未解析到地址：{endpoint}",
        (Locale::EnUs, "diag.dns_empty") => "No address resolved for {endpoint}",
        (Locale::ZhCn, "diag.dns_failed") => "DNS 解析失败：{error}",
        (Locale::EnUs, "diag.dns_failed") => "DNS lookup failed: {error}",
        (Locale::ZhCn, "diag.fix_server_addr") => "检查 serverAddr 是否正确",
        (Locale::EnUs, "diag.fix_server_addr") => "Check that serverAddr is correct",
        (Locale::ZhCn, "diag.no_tunnels") => "没有启用的隧道",
        (Locale::EnUs, "diag.no_tunnels") => "No enabled tunnels",
        (Locale::ZhCn, "diag.fix_add_tunnel") => "添加并启用至少一条隧道",
        (Locale::EnUs, "diag.fix_add_tunnel") => "Add and enable at least one tunnel",
        (Locale::ZhCn, "diag.skip_visitor") => {
            "STCP/XTCP visitor 绑定本地端口，跳过服务监听检查"
        }
        (Locale::EnUs, "diag.skip_visitor") => {
            "STCP/XTCP visitor binds a local port; skipping service listen check"
        }
        (Locale::ZhCn, "diag.skip_udp") => "UDP 隧道跳过 TCP 连通性检查",
        (Locale::EnUs, "diag.skip_udp") => "UDP tunnels skip the TCP connectivity check",
        (Locale::ZhCn, "diag.fix_local_service") => "确认本地服务已启动，或检查 IP/端口配置",
        (Locale::EnUs, "diag.fix_local_service") => {
            "Confirm the local service is running, or check IP/port settings"
        }
        (Locale::ZhCn, "diag.fix_verify_output") => "根据 frpc verify 输出修正隧道或服务器配置",
        (Locale::EnUs, "diag.fix_verify_output") => {
            "Fix tunnel or server config based on frpc verify output"
        }
        (Locale::ZhCn, "diag.fix_runtime_exec") => "确认运行时可执行，并检查配置文件权限",
        (Locale::EnUs, "diag.fix_runtime_exec") => {
            "Confirm the runtime is executable and check config file permissions"
        }
        (Locale::ZhCn, "diag.fix_prepare_verify") => "补全 Token 与隧道后重试验证",
        (Locale::EnUs, "diag.fix_prepare_verify") => "Add token and tunnels, then verify again",
        (Locale::ZhCn, "diag.auth_fail") => "最近日志显示登录/鉴权失败",
        (Locale::EnUs, "diag.auth_fail") => "Recent logs show login/auth failure",
        (Locale::ZhCn, "diag.auth_ok") => "最近日志显示已成功登录 frps",
        (Locale::EnUs, "diag.auth_ok") => "Recent logs show a successful frps login",
        (Locale::ZhCn, "diag.auth_unknown") => "尚无足够日志判断 Token 是否被接受",
        (Locale::EnUs, "diag.auth_unknown") => "Not enough logs to tell if the token was accepted",
        (Locale::ZhCn, "diag.fix_auth_token") => "检查 Token 是否与 frps 一致",
        (Locale::EnUs, "diag.fix_auth_token") => "Check that the token matches frps",
        (Locale::ZhCn, "diag.fix_auth_logs") => "启动连接后查看实时日志中的 login 结果",
        (Locale::EnUs, "diag.fix_auth_logs") => "Start the connection and check live logs for login",
        (Locale::ZhCn, "diag.port_ok") => "{target} 可连接",
        (Locale::EnUs, "diag.port_ok") => "{target} is reachable",
        (Locale::ZhCn, "diag.port_fail_free") => {
            "{target} 无法连接（{error}）；本机该端口当前空闲"
        }
        (Locale::EnUs, "diag.port_fail_free") => {
            "{target} unreachable ({error}); port appears free locally"
        }
        (Locale::ZhCn, "diag.port_fail_busy") => {
            "{target} 无法连接（{error}）；本机该端口可能被占用"
        }
        (Locale::EnUs, "diag.port_fail_busy") => {
            "{target} unreachable ({error}); port may be in use locally"
        }

        (Locale::ZhCn, "runtime.invalid_folder") => "请选择有效的文件夹路径",
        (Locale::EnUs, "runtime.invalid_folder") => "Choose a valid folder path",
        (Locale::ZhCn, "runtime.github_list_failed") => {
            "无法访问 GitHub Releases，可能是网络超时或无法连接。可稍后重试，或改用「导入自定义版本」。"
        }
        (Locale::EnUs, "runtime.github_list_failed") => {
            "Could not reach GitHub Releases (timeout or blocked). Retry later, or import a custom frpc instead."
        }
        (Locale::ZhCn, "runtime.github_download_failed") => {
            "无法从 GitHub 下载官方包。可稍后重试，或改用「导入自定义版本」。"
        }
        (Locale::EnUs, "runtime.github_download_failed") => {
            "Could not download the official package from GitHub. Retry later, or import a custom frpc instead."
        }
        (Locale::ZhCn, "runtime.cleanup_none") => "没有可清理的未使用运行时",
        (Locale::EnUs, "runtime.cleanup_none") => "No unused runtimes to clean up",
        (Locale::ZhCn, "runtime.cleanup_done") => "已清理 {n} 个未使用运行时",
        (Locale::EnUs, "runtime.cleanup_done") => "Cleaned up {n} unused runtimes",
        (Locale::ZhCn, "config.restored") => "已从备份 {name} 恢复配置",
        (Locale::EnUs, "config.restored") => "Restored config from backup {name}",
        (Locale::ZhCn, "config.deleted") => "已删除备份 {name}",
        (Locale::EnUs, "config.deleted") => "Deleted backup {name}",
        (Locale::ZhCn, "switch.unchanged") => "运行时绑定未变化",
        (Locale::EnUs, "switch.unchanged") => "Runtime binding unchanged",
        (Locale::ZhCn, "switch.verify_failed") => "目标运行时无法验证当前配置：{error}",
        (Locale::EnUs, "switch.verify_failed") => "Target runtime could not verify config: {error}",
        (Locale::ZhCn, "switch.next_connect") => "已切换到运行时 {version}，下次连接时生效",
        (Locale::EnUs, "switch.next_connect") => {
            "Switched to runtime {version}; takes effect on next connect"
        }
        (Locale::ZhCn, "switch.reconnected") => "已切换到运行时 {version} 并重新连接",
        (Locale::EnUs, "switch.reconnected") => "Switched to runtime {version} and reconnected",
        (Locale::ZhCn, "switch.unhealthy") => "新运行时启动后未保持健康（状态：{state}）",
        (Locale::EnUs, "switch.unhealthy") => {
            "New runtime did not stay healthy (state: {state})"
        }
        (Locale::ZhCn, "switch.rollback_ok") => "；已回滚并恢复旧运行时连接",
        (Locale::EnUs, "switch.rollback_ok") => "; rolled back and restored the previous runtime",
        (Locale::ZhCn, "switch.rollback_unhealthy") => "；已回滚绑定，但旧运行时未能保持连接",
        (Locale::EnUs, "switch.rollback_unhealthy") => {
            "; rolled back the binding, but the previous runtime did not stay connected"
        }
        (Locale::ZhCn, "switch.rollback_restart_fail") => "；已回滚绑定，但旧运行时重启失败：{error}",
        (Locale::EnUs, "switch.rollback_restart_fail") => {
            "; rolled back the binding, but restarting the previous runtime failed: {error}"
        }
        (Locale::ZhCn, "switch.rollback_bound") => "；已回滚到旧运行时绑定",
        (Locale::EnUs, "switch.rollback_bound") => "; rolled back to the previous runtime binding",
        (Locale::ZhCn, "switch.failed") => "切换失败：{failure}{note}",
        (Locale::EnUs, "switch.failed") => "Switch failed: {failure}{note}",
        (Locale::ZhCn, "probe.missing") => "选择的 frpc 文件不存在",
        (Locale::EnUs, "probe.missing") => "The selected frpc file does not exist",
        (Locale::ZhCn, "probe.exec_fail") => "无法执行该文件：{error}",
        (Locale::EnUs, "probe.exec_fail") => "Could not execute that file: {error}",
        (Locale::ZhCn, "probe.version_fail") => "frpc 版本检查失败，退出码：{code}",
        (Locale::EnUs, "probe.version_fail") => "frpc version check failed, exit code: {code}",
        (Locale::ZhCn, "probe.not_frpc") => "该文件看起来不是 frpc 可执行文件",
        (Locale::EnUs, "probe.not_frpc") => "That file does not look like an frpc executable",

        _ => "",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn interpolates_placeholders() {
        assert_eq!(
            tf(Locale::EnUs, "tray.tooltip_ok", &[("running", "2")]),
            "Frpilot · 2 connected"
        );
        assert_eq!(
            tf(Locale::ZhCn, "notify.connected_body", &[("name", "Home")]),
            "Home 已连接"
        );
        assert!(t(Locale::EnUs, "runtime.github_list_failed").contains("GitHub"));
        assert!(t(Locale::ZhCn, "runtime.github_list_failed").contains("导入自定义版本"));
    }
}

pub fn tf(locale: Locale, key: &str, pairs: &[(&str, &str)]) -> String {
    let mut out = t(locale, key).to_string();
    for (name, value) in pairs {
        out = out.replace(&format!("{{{name}}}"), value);
    }
    out
}
