// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { ComponentProps, ReactElement } from "react";
import type { ToolbarSlot } from "~/features/contributions/toolbar-item-registry";
import { InteractButton } from "./InteractButton";
import { ToolbarItemButton } from "./ToolbarItemButton";

/**
 * One toolbar slot's button: the host's Interact button for the host item `interact`, an
 * item's {@link ToolbarItemButton} for an owner's item, pressed while its tool is
 * `activeToolId`. A host item the toolbar has no button for renders nothing.
 */
export function ToolbarSlotButton({
    slot,
    activeToolId,
    disabled,
    historical,
    onSelect,
    size,
}: {
    slot: ToolbarSlot;
    activeToolId: string | null;
    disabled: boolean;
    historical: boolean;
    onSelect: (toolId: string) => void;
    size?: ComponentProps<typeof ToolbarItemButton>["size"];
}): ReactElement | null {
    if ("host" in slot) return slot.host === "interact" ? <InteractButton /> : null;
    return (
        <ToolbarItemButton
            entry={slot.item}
            size={size}
            highlighted={activeToolId === slot.item.item.toolId}
            disabled={disabled}
            historical={historical}
            onSelect={onSelect}
        />
    );
}
