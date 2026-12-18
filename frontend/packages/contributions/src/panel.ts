// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { ListLayout, PlacementHint } from "./placement.ts";
import type { ComponentType } from "react";

/**
 * The mapbar's panels as a list: the host's own panels, in order, are its landmarks.
 * Contributions go before `settings` unless they say otherwise.
 */
export const MAPBAR_PANEL_LAYOUT = {
    layout: [
        { item: "overlays" },
        { item: "captures" },
        { item: "events" },
        { item: "map-filters" },
        { item: "filters" },
        { item: "notifications" },
        { item: "settings" },
    ],
    defaultHint: { anchor: "settings", side: "before" },
} as const satisfies ListLayout;

/** A right-hand panel the mapbar lists beside its own, opened by a toggle. */
export interface PanelContribution {
    /**
     * Short; the host stores it as `<ownerId>:<id>`, and `PanelControl.open` takes the short
     * id. It may not be one of the mapbar's own panel ids. Other owners name it by its stored id, so it never changes once shipped.
     */
    readonly id: string;
    /** Translation key of the toggle's label; must resolve when the panel registers. */
    readonly labelKey: string;
    readonly Icon: ComponentType;
    /** The panel's body. The host contains it: a throw shows nothing in its place. */
    readonly Content: ComponentType;
    /** Where the toggle sits among the mapbar's panels; before `settings` when omitted. */
    readonly placement?: PlacementHint;
    /**
     * The tool whose controls the panel holds, if any. The host opens that tool's
     * scoped session to `Content` (`useToolSession()`), and ends the tool's session
     * when the panel closes or another replaces it, since its controls go with it.
     */
    readonly toolId?: string;
}

/** What a subject may do with the mapbar's open panel: only ever with a panel it registered itself. */
export interface PanelControl {
    /** Open the owner's panel `id`. Refused when the owner has no panel of that id. */
    open(id: string): void;
}

/** The host's mapbar as contributed panels see it, which a host hands `createHost`. */
export interface PanelSwitch {
    /** The mapbar's own panels; a contributed panel may not take one of these ids. */
    readonly hostPanelIds: ReadonlySet<string>;
    /** Make `id` the open panel. */
    open(id: string): void;
}
