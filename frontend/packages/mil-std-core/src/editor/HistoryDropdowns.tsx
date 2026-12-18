// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { IconButton, Popover, Portal } from "@chakra-ui/react";
import { OcTooltip, PopoverPanel } from "@opencop/ui";
import { useId, useState, type MouseEvent, type ReactElement, type ReactNode } from "react";
import { LuClock, LuStar } from "react-icons/lu";
import { FavoritesList } from "./FavoritesList.tsx";
import { useMilStdEditor } from "./MilStdEditorContext.tsx";
import { RecentsList } from "./RecentsList.tsx";

interface HistoryDropdownProps {
    label: string;
    icon: ReactNode;
    children: (close: () => void) => ReactNode;
}

/**
 * One history list in a dropdown under an icon button, mounted only while open. The
 * favorite-name dialog a list opens is a layer above the dropdown, so the dropdown stays open
 * under it and focus returns to the list when it closes. Clicks on the button or inside the
 * dropdown do not bubble to its ancestors.
 */
function HistoryDropdown({ label, icon, children }: HistoryDropdownProps): ReactElement {
    const [open, setOpen] = useState(false);
    // The tooltip and the popover share the button; each finds it by its trigger id, so they
    // must agree on one or the popover loses its anchor.
    const triggerId = useId();

    // The title bar toggles the panel on click, and React bubbles portal clicks through the tree.
    const stopClick = (e: MouseEvent) => e.stopPropagation();

    return (
        <Popover.Root
            ids={{ trigger: triggerId }}
            open={open}
            onOpenChange={(e) => setOpen(e.open)}
            positioning={{ placement: "bottom-end" }}
            lazyMount
            unmountOnExit
        >
            <OcTooltip content={label} ids={{ trigger: triggerId }}>
                <Popover.Trigger asChild>
                    <IconButton
                        aria-label={label}
                        variant="toolbar"
                        size="panelIcon"
                        onClick={stopClick}
                    >
                        {icon}
                    </IconButton>
                </Popover.Trigger>
            </OcTooltip>
            <Portal>
                <Popover.Positioner>
                    <PopoverPanel
                        aria-label={label}
                        // Narrow enough to open within the editor panel rather than over the nav rail.
                        w="80"
                        maxH="md"
                        overflowY="auto"
                        onClick={stopClick}
                    >
                        <Popover.Body p="2">{children(() => setOpen(false))}</Popover.Body>
                    </PopoverPanel>
                </Popover.Positioner>
            </Portal>
        </Popover.Root>
    );
}

/**
 * The editor's recent codes and favorites, each a dropdown for the panel's title bar. Picking a
 * code makes it the code being edited and closes the dropdown. Needs a surrounding `SidcProvider`.
 */
export function HistoryDropdowns(): ReactElement {
    const { labels } = useMilStdEditor();

    return (
        <>
            <HistoryDropdown label={labels.history.recent} icon={<LuClock />}>
                {/* A pick closes the dropdown. */}
                {(close) => <RecentsList onPicked={close} />}
            </HistoryDropdown>
            <HistoryDropdown label={labels.history.favorites} icon={<LuStar />}>
                {(close) => <FavoritesList onPicked={close} />}
            </HistoryDropdown>
        </>
    );
}
