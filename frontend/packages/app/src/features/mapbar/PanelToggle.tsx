// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Box, IconButton } from "@chakra-ui/react";
import { ActiveDot, OcTooltip } from "@opencop/ui";
import { type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import type { PanelDefinition } from "~/features/mapbar/mapbar.config";
import { useMapbar } from "./mapbar.hook";
import { useIsEditing } from "~/features/map/interaction-runtime/session/selectors";

const neverActive = () => false;

interface PanelToggleProps {
    panel: PanelDefinition;
    onAfterToggle?: () => void;
}

export function PanelToggle({ panel, onAfterToggle }: PanelToggleProps): ReactElement {
    const { t } = useTranslation();
    const { open, toggleOpen } = useMapbar();
    const isEditing = useIsEditing();
    // A panel's definition is fixed for the life of its toggle, so the hook call order is stable.
    const useIsActive = panel.useIsActive ?? neverActive;
    const active = useIsActive();
    const isOpen = panel.id === open;
    const label = t(panel.translationKey);
    const tooltip = active ? `${label} (${t("common:on")})` : label;

    function handleClick() {
        toggleOpen(panel.id);
        onAfterToggle?.();
    }

    return (
        <IconButton
            size={{ base: "compact", lg: "md" }}
            onClick={handleClick}
            h="full"
            p="0"
            border="none"
            aria-label={tooltip}
            active="iconToggle"
            data-active={isOpen ? "" : undefined}
            data-panel-toggle={panel.id}
            disabled={isEditing}
        >
            <OcTooltip content={tooltip}>
                <Box position="relative">
                    <panel.icon />
                    {active && <ActiveDot position="absolute" top="-2px" right="-2px" />}
                    {panel.badge}
                </Box>
            </OcTooltip>
        </IconButton>
    );
}
