import { useT } from "../i18n";

interface ServerConnectionFieldsProps {
  name: string;
  serverAddr: string;
  serverPort: string;
  token: string;
  onNameChange: (value: string) => void;
  onServerAddrChange: (value: string) => void;
  onServerPortChange: (value: string) => void;
  onTokenChange: (value: string) => void;
  namePlaceholder?: string;
  tokenPlaceholder?: string;
  tokenLabel?: string;
  tokenRequired?: boolean;
}

export function ServerConnectionFields({
  name,
  serverAddr,
  serverPort,
  token,
  onNameChange,
  onServerAddrChange,
  onServerPortChange,
  onTokenChange,
  namePlaceholder,
  tokenPlaceholder,
  tokenLabel,
  tokenRequired = true,
}: ServerConnectionFieldsProps) {
  const t = useT();

  return (
    <>
      <label>
        <span>{t("common.name")}</span>
        <input
          required
          maxLength={80}
          value={name}
          onChange={(event) => onNameChange(event.target.value)}
          placeholder={namePlaceholder}
        />
      </label>
      <label>
        <span>{t("common.serverAddr")}</span>
        <input
          required
          value={serverAddr}
          onChange={(event) => onServerAddrChange(event.target.value)}
          placeholder="frps.example.com"
        />
      </label>
      <label>
        <span>{t("common.port")}</span>
        <input
          required
          type="number"
          min={1}
          max={65535}
          value={serverPort}
          onChange={(event) => onServerPortChange(event.target.value)}
        />
      </label>
      <label>
        <span>{tokenLabel ?? t("common.token")}</span>
        <input
          required={tokenRequired}
          type="password"
          value={token}
          onChange={(event) => onTokenChange(event.target.value)}
          placeholder={tokenPlaceholder}
          autoComplete="off"
        />
      </label>
    </>
  );
}
