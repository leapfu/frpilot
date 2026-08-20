import { useCallback, useState } from "react";
import type { ProxyRecord, ServerProfile } from "../types/domain";

export type ModalState =
  | { kind: "closed" }
  | { kind: "addServer" }
  | { kind: "importToml" }
  | { kind: "importRuntime" }
  | { kind: "officialReleases" }
  | { kind: "closePrompt" }
  | { kind: "editServer"; profile: ServerProfile }
  | {
      kind: "tunnel";
      mode: "create" | "edit";
      profileId: string;
      profileName: string;
      proxy?: ProxyRecord;
    };

export function useModals() {
  const [modal, setModal] = useState<ModalState>({ kind: "closed" });
  const [modalError, setModalError] = useState<string | null>(null);
  const [formBusy, setFormBusy] = useState(false);

  const closeModal = useCallback(() => {
    setModal({ kind: "closed" });
    setModalError(null);
  }, []);

  const openModal = useCallback((next: Exclude<ModalState, { kind: "closed" }>) => {
    setModalError(null);
    setModal(next);
  }, []);

  const clearModalError = useCallback(() => {
    setModalError(null);
  }, []);

  return {
    modal,
    modalError,
    formBusy,
    setModalError,
    setFormBusy,
    openModal,
    closeModal,
    clearModalError,
  };
}
