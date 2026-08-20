import { AddServerModal } from "./AddServerModal";
import { ClosePromptModal } from "./ClosePromptModal";
import { EditServerModal } from "./EditServerModal";
import { ImportRuntimeModal } from "./ImportRuntimeModal";
import { ImportTomlModal } from "./ImportTomlModal";
import { OfficialReleasesModal } from "./OfficialReleasesModal";
import { TunnelModal } from "./TunnelModal";
import { hideToTray, quitApplication } from "../lib/tauri";
import { isProfileLive, proxyToTunnelFormInitial } from "../lib/profileUtils";
import type { RuntimeSummary, ServerProfileSummary } from "../types/domain";
import type { ModalState } from "../hooks/useModals";

interface AppModalsProps {
  modal: ModalState;
  formBusy: boolean;
  modalError: string | null;
  runtimeList: RuntimeSummary[];
  profiles: ServerProfileSummary[];
  onClose: () => void;
  onCreateServer: Parameters<typeof AddServerModal>[0]["onSubmit"];
  onImportToml: Parameters<typeof ImportTomlModal>[0]["onSubmit"];
  onUpdateServer: Parameters<typeof EditServerModal>[0]["onSubmit"];
  onDeleteServer: () => void | Promise<void>;
  onSaveTunnel: Parameters<typeof TunnelModal>[0]["onSubmit"];
  onDeleteTunnel?: Parameters<typeof TunnelModal>[0]["onDelete"];
  onImportRuntime: (path: string) => void | Promise<void>;
  onInstalledOfficial: () => Promise<void> | void;
}

export function AppModals({
  modal,
  formBusy,
  modalError,
  runtimeList,
  profiles,
  onClose,
  onCreateServer,
  onImportToml,
  onUpdateServer,
  onDeleteServer,
  onSaveTunnel,
  onDeleteTunnel,
  onImportRuntime,
  onInstalledOfficial,
}: AppModalsProps) {
  if (modal.kind === "addServer") {
    return (
      <AddServerModal
        busy={formBusy}
        error={modalError}
        runtimes={runtimeList}
        onClose={onClose}
        onSubmit={onCreateServer}
      />
    );
  }

  if (modal.kind === "importToml") {
    return (
      <ImportTomlModal
        runtimes={runtimeList}
        busy={formBusy}
        error={modalError}
        onClose={onClose}
        onSubmit={onImportToml}
      />
    );
  }

  if (modal.kind === "editServer") {
    return (
      <EditServerModal
        profile={modal.profile}
        runtimes={runtimeList}
        busy={formBusy}
        error={modalError}
        onClose={onClose}
        onSubmit={onUpdateServer}
        onDelete={onDeleteServer}
      />
    );
  }

  if (modal.kind === "tunnel") {
    const tunnelProfile = profiles.find((profile) => profile.id === modal.profileId);
    return (
      <TunnelModal
        mode={modal.mode}
        profileName={modal.profileName}
        profileId={modal.profileId}
        profileLive={tunnelProfile ? isProfileLive(tunnelProfile) : false}
        profiles={profiles.map((profile) => ({
          id: profile.id,
          name: profile.name,
        }))}
        initial={modal.proxy ? proxyToTunnelFormInitial(modal.proxy) : undefined}
        busy={formBusy}
        error={modalError}
        onClose={onClose}
        onSubmit={onSaveTunnel}
        onDelete={modal.mode === "edit" ? onDeleteTunnel : undefined}
      />
    );
  }

  if (modal.kind === "importRuntime") {
    return (
      <ImportRuntimeModal
        busy={formBusy}
        error={modalError}
        onClose={onClose}
        onSubmit={onImportRuntime}
      />
    );
  }

  if (modal.kind === "officialReleases") {
    return <OfficialReleasesModal onClose={onClose} onInstalled={onInstalledOfficial} />;
  }

  if (modal.kind === "closePrompt") {
    return (
      <ClosePromptModal
        onCancel={onClose}
        onMinimize={() => {
          onClose();
          void hideToTray();
        }}
        onQuit={() => {
          onClose();
          void quitApplication();
        }}
      />
    );
  }

  return null;
}
