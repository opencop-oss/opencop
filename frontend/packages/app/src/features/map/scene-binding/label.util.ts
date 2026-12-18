// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { PartialPrimitive, Primitive } from "@opencop/scene";

/**
 * Values of a text primitive's second filter channel, the label channel. The text
 * batch's range over it (`readSceneProps`) decides which values draw: every level from
 * `shown` up when zoomed in past the operator's text threshold, only `pinned` below it.
 */
export const LABEL = {
    /** Hidden by the text settings. */
    hidden: 0,
    shown: 1,
    /** Shown at every zoom, and despite the text settings. */
    pinned: 2,
} as const;

/**
 * The filter of a pinned label: included under live map filters (inclusion `1`) and
 * drawn at every zoom and despite the text settings. In History, channel 0 is tested
 * against the playhead range instead.
 */
export const PINNED_LABEL_FILTER: readonly number[] = [1, LABEL.pinned];

/** A copy of `primitive` carrying the pinned label's filter. */
export function withPinnedLabel<P extends Primitive | PartialPrimitive>(primitive: P): P {
    return { ...primitive, filter: [...PINNED_LABEL_FILTER] };
}
