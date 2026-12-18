// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { HStack } from "@chakra-ui/react";
import type { ReactElement } from "react";
import { useInteraction } from "~/features/map/interaction-runtime/session/selectors";
import { slotKey, useToolbarClusters } from "~/features/contributions/toolbar-item-registry";
import { ToolbarSlotButton } from "./ToolbarSlotButton";
import { useToolButtonState } from "./use-tool-button-state.hook";

/**
 * The leftmost toolbar cluster, as `TOOLBAR_LAYOUT` resolves it: the host's Interact button
 * and the toolbar items placed at the `interaction` landmark, in the layout's order. An item
 * shows exactly while it and its tool are registered; a tool with no toolbar item has no
 * button anywhere. Every tool's session obeys the same rules below wherever its button sits —
 * placement is the layout's, which the interaction runtime never reads.
 *
 * The tools obey the picker's rules: disabled in historical mode, during any
 * EDIT session and while a draft is in flight — switching tools is not a way
 * to abandon an operation. A tool here stays lit for the whole of its session,
 * its finished product included, so the operator knows a product on display still
 * belongs to that tool.
 */
export function DrawActions(): ReactElement {
    const session = useInteraction((s) => s.session);
    const { toolsDisabled, isHistorical, handleToolClick } = useToolButtonState();
    const [slots = []] = useToolbarClusters();

    // Lit for the whole session, finished product included (the picker lights only a draw).
    const activeId = session.kind === "idle" || isHistorical ? null : session.descriptorId;

    return (
        <HStack gap="0">
            {slots.map((slot) => (
                <ToolbarSlotButton
                    key={slotKey(slot)}
                    slot={slot}
                    activeToolId={activeId}
                    disabled={toolsDisabled}
                    historical={isHistorical}
                    onSelect={handleToolClick}
                />
            ))}
        </HStack>
    );
}
