// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Box, Drawer } from "@chakra-ui/react";
import type { ReactElement, ReactNode } from "react";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { DrawerSideNav } from "../navigation/DrawerSideNav.tsx";
import { EntityDrawerHeader } from "./EntityDrawerHeader.tsx";
import type { EntityDrawerHeaderProps } from "./EntityDrawerHeader.tsx";
import { DrawerPanelHeadingContext } from "./use-drawer-panel-heading.hook.ts";

export interface DrawerSideNavSection {
    /** Stable identifier for the section, used as the active key. */
    key: string;
    /** Rail label. */
    label: ReactNode;
    /** Optional leading icon shown in the rail. */
    icon?: ReactNode;
    /** Panel content rendered when this section is active. */
    content: ReactNode;
}

export interface DrawerSideNavLayoutProps extends EntityDrawerHeaderProps {
    sections: DrawerSideNavSection[];
    /** Key of the section shown initially. Defaults to the first section. */
    defaultSection?: string;
    /** Accessible label for the navigation rail. */
    navLabel?: string;
    /**
     * When set, the content panel renders this (an inline edit form) instead of
     * the active section, and the side-nav rail is dimmed and disabled. The
     * header stays; callers typically hide the header `actions` while editing.
     */
    editContent?: ReactNode;
    /**
     * Locks the drawer chrome like `editContent` (dims + disables the nav rail)
     * but keeps rendering the active section for a focused sub-flow that
     * lives inside a section (e.g. a bulk change dialog).
     * Callers should also hide the header `actions` while locked.
     */
    locked?: boolean;
}

/**
 * Entity drawer shell with a vertical side-nav. Renders the shared
 * {@link EntityDrawerHeader}, a {@link DrawerSideNav} rail on the left, and the
 * active section's content in a scrollable panel on the right. Only the active
 * section is mounted, so each section's data fetching and local state start
 * fresh when it is revisited.
 *
 * Focus contract for the two chrome-locked flows (`editContent` and `locked`):
 * opening one focuses the content panel, and closing it focuses the content
 * panel again. Focus is never left on the document body. Closing returns focus
 * to the control that opened the flow instead, when that control is still
 * mounted, but no caller produces that case today.
 *
 * A section can also disappear while its rail tab has focus (a feature flag turning off, a
 * permission change). The selection falls back to the first section, and focus goes to that
 * section's tab rather than wherever the drawer's focus trap drops it (its close button).
 * The rail tracks the element that last held focus and forgets it only on a blur that names a
 * related target, i.e. focus moved to another element. Removing the focused tab may or may not
 * blur it, and any blur it causes names none, so a tracked tab that is no longer connected is
 * what marks the removal. The converse is a known limit: a blur that names none (a backdrop
 * click) leaves the tab tracked, so removing its section later moves focus to the selected tab
 * once, although focus was elsewhere. When focus was inside the removed section's panel
 * instead, it would drop to the document body; it goes to the content panel.
 */
export function DrawerSideNavLayout({
    name,
    badgeLabel,
    icon,
    actions,
    sections,
    defaultSection,
    navLabel,
    editContent,
    locked = false,
}: DrawerSideNavLayoutProps): ReactElement {
    const [active, setActive] = useState(defaultSection ?? sections[0]?.key);
    // Counts renders where the open key matched no section; the layout effect below repairs
    // focus after each.
    const [focusRepairs, setFocusRepairs] = useState(0);
    // The open key matches no section (the open section was removed, or `defaultSection` names
    // none): fall back to the first, and forget the key so it does not reopen if it comes back.
    if (sections.length > 0 && !sections.some((s) => s.key === active)) {
        setActive(sections[0]!.key);
        setFocusRepairs((count) => count + 1);
    }
    const activeSection = sections.find((s) => s.key === active) ?? sections[0];
    const editing = editContent != null;

    // The panel is named by whatever `DrawerSectionHeader` is currently mounted in
    // it, so its accessible name tracks the sub-flow the user is actually in
    // ("Assign Members to Layer") rather than the rail label they arrived from. A
    // panel that renders no header falls back to its rail tab.
    const headingId = useId();
    const [hasHeading, setHasHeading] = useState(false);
    const panelHeading = useMemo(() => ({ headingId, setHasHeading }), [headingId, setHasHeading]);
    // The nav rail is dimmed/disabled for both the edit form and any locked
    // sub-flow; only editing swaps out the section content.
    const chromeLocked = editing || locked;

    // Focus handling for the chrome-locked flows; see the focus contract above.
    const panelRef = useRef<HTMLDivElement>(null);
    const chromeReturnRef = useRef<HTMLElement | SVGElement | null>(null);
    const wasChromeLockedRef = useRef(false);

    useEffect(() => {
        if (chromeLocked) {
            const focused = document.activeElement;
            // SVGElement is admitted alongside HTMLElement because both carry the
            // HTMLOrSVGElement mixin that supplies focus(), so an SVG-rooted control is just as
            // restorable. The body is always connected but never focusable, so restoring to it
            // would silently drop focus; treat it as nothing to return to.
            chromeReturnRef.current =
                (focused instanceof HTMLElement || focused instanceof SVGElement) &&
                focused !== document.body
                    ? focused
                    : null;
            panelRef.current?.focus();
        } else if (wasChromeLockedRef.current) {
            // Defensive: restores the opener if it is still mounted when the lock releases.
            // Unreachable on main today; kept in case a future caller keeps its opener
            // mounted through the lock.
            const opener = chromeReturnRef.current;
            if (opener?.isConnected) opener.focus();
            else panelRef.current?.focus();
            chromeReturnRef.current = null;
        }
        wasChromeLockedRef.current = chromeLocked;
    }, [chromeLocked]);

    // Focus fallback for a removed rail tab; see the doc-comment above.
    const navRef = useRef<HTMLDivElement>(null);
    const railFocusRef = useRef<Element | null>(null);
    const activeKey = activeSection?.key;

    // A layout effect, so it runs before the dialog moves focus to its hidden close trigger.
    // A removed rail tab is left to the effect below, which focuses the selected tab instead.
    useLayoutEffect(() => {
        if (focusRepairs === 0) return;
        if (railFocusRef.current && !railFocusRef.current.isConnected) return;
        if (document.activeElement == null || document.activeElement === document.body) {
            panelRef.current?.focus();
        }
    }, [focusRepairs]);

    useEffect(() => {
        // Not wherever focus is now: the drawer's focus trap has usually already moved it off
        // the removed tab to its first control, so the tab being gone is what identifies this.
        if (railFocusRef.current && !railFocusRef.current.isConnected) {
            navRef.current
                ?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
                ?.focus();
        }
    }, [activeKey]);

    return (
        <>
            <EntityDrawerHeader name={name} badgeLabel={badgeLabel} icon={icon} actions={actions} />
            <Drawer.Body flex="1" minH={0} p={0} display="flex" overflow="hidden">
                <Box
                    ref={navRef}
                    as="nav"
                    onFocus={(e) => {
                        railFocusRef.current = e.target;
                    }}
                    onBlur={(e) => {
                        if (e.relatedTarget) railFocusRef.current = null;
                    }}
                    flexShrink={0}
                    w="180px"
                    py={3}
                    px={2}
                    borderRightWidth="1px"
                    borderRightColor="border.muted"
                    overflowY="auto"
                    opacity={chromeLocked ? 0.4 : 1}
                    inert={chromeLocked || undefined}
                    transition="opacity 0.15s ease"
                >
                    <DrawerSideNav
                        aria-label={navLabel}
                        items={sections.map((s) => ({
                            value: s.key,
                            label: s.label,
                            icon: s.icon,
                        }))}
                        value={activeSection?.key ?? ""}
                        onChange={setActive}
                    />
                </Box>
                <Box
                    ref={panelRef}
                    flex={1}
                    minW={0}
                    p={4}
                    overflowY="auto"
                    display="flex"
                    flexDirection="column"
                    role="tabpanel"
                    id={activeSection ? `panel-${activeSection.key}` : undefined}
                    /* Departs from the APG Tabs pattern, which labels a tabpanel by its own
                       tab. "Assign Members to Layer" is a more useful panel name than the rail's
                       "Members", and a panel with no header still falls back to its tab — so the
                       panel always has an accessible name and 4.1.2 holds. */
                    aria-labelledby={
                        hasHeading
                            ? headingId
                            : activeSection
                              ? `tab-${activeSection.key}`
                              : undefined
                    }
                    tabIndex={0}
                >
                    <DrawerPanelHeadingContext value={panelHeading}>
                        {editing && editContent}
                        {!editing && activeSection?.content}
                    </DrawerPanelHeadingContext>
                </Box>
            </Drawer.Body>
        </>
    );
}
