import { FormEvent, useEffect, useState } from "react";
import { X } from "lucide-react";
import type { RuntimePolicy, RuntimeSummary, ServerProfile } from "../types/domain";
import { useEscapeKey } from "../lib/useEscapeKey";

export interface EditServerInput {
  name: string;
  serverAddr: string;
  serverPort: number;
  token?: string;
  runtimePolicy: RuntimePolicy;
  runtimeId: string | null;
  autoStart: boolean;
  startDelaySeconds: number;
  reconnectEnabled: boolean;
  note: string | null;
}

interface EditServerModalProps {
  profile: ServerProfile;
  runtimes: RuntimeSummary[];
  busy?: boolean;
  error?: string | null;
  onClose: () => void;
  onSubmit: (input: EditServerInput) => Promise<void> | void;
  onDelete: () => Promise<void> | void;
}

export function EditServerModal({
  profile,
  runtimes,
  busy = false,
  error,
  onClose,
  onSubmit,
  onDelete,
}: EditServerModalProps) {
  useEscapeKey(!busy, onClose);
  const [name, setName] = useState(profile.name);
  const [serverAddr, setServerAddr] = useState(profile.serverAddr);
  const [serverPort, setServerPort] = useState(String(profile.serverPort));
  const [token, setToken] = useState("");
  const [runtimePolicy, setRuntimePolicy] = useState<RuntimePolicy>(
    profile.runtimePolicy,
  );
  const [runtimeId, setRuntimeId] = useState(profile.runtimeId ?? "");
  const [reconnectEnabled, setReconnectEnabled] = useState(
    profile.reconnectEnabled,
  );
  const [autoStart, setAutoStart] = useState(profile.autoStart);
  const [startDelaySeconds, setStartDelaySeconds] = useState(
    String(profile.startDelaySeconds),
  );
  const [note, setNote] = useState(profile.note ?? "");
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setName(profile.name);
    setServerAddr(profile.serverAddr);
    setServerPort(String(profile.serverPort));
    setToken("");
    setRuntimePolicy(profile.runtimePolicy);
    setRuntimeId(profile.runtimeId ?? "");
    setReconnectEnabled(profile.reconnectEnabled);
    setAutoStart(profile.autoStart);
    setStartDelaySeconds(String(profile.startDelaySeconds));
    setNote(profile.note ?? "");
    setConfirmDelete(false);
  }, [profile]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (runtimePolicy === "pinned" && !runtimeId) {
      return;
    }
    await onSubmit({
      name: name.trim(),
      serverAddr: serverAddr.trim(),
      serverPort: Number(serverPort),
      token: token.trim() ? token.trim() : undefined,
      runtimePolicy,
      runtimeId: runtimePolicy === "pinned" ? runtimeId : null,
      autoStart,
      startDelaySeconds: Math.min(
        600,
        Math.max(0, Number(startDelaySeconds) || 0),
      ),
      reconnectEnabled,
      note: note.trim() ? note.trim() : null,
    });
  }

  return (
    <div className="drawer-layer modal-layer" role="presentation">
      <button
        type="button"
        className="drawer-backdrop"
        aria-label="关闭编辑服务器"
        onClick={onClose}
      />
      <form
        className="modal-card"
        onSubmit={handleSubmit}
        onMouseDown={(event) => event.stopPropagation()}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="drawer-header">
          <div>
            <span className="eyebrow">EDIT PROFILE</span>
            <h2>编辑服务器</h2>
            <p>可修改地址、运行时绑定；认证令牌留空则保持不变。</p>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="关闭"
          >
            <X size={18} />
          </button>
        </div>

        <div className="form-grid">
          <label>
            <span>名称</span>
            <input
              required
              maxLength={80}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label>
            <span>服务器地址</span>
            <input
              required
              value={serverAddr}
              onChange={(event) => setServerAddr(event.target.value)}
            />
          </label>
          <label>
            <span>端口</span>
            <input
              required
              type="number"
              min={1}
              max={65535}
              value={serverPort}
              onChange={(event) => setServerPort(event.target.value)}
            />
          </label>
          <label>
            <span>认证令牌（可选）</span>
            <input
              type="password"
              value={token}
              onChange={(event) => setToken(event.target.value)}
              placeholder="留空表示不修改"
              autoComplete="off"
            />
          </label>
          <label>
            <span>运行时策略</span>
            <select
              value={runtimePolicy}
              onChange={(event) =>
                setRuntimePolicy(event.target.value as RuntimePolicy)
              }
            >
              <option value="recommended">跟随推荐版本</option>
              <option value="pinned">固定已安装版本</option>
            </select>
          </label>
          {runtimePolicy === "pinned" && (
            <label>
              <span>固定运行时</span>
              <select
                required
                value={runtimeId}
                onChange={(event) => setRuntimeId(event.target.value)}
              >
                <option value="">选择已安装版本</option>
                {runtimes.map((runtime) => (
                  <option key={runtime.id} value={runtime.id}>
                    frpc {runtime.version} · {runtime.source}
                    {runtime.recommended ? " · 推荐" : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
          {(runtimePolicy !== profile.runtimePolicy ||
            (runtimePolicy === "pinned" &&
              runtimeId !== (profile.runtimeId ?? ""))) && (
            <p className="form-hint">
              保存时会用目标运行时验证配置；若服务器正在连接会短暂重连，失败将自动回滚。
            </p>
          )}
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={autoStart}
              onChange={(event) => setAutoStart(event.target.checked)}
            />
            <span>应用启动时自动连接</span>
          </label>
          <label>
            <span>额外启动延迟（秒）</span>
            <input
              type="number"
              min={0}
              max={600}
              value={startDelaySeconds}
              onChange={(event) => setStartDelaySeconds(event.target.value)}
              disabled={!autoStart}
            />
          </label>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={reconnectEnabled}
              onChange={(event) => setReconnectEnabled(event.target.checked)}
            />
            <span>异常退出后自动重连</span>
          </label>
          <label>
            <span>备注</span>
            <input
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="可选"
            />
          </label>
        </div>

        {error && <p className="form-error">{error}</p>}

        <div className="drawer-footer drawer-footer-split">
          <div className="danger-actions">
            {!confirmDelete ? (
              <button
                className="ghost-button danger-text"
                type="button"
                disabled={busy}
                onClick={() => setConfirmDelete(true)}
              >
                删除服务器
              </button>
            ) : (
              <button
                className="secondary-button danger-text"
                type="button"
                disabled={busy}
                onClick={() => void onDelete()}
              >
                确认删除
              </button>
            )}
          </div>
          <div className="footer-actions">
            <button className="secondary-button" type="button" onClick={onClose}>
              取消
            </button>
            <button className="primary-button" type="submit" disabled={busy}>
              {busy ? "保存中…" : "保存更改"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
