// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { IconButton } from "@chakra-ui/react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { OcTooltip } from "@opencop/ui";
import { PiCursorFill } from "react-icons/pi";
import { exit } from "~/features/map/interaction-runtime/session/commands";
import {
    useInteraction,
    isCustodyEdit,
} from "~/features/map/interaction-runtime/session/selectors";
import { useHistoricalMode } from "~/features/historical/data-plane/historical.store";
import { useInteractionRuntime } from "~/features/map/interaction-runtime/RuntimeContext";

/**
 * The toolbar's own Interact button, the host item `interact` of `TOOLBAR_LAYOUT`: not a tool
 * but the absence of one, so clicking it exits the current session. Lit while no session runs.
 * Stays available over a custody-less product (a finished measurement or watchbox polygon:
 * leaving drops it); a custody edit must resolve through Save/Cancel first.
 */
export function InteractButton(): ReactElement {
    const interaction = useInteractionRuntime();
    const { t } = useTranslation();
    const session = useInteraction((s) => s.session);
    const isHistorical = useHistoricalMode() === "historical";

    const isActive = session.kind === "idle" || isHistorical;
    const disabled = isHistorical || isCustodyEdit(session);
    const label = isHistorical ? t("toolbar.drawDisabledHistorical") : t("toolbar.interact");

    return (
        <IconButton
            size={{ base: "compact", lg: "md" }}
            fontWeight="bold"
            active={isActive ? "icon" : "iconHover"}
            aria-label={label}
            disabled={disabled}
            onClick={() => exit(interaction)}
        >
            <OcTooltip content={label} uppercase={!isHistorical}>
                <PiCursorFill />
            </OcTooltip>
        </IconButton>
    );
}
