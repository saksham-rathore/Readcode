"use client";

import type { RefObject } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { XIcon } from "@phosphor-icons/react";
import type { Agent } from "./api";
import { OwnAgentSetup, ProfileSetup } from "./ShortcutGuide";

export default function ProfileDialog({ open, onOpenChange, portal, onAgentCreated }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  portal: RefObject<HTMLElement | null>;
  onAgentCreated: (agent: Agent) => void;
}) {
  return <Dialog.Root open={open} onOpenChange={onOpenChange}>
    <Dialog.Portal container={portal}>
      <Dialog.Backdrop className="workspace-source-backdrop workspace-profile-backdrop" />
      <Dialog.Popup className="workspace-source-popup workspace-profile-popup">
        <div className="workspace-source-top">
          <Dialog.Title>Profile and agent setup</Dialog.Title>
          <Dialog.Close className="workspace-icon" aria-label="Close profile"><XIcon size={17} /></Dialog.Close>
        </div>
        <div className="workspace-profile-dialog-body">
          <ProfileSetup />
          <OwnAgentSetup onCreated={onAgentCreated} />
        </div>
      </Dialog.Popup>
    </Dialog.Portal>
  </Dialog.Root>;
}
