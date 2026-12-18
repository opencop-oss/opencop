// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Box, IconButton } from "@chakra-ui/react";
import { CopyButton, PanelCard, OcTooltip } from "@opencop/ui";
import { LuLocateFixed } from "react-icons/lu";
import type { Element } from "@opencop/elements";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

export interface EventListItemContainer {
    kind: "layer" | "dataSource";
    name: string;
}

interface EventListItemProps {
    element: Element;
    index: number;
    onClick: () => void;
    titleContent?: ReactNode;
    /** Extra text for the title tooltip, after the name. */
    detail?: string;
    /** The layer or data source the element is on; its name is the row's gray meta, else the source id. */
    container?: EventListItemContainer;
    /** Always-visible state controls at the card's right edge, after the hover actions. */
    actions?: ReactNode;
    /** Always-visible control at the card's left edge. */
    leading?: ReactNode;
    /**
     * Adds a "Show on map" button; invoking it should pan/zoom the map to this element and
     * highlight it, without leaving the list. Omit to hide the button.
     */
    onFocusOnMap?: () => void;
}

/**
 * Single-line event row: the name, the source in gray, and Show on map / Copy ID on hover.
 * Source-specific controls are slots, so row density, identity and interaction stay consistent.
 */
export function EventListItem({
    element,
    onClick,
    titleContent,
    detail,
    container,
    actions,
    leading,
    onFocusOnMap,
}: EventListItemProps) {
    const { t } = useTranslation();
    const name = element.getDisplayName();

    return (
        <PanelCard
            title={name}
            titleContent={titleContent}
            titleTooltip={detail ? `${name} · ${detail}` : name}
            onActivate={onClick}
            activateLabel={name}
            icon={leading}
            meta={container?.name ?? element.source}
            buttons={
                <>
                    {onFocusOnMap && (
                        <OcTooltip content={t("events.focusOnMap")} uppercase={false}>
                            <IconButton
                                aria-label={t("events.focusOnMap")}
                                size="panelIcon"
                                variant="toolbar"
                                onClick={() => onFocusOnMap()}
                            >
                                <LuLocateFixed size={14} />
                            </IconButton>
                        </OcTooltip>
                    )}
                    <OcTooltip content={t("events.copyId")} uppercase={false}>
                        <Box as="span" display="inline-flex">
                            <CopyButton
                                value={element.objectId}
                                label={t("events.copyIdFor", { name })}
                                size="panelIcon"
                                variant="toolbar"
                                iconSize={12}
                            />
                        </Box>
                    </OcTooltip>
                </>
            }
            actions={actions}
        />
    );
}
