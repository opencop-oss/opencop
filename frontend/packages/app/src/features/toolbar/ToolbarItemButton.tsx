// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { IconButton, VisuallyHidden } from "@chakra-ui/react";
import { OcTooltip } from "@opencop/ui";
import { useId, useState, type ComponentProps, type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { ToolbarItemIcon } from "./ToolbarItemIcon";
import type { ToolbarItemEntry } from "@opencop/contributions/host";

export interface ToolbarItemButtonProps {
    /** The toolbar item: the button's name and icon, and the tool it starts. */
    entry: ToolbarItemEntry;
    /** The tool's session is the active one — rendered pressed. */
    highlighted: boolean;
    disabled: boolean;
    /**
     * Historical mode: the button stays named after the tool (the accessible
     * name must not change under the operator) while its tooltip explains why
     * drawing is off instead of naming the unusable tool.
     */
    historical: boolean;
    /** Called with the tool id the item starts. */
    onSelect: (toolId: string) => void;
    size?: ComponentProps<typeof IconButton>["size"];
}

/**
 * A toolbar item's button: clicking it hands the item's tool id to `onSelect`, which enters
 * (or leaves) that tool's session. Every owner's item renders through it, wherever the layout
 * places it; whether it shows pressed is the caller's `highlighted`. Resolves its own label
 * from the item (`labelKey`, else `label`).
 */
export function ToolbarItemButton({
    entry,
    highlighted,
    disabled,
    historical,
    onSelect,
    size = { base: "compact", lg: "md" },
}: ToolbarItemButtonProps): ReactElement {
    const { t } = useTranslation();
    // A broken icon falls back to a warning glyph, which says nothing to a screen
    // reader. Describe the button rather than renaming it: the accessible *name*
    // must stay the tool's name, or the control renames itself under the operator.
    const [iconFailed, setIconFailed] = useState(false);
    const unavailableId = useId();

    const { item } = entry;
    const label = item.labelKey ? t(item.labelKey as never, item.label) : item.label;
    // Tool labels keep the toolbar's uppercase style; the sentence reads better un-uppercased.
    const tip = historical ? t("toolbar.drawDisabledHistorical") : label;

    return (
        <IconButton
            size={size}
            border="none"
            active="iconToggle"
            data-active={highlighted ? "" : undefined}
            aria-label={label}
            aria-pressed={highlighted}
            aria-describedby={iconFailed ? unavailableId : undefined}
            onClick={() => onSelect(item.toolId)}
            disabled={disabled}
        >
            <OcTooltip content={tip} uppercase={!historical}>
                <ToolbarItemIcon entry={entry} onFallback={() => setIconFailed(true)} />
            </OcTooltip>
            {iconFailed && (
                <VisuallyHidden id={unavailableId}>{t("toolbar.toolUnavailable")}</VisuallyHidden>
            )}
        </IconButton>
    );
}
