// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useControllableState } from "@chakra-ui/react";
import { LayerOpacityControl, PanelCard, VisibilityToggle } from "@opencop/ui";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

interface OverlayRowProps {
    name: string;
    icon: ReactNode;
    /** A short tag after the name, such as the tile kind. */
    meta?: ReactNode;
    titleTooltip?: ReactNode;
    visible: boolean;
    onVisibleChange: (visible: boolean) => void;
    opacity: number;
    onOpacityChange: (opacity: number) => void;
    opacityLabel: string;
    /** Locks the eye and opacity while terrain is drawn. */
    suspended: boolean;
    /** The row's drag handle. */
    handle: ReactNode;
    /** Drives the row's details from outside; omit to let it track its own state. */
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    /** More controls under the opacity slider. */
    children?: ReactNode;
}

/**
 * An overlay row in the Overlays tab: eye, drag handle and, when expanded, opacity. Turning the
 * overlay on opens its details so its opacity is at hand.
 */
export function OverlayRow({
    name,
    icon,
    meta,
    titleTooltip,
    visible,
    onVisibleChange,
    opacity,
    onOpacityChange,
    opacityLabel,
    suspended,
    handle,
    open,
    onOpenChange,
    children,
}: OverlayRowProps) {
    const { t } = useTranslation();
    const [expanded, setExpanded] = useControllableState({
        value: open,
        defaultValue: false,
        onChange: onOpenChange,
    });

    return (
        <PanelCard
            title={name}
            titleTooltip={titleTooltip}
            icon={icon}
            meta={meta}
            actions={
                <VisibilityToggle
                    visible={visible}
                    onVisibleChange={(next) => {
                        if (next) setExpanded(true);
                        onVisibleChange(next);
                    }}
                    name={name}
                    disabled={suspended}
                />
            }
            handle={handle}
            open={expanded}
            onOpenChange={setExpanded}
        >
            <LayerOpacityControl
                value={opacity}
                onChange={onOpacityChange}
                label={opacityLabel}
                inputAriaLabel={t("overlays.opacityValue", { name })}
                disabled={!visible || suspended}
            />
            {children}
        </PanelCard>
    );
}
