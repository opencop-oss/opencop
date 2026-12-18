// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { ComponentType } from "react";
import type { ListLayout, PlacementHint } from "./placement.ts";

/**
 * The toolbar as a list. Its landmarks are the host's Interact button (`interact`), the point
 * `interaction` after it, and the point `draw` after a separator: the interaction cluster
 * (tools whose product is not saved) and the draw strip. Items go after `draw` unless they
 * say otherwise.
 */
export const TOOLBAR_LAYOUT = {
    layout: [
        { item: "interact" },
        { point: "interaction" },
        { separator: true },
        { point: "draw" },
    ],
    defaultHint: { anchor: "draw", side: "after" },
} as const satisfies ListLayout;

/**
 * A toolbar button that starts a tool: a launcher, like a context-menu action item or a panel
 * that names a tool. A tool with no toolbar item has no button, and declares nothing to say so.
 */
export interface ToolbarItemContribution {
    /**
     * Short, unique among the owner's toolbar items; the host stores it as `<ownerId>:<id>`.
     * Other owners name it by its stored id, so it never changes once shipped.
     */
    readonly id: string;
    /**
     * The tool the button starts. Without `:` it is the owner's own tool; with `:` it names
     * another owner's tool. The button and its shortcut exist only while that tool is
     * registered, whichever registered first.
     */
    readonly toolId: string;
    /** The name shown when the item has no `labelKey`, or its key does not resolve. */
    readonly label: string;
    /** The i18n key of the button's name, in its owner's namespace (`shapes:toolbar.lineTool`). */
    readonly labelKey?: string;
    /** The button's glyph. The host contains it: a throw shows a warning glyph in its place. */
    readonly icon: ComponentType;
    /**
     * Single-letter keyboard shortcut ("p", "l", …). Where items share one, it starts the
     * tool of the first by owner precedence. The host owns gating: refused in historical mode, over an edit and over an
     * in-flight draw; a tool that is only waiting for its first click is preempted.
     */
    readonly shortcut?: string;
    /** Where the button goes; after `draw` when omitted. */
    readonly placement?: PlacementHint;
}
