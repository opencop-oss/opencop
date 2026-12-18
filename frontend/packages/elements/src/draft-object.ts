// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { Geometry } from "./geometry/Geometry.ts";

/**
 * An object on the map with a live geometry — what a draw grammar draws into and
 * an edit model edits. An `Element` is one. What a tool drafts follows where its
 * product goes: an `Element` for the element store, and for a pipeline an object of
 * the tool's own, whose `type` the tool chooses.
 *
 * The geometry is mutated in place while the operator draws and drags, and each
 * change is announced through its `Reactive` signal — that signal, not a new
 * object, is how the host knows to redraw a draft.
 */
export interface DraftObject {
    /** Unique among drafts. */
    readonly key: string;
    /** The kind of object: an element's type, or a kind the tool chooses for its own object. */
    readonly type: string;
    readonly geometry: Geometry;
}
