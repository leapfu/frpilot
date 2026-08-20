import { useT } from "../../i18n";
import type { ConfigBackupInfo } from "../../types/domain";

interface DrawerBackupsSectionProps {
  busy: boolean;
  backups: ConfigBackupInfo[];
  onRestore: (fileName: string) => void;
  onDelete: (fileName: string) => void;
}

export function DrawerBackupsSection({
  busy,
  backups,
  onRestore,
  onDelete,
}: DrawerBackupsSectionProps) {
  const t = useT();

  return (
    <div className="drawer-section">
      <div className="section-heading compact-heading">
        <h3>{t("drawer.backups")}</h3>
      </div>
      {backups.length === 0 ? (
        <p className="form-hint">{t("drawer.noBackups")}</p>
      ) : (
        <div className="backup-list">
          {backups.map((backup) => (
            <div className="backup-row" key={backup.fileName}>
              <div>
                <strong className="mono-cell">{backup.fileName}</strong>
                <span>
                  {(backup.sizeBytes / 1024).toFixed(1)} KB
                  {backup.modifiedAt
                    ? ` · ${new Date(backup.modifiedAt).toLocaleString()}`
                    : ""}
                </span>
              </div>
              <div className="backup-actions">
                <button
                  className="secondary-button"
                  type="button"
                  disabled={busy}
                  onClick={() => onRestore(backup.fileName)}
                >
                  {t("common.restore")}
                </button>
                <button
                  className="text-button"
                  type="button"
                  disabled={busy}
                  onClick={() => onDelete(backup.fileName)}
                >
                  {t("common.delete")}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
