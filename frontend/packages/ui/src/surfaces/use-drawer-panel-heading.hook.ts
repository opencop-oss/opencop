// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { createContext, use, useEffect, useId } from "react";

export interface DrawerPanelHeadingContextValue {
    /** Id the mounted header must carry so the panel can be labelled by it. */
    headingId: string;
    /** Tells the panel whether a header is currently mounted. */
    setHasHeading: (hasHeading: boolean) => void;
}

/**
 * Lets a drawer content panel be named by whatever heading is mounted inside it rather than by
 * its rail tab, so the panel's accessible name tracks the sub-flow the user is actually in.
 * `DrawerSideNavLayout` provides it; a heading claims it through {@link useDrawerPanelHeading}.
 * Rendered directly as a provider (`<DrawerPanelHeadingContext value={…}>`) per React 19.
 */
export const DrawerPanelHeadingContext = createContext<DrawerPanelHeadingContextValue | null>(null);

/**
 * Claims the enclosing drawer panel's name for a heading: returns the id to put on it, and while
 * the caller is mounted the panel is labelled by that heading instead of its rail tab.
 * `DrawerSectionHeader` claims it this way; a panel header it can't draw calls this directly.
 * Outside a side-nav layout (tests, a single-panel drawer) it returns a local id, so the heading
 * is still addressable.
 */
export function useDrawerPanelHeading(): string {
    const panelHeading = use(DrawerPanelHeadingContext);
    const fallbackId = useId();
    const setHasHeading = panelHeading?.setHasHeading;
    useEffect(() => {
        setHasHeading?.(true);
        return () => setHasHeading?.(false);
    }, [setHasHeading]);
    return panelHeading?.headingId ?? fallbackId;
}
