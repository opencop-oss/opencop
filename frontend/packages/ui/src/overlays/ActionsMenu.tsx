// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Box, IconButton, Menu, Portal } from "@chakra-ui/react";
import type { ReactNode } from "react";
import { FaEllipsis } from "react-icons/fa6";

export interface ActionsMenuItem {
    value: string;
    label: string;
    /** Trailing icon, right-aligned in the item. */
    icon?: ReactNode;
    onSelect: () => void;
    disabled?: boolean;
    /** Colors the item as a destructive action (Delete). */
    destructive?: boolean;
}

export interface ActionsMenuProps {
    /** Accessible name of the "…" trigger, e.g. "Actions for Layer 1". */
    label: string;
    /** `false`, `null` and `undefined` entries are skipped, so items can be conditional inline. */
    items: (ActionsMenuItem | false | null | undefined)[];
}

/** A "…" icon button that opens a menu of row or section actions; nothing when no item is shown. */
export function ActionsMenu({ label, items }: ActionsMenuProps) {
    const shown = items.filter((item): item is ActionsMenuItem => !!item);
    if (shown.length === 0) return null;
    return (
        <Menu.Root>
            <Menu.Trigger asChild>
                <IconButton size="panelIcon" variant="toolbar" aria-label={label}>
                    <FaEllipsis size={16} />
                </IconButton>
            </Menu.Trigger>
            <Portal>
                <Menu.Positioner>
                    <Menu.Content>
                        {shown.map((item) => (
                            <Menu.Item
                                key={item.value}
                                value={item.value}
                                disabled={item.disabled}
                                color={item.destructive ? "type.error" : undefined}
                                onClick={item.onSelect}
                            >
                                <Box
                                    display="flex"
                                    w="full"
                                    alignItems="center"
                                    justifyContent="space-between"
                                    gap="4"
                                >
                                    {item.label}
                                    {item.icon}
                                </Box>
                            </Menu.Item>
                        ))}
                    </Menu.Content>
                </Menu.Positioner>
            </Portal>
        </Menu.Root>
    );
}
