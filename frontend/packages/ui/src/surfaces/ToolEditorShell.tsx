// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Box, IconButton, VStack } from "@chakra-ui/react";
import {
    type FocusEvent,
    type MouseEvent,
    type ReactElement,
    type ReactNode,
    useCallback,
    useEffect,
    useState,
} from "react";
import { LuChevronDown, LuChevronRight, LuPin, LuPinOff } from "react-icons/lu";
import { isInOverlay } from "../overlays/overlay-focus.util";
import { OcTooltip } from "../overlays/OcTooltip";
import { COLLAPSIBLE_SECTION_LIST_CSS } from "../typography/section.const";
import { Panel } from "./Panel";
import { PanelHeader } from "./PanelHeader";

/** Accessible names of the title bar's controls, in the caller's language. */
export interface ToolEditorShellLabels {
    /** The pin control while the panel auto-hides: pressing it keeps the panel open. */
    pin: string;
    /** The pin control while the panel stays open: pressing it lets the panel auto-hide. */
    unpin: string;
    collapse: string;
    expand: string;
}

export interface ToolEditorShellProps {
    title: string;
    children: ReactNode;
    /** Controls placed in the title bar, before the pin and collapse controls. */
    headerActions?: ReactNode;
    /** Pinned under the scrolling body, outside the scroll area. */
    footer?: ReactNode;
    /** Collapse when the pointer leaves the panel and expand when it enters the title bar. */
    autoHide: boolean;
    /** The pin control flips `autoHide`; the caller owns and persists it. */
    onAutoHideChange: (autoHide: boolean) => void;
    labels: ToolEditorShellLabels;
}

/** A map tool panel collapsed to its title bar: the padded `PanelHeader` row plus the panel's border. */
export const COLLAPSED_PANEL_HEIGHT = "calc({sizes.8} + 2px)";

const FADE_MS = 150;
const ROLL_MS = 300;

/** Collapse runs "open" → "fading" → "closing" → "closed"; expand jumps to "open" from any of them. */
type Phase = "open" | "fading" | "closing" | "closed";

/**
 * A map tool's editor panel: a `PanelHeader` title bar over a scrolling body, which collapses to
 * the title bar. The body stacks its children edge to edge, so `Section`s inside
 * `CollapsibleSections` draw the map panels' header bands.
 *
 * Clicking the title bar or its chevron toggles the panel. While `autoHide` is on, the
 * panel also collapses when the pointer leaves it and expands when the pointer enters the
 * title bar. Keyboard focus inside the panel, or inside a dialog or listbox it opened,
 * holds it open; it then collapses once that focus leaves while the pointer is outside.
 * A click outside that dismisses such an overlay counts as leaving. Collapsing fades the
 * body out, then rolls the panel up to the title bar; expanding is instant, even
 * mid-collapse.
 */
export function ToolEditorShell({
    title,
    children,
    headerActions,
    footer,
    autoHide,
    onAutoHideChange,
    labels,
}: ToolEditorShellProps): ReactElement {
    const [phase, setPhase] = useState<Phase>("open");

    const isOpen = phase === "open";

    // Each collapse step's timer belongs to its phase, so leaving the phase (an expand
    // mid-collapse, or an unmount) cancels it.
    useEffect(() => {
        if (phase === "fading") {
            const id = setTimeout(() => setPhase("closing"), FADE_MS);
            return () => clearTimeout(id);
        }
        if (phase === "closing") {
            const id = setTimeout(() => setPhase("closed"), ROLL_MS);
            return () => clearTimeout(id);
        }
        return undefined;
    }, [phase]);

    const startCollapse = useCallback(() => {
        if (phase === "open") setPhase("fading");
    }, [phase]);

    const expand = useCallback(() => {
        if (phase !== "open") setPhase("open");
    }, [phase]);

    const toggle = useCallback(() => {
        if (phase === "open") {
            startCollapse();
        } else {
            expand();
        }
    }, [phase, startCollapse, expand]);

    // Auto-hide never collapses under the keyboard: the collapsed body is inert, and
    // making the focused element inert would drop focus to the page. Focus a click left
    // behind does not hold the panel open; it is not `:focus-visible`. An open overlay does:
    // collapsing would make its trigger inert, so closing it would drop focus to the page.
    const collapseOnLeave = useCallback(
        (e: MouseEvent<HTMLElement>) => {
            const focused = document.activeElement;
            if (focused && e.currentTarget.contains(focused) && focused.matches(":focus-visible"))
                return;
            if (isInOverlay(focused)) return;
            startCollapse();
        },
        [startCollapse],
    );

    // The collapse the keyboard held off runs once focus leaves with the pointer outside.
    // React bubbles focus events out of a portal, so this also sees focus leave an overlay.
    const collapseOnFocusLeave = useCallback(
        (e: FocusEvent<HTMLElement>) => {
            const next = e.relatedTarget;
            if (e.currentTarget.contains(next) || e.currentTarget.matches(":hover")) return;
            if (isInOverlay(next)) return;
            startCollapse();
        },
        [startCollapse],
    );

    const pinLabel = autoHide ? labels.pin : labels.unpin;

    return (
        <Panel
            // Narrows to `xs` beside a right-hand panel; containment keeps its content from setting
            // a larger floor than that.
            flexBasis="md"
            minW="xs"
            containerType="inline-size"
            h={phase === "closing" || phase === "closed" ? COLLAPSED_PANEL_HEIGHT : "full"}
            alignSelf={isOpen ? undefined : "start"}
            overflow="hidden"
            pointerEvents="auto"
            transition={phase === "closing" ? `height ${ROLL_MS}ms ease-out` : undefined}
            onMouseLeave={autoHide ? collapseOnLeave : undefined}
            onBlur={autoHide ? collapseOnFocusLeave : undefined}
        >
            <Box
                flexShrink={0}
                p="1"
                cursor="pointer"
                onClick={toggle}
                onMouseEnter={autoHide ? expand : undefined}
            >
                <PanelHeader
                    title={title}
                    actions={
                        <>
                            {headerActions}
                            <OcTooltip content={pinLabel}>
                                <IconButton
                                    aria-label={pinLabel}
                                    variant="toolbar"
                                    size="panelIcon"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        onAutoHideChange(!autoHide);
                                    }}
                                >
                                    {autoHide ? <LuPinOff /> : <LuPin />}
                                </IconButton>
                            </OcTooltip>
                            <IconButton
                                aria-label={isOpen ? labels.collapse : labels.expand}
                                variant="toolbar"
                                size="panelIcon"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    toggle();
                                }}
                            >
                                {isOpen ? <LuChevronDown /> : <LuChevronRight />}
                            </IconButton>
                        </>
                    }
                />
            </Box>

            <Box
                display="flex"
                flexDirection="column"
                flex="1"
                minH="0"
                opacity={phase === "fading" || phase === "closing" || phase === "closed" ? 0 : 1}
                // A collapsed body is hidden from keyboard and assistive tech, not just faded.
                inert={phase !== "open"}
                transition={phase === "fading" ? `opacity ${FADE_MS}ms ease-out` : undefined}
            >
                <VStack
                    align="stretch"
                    w="full"
                    flex="1"
                    minH="0"
                    gap="0"
                    px="1"
                    pb="1"
                    overflowY="scroll"
                    scrollbar="hidden"
                    css={COLLAPSIBLE_SECTION_LIST_CSS}
                >
                    {children}
                </VStack>
                {footer}
            </Box>
        </Panel>
    );
}
