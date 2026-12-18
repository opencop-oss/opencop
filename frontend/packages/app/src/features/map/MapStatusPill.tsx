// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Button, HStack, Box } from "@chakra-ui/react";
import { useState } from "react";
import { FaTimes } from "react-icons/fa";
import { OcIconButton } from "@opencop/ui";
import { useMapbarStore } from "../mapbar/mapbar.store";

/**
 * Sends focus to the panel's toggle so keyboard users aren't dropped onto <body> when the pill
 * unmounts. A folded toggle sits in the closed overflow popover, which stays mounted under
 * `hidden`, so focus() would no-op there; fall back to the More trigger.
 */
function focusPanelToggle(panelId: string) {
    const toggle = document.querySelector<HTMLElement>(`[data-panel-toggle="${panelId}"]`);
    const target = toggle?.closest("[hidden]")
        ? document.querySelector<HTMLElement>("[data-panel-overflow]")
        : toggle;
    target?.focus();
}

interface MapStatusPillProps {
    /** The mapbar panel the pill reports on: it opens it, and is hidden while it is open. */
    panelId: string;
    /** How many of the thing are on; the pill is not shown for zero. */
    count: number;
    /** What the pill says, with the count in it ("3 filters active"). */
    countLabel: string;
    /** The action that turns them all off, and its name ("Clear filters"). */
    clearLabel: string;
    onClear: () => void;
    dismissLabel: string;
}

/**
 * Floating pill shown above the map when a panel is closed but something it set is still
 * changing what the map shows, so a user cannot turn something on, close the panel, and forget
 * the map is no longer showing everything. Styled after `BasemapToggleBar`'s collapsed pill.
 * Clicking the count opens the panel; the pill can be cleared or dismissed, and comes back the
 * next time the panel closes or the count changes.
 */
export function MapStatusPill({
    panelId,
    count,
    countLabel,
    clearLabel,
    onClear,
    dismissLabel,
}: MapStatusPillProps) {
    const isPanelOpen = useMapbarStore((s) => s.sidebarPanel === panelId);
    const [dismissed, setDismissed] = useState(false);
    const [prevIsPanelOpen, setPrevIsPanelOpen] = useState(isPanelOpen);
    const [prevCount, setPrevCount] = useState(count);

    // Bring the pill back the next time the panel closes, or the moment the count changes: a
    // stale dismissal shouldn't hide a change the user hasn't seen yet. Adjusted during render
    // (React's documented pattern for deriving state from a prop change) rather than in an
    // effect, since it only reacts to values this render already has.
    if (isPanelOpen !== prevIsPanelOpen || count !== prevCount) {
        if ((prevIsPanelOpen && !isPanelOpen) || count !== prevCount) {
            setDismissed(false);
        }
        setPrevIsPanelOpen(isPanelOpen);
        setPrevCount(count);
    }

    if (isPanelOpen || count === 0 || dismissed) return null;

    const openPanel = () => useMapbarStore.getState().openPanel(panelId);

    return (
        <HStack
            role="status"
            aria-live="polite"
            gap="0"
            align="center"
            bg="bg.glass"
            backdropFilter="blur(4px)"
            borderRadius="sm"
            borderWidth="1px"
            borderColor="border"
            w="fit-content"
            overflow="hidden"
        >
            <Button
                type="button"
                variant="ghost"
                size="2xs"
                px="2"
                py="1.5"
                minW="0"
                h="auto"
                cursor="pointer"
                fontSize="xs"
                fontWeight="medium"
                lineHeight="1"
                color="fg.muted"
                borderRadius="0"
                whiteSpace="nowrap"
                aria-expanded={false}
                _hover={{ bg: "active/5" }}
                // Inset, not the outward default — the container clips overflow for its
                // rounded corners, which would crop a ring drawn outside this leaf's edge.
                _focusVisible={{
                    outline: "2px solid",
                    outlineColor: "brand.focusRing",
                    outlineOffset: "-2px",
                }}
                transition="background 0.25s"
                onClick={openPanel}
            >
                {countLabel}
            </Button>
            <Box w="1px" h="18px" bg="border" flexShrink={0} />
            <Button
                type="button"
                variant="ghost"
                size="2xs"
                px="2"
                py="1.5"
                minW="0"
                h="auto"
                cursor="pointer"
                fontSize="xs"
                fontWeight="medium"
                lineHeight="1"
                color="fg.muted"
                borderRadius="0"
                _hover={{ bg: "active/5" }}
                // Same clipping container as the button above.
                _focusVisible={{
                    outline: "2px solid",
                    outlineColor: "brand.focusRing",
                    outlineOffset: "-2px",
                }}
                transition="background 0.25s"
                onClick={onClear}
            >
                {clearLabel}
            </Button>
            <Box w="1px" h="18px" bg="border" flexShrink={0} />
            <Box px="2">
                <OcIconButton
                    size="xs"
                    aria-label={dismissLabel}
                    color="fg.muted"
                    onClick={() => {
                        setDismissed(true);
                        focusPanelToggle(panelId);
                    }}
                >
                    <FaTimes size={10} />
                </OcIconButton>
            </Box>
        </HStack>
    );
}
