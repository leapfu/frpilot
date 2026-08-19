import { FormEvent, useState } from "react";
import { X } from "lucide-react";
import type { RuntimePolicy, RuntimeSummary } from "../types/domain";
import { useEscapeKey } from "../lib/useEscapeKey";

interface AddServerModalProps {
  busy?: boolean;
  error?: string | null;
  runtimes?: RuntimeSummary[];
  onClose: () => void;
  onSubmit: (input: {
    name: string;
    serverAddr: string;
    serverPort: number;
    token: string;
    runtimePolicy: RuntimePolicy;
    runtimeId: string | null;
  }) => Promise<void> | void;
}

export function AddServerModal({
  busy = false,
  error,
  runtimes = [],
  onClose,
  onSubmit,
}: AddServerModalProps) {
  useEscapeKey(!busy, onClose);
  const [name, setName] = useState("");
  const [serverAddr, setServerAddr] = useState("");
  const [serverPort, setServerPort] = useState("7000");
  const [token, setToken] = useState("");
  const [runtimePolicy, setRuntimePolicy] =
    useState<RuntimePolicy>("recommended");
  const [runtimeId, setRuntimeId] = useState("");

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (runtimePolicy === "pinned" && !runtimeId) {
      return;
    }
    await onSubmit({
      name: name.trim(),
      serverAddr: serverAddr.trim(),
      serverPort: Number(serverPort),
      token: token.trim(),
      runtimePolicy,
      runtimeId: runtimePolicy === "pinned" ? runtimeId : null,
    });
  }

  return (
    <div className="drawer-layer modal-layer" role="presentation">
      <button
        type="button"
        className="drawer-backdrop"
        aria-label="关闭添加服务器"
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
            <span className="eyebrow">NEW PROFILE</span>
            <h2>添加服务器</h2>
            <p>认证令牌会写入系统凭据库，不会进入本地数据库。</p>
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
              placeholder="家庭服务器"
            />
          </label>
          <label>
            <span>服务器地址</span>
            <input
              required
              value={serverAddr}
              onChange={(event) => setServerAddr(event.target.value)}
              placeholder="frps.example.com"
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
            <span>认证令牌</span>
            <input
              required
              type="password"
              value={token}
              onChange={(event) => setToken(event.target.value)}
              placeholder="服务器认证令牌"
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
        </div>

        {error && <p className="form-error">{error}</p>}

        <div className="drawer-footer">
          <button className="secondary-button" type="button" onClick={onClose}>
            取消
          </button>
          <button className="primary-button" type="submit" disabled={busy}>
            {busy ? "保存中…" : "保存服务器"}
          </button>
        </div>
      </form>
    </div>
  );
}
