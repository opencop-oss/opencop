// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Box, IconButton } from "@chakra-ui/react";
import { useState } from "react";
import { FaStar } from "react-icons/fa6";
import { LuStar, LuX } from "react-icons/lu";
import { isInOverlay } from "../overlays/overlay-focus.util";
import { OcTooltip } from "../overlays/OcTooltip";

/**
 * The control in a tile's top-right corner. `remove` shows while the pointer is over the
 * tile or focus is inside it; `favorite` shows then too, and stays while `favorited`. Its
 * accessible name is `label` followed by the tile's own label, so each tile's control is
 * named for its item.
 */
export type HistoryTileAction =
    | { kind: "remove"; label: string; onClick: () => void }
    | { kind: "favorite"; favorited: boolean; label: string; onClick: () => void };

export interface HistoryTileProps {
    /** The tile's accessible name, tooltip and image text. */
    label: string;
    /** Image drawn in the tile; none for an empty string. */
    thumbnailUrl?: string;
    /** The tile's item cannot be picked here. Its action still works. */
    disabled?: boolean;
    selected?: boolean;
    onPick: () => void;
    action?: HistoryTileAction;
}

/** How one history item shows as a tile; `null` hides it. */
export type HistoryTileView = Pick<HistoryTileProps, "label" | "thumbnailUrl" | "disabled">;

/**
 * One previously used or saved item in a picker's history: a square button showing the
 * item's thumbnail, with an optional remove or favorite control.
 */
export function HistoryTile({
    label,
    thumbnailUrl,
    disabled = false,
    selected = false,
    onPick,
    action,
}: HistoryTileProps) {
    const [isHovered, setIsHovered] = useState(false);
    const [hasFocusWithin, setHasFocusWithin] = useState(false);
    const showAction =
        !!action &&
        (isHovered || hasFocusWithin || (action.kind === "favorite" && action.favorited));

    return (
        <Box
            position="relative"
            display="inline-block"
            onMouseEnter={() => setIsHovered(true)}
            onMouseLeave={() => setIsHovered(false)}
            onFocus={() => setHasFocusWithin(true)}
            onBlur={(e) => {
                // Focus that moved into a dialog returns to the action on close, so keep it
                // mounted until focus leaves the tile from somewhere else.
                if (e.currentTarget.contains(e.relatedTarget) || isInOverlay(e.relatedTarget))
                    return;
                setHasFocusWithin(false);
            }}
        >
            <OcTooltip content={label}>
                <Box
                    as="button"
                    aria-label={label}
                    aria-current={selected ? "true" : undefined}
                    aria-disabled={disabled ? true : undefined}
                    // Chakra's `_current` reads only `data-current`, and its `_hover` and
                    // `_active` skip `data-disabled` but not `aria-disabled`.
                    data-current={selected ? "" : undefined}
                    data-disabled={disabled ? "" : undefined}
                    width="48px"
                    height="48px"
                    borderWidth="2px"
                    borderRadius="md"
                    cursor="pointer"
                    display="flex"
                    alignItems="center"
                    justifyContent="center"
                    bg="bg"
                    transition="all 0.15s"
                    borderColor="border"
                    _current={{ borderColor: "fg", boxShadow: "0 0 0 1px {colors.fg}" }}
                    _hover={{
                        bg: "bg.subtle",
                        borderColor: "border.emphasized",
                        transform: "scale(1.05)",
                        _current: { borderColor: "fg" },
                    }}
                    _active={{ transform: "scale(0.98)" }}
                    _disabled={{ layerStyle: "disabled" }}
                    onClick={disabled ? undefined : onPick}
                >
                    {thumbnailUrl && (
                        <img
                            src={thumbnailUrl}
                            alt=""
                            style={{ maxWidth: "40px", maxHeight: "40px" }}
                        />
                    )}
                </Box>
            </OcTooltip>
            {showAction && (
                <IconButton
                    aria-label={`${action.label}: ${label}`}
                    size="2xs"
                    position="absolute"
                    top="-6px"
                    right="-6px"
                    variant="plain"
                    p={action.kind === "remove" ? "0" : undefined}
                    onClick={(e) => {
                        e.stopPropagation();
                        action.onClick();
                    }}
                >
                    {action.kind === "remove" ? (
                        <LuX />
                    ) : action.favorited ? (
                        <FaStar />
                    ) : (
                        <LuStar />
                    )}
                </IconButton>
            )}
        </Box>
    );
}
