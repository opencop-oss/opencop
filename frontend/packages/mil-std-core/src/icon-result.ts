// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * An icon rendered by a library seam (`mil-sym-ts/` or `milsymbol/`): the image and the
 * anchor — the image point that sits on the symbol's position. `IconSource` in `render.ts` adds
 * an opaque atlas `id`.
 */
export interface WrapperIconResult {
    /** SVG data URI suitable for any `<img src>` or icon-atlas consumer. */
    url: string;
    /** Intrinsic width in pixels. */
    width: number;
    /** Intrinsic height in pixels. */
    height: number;
    /** Anchor in source pixels: frame centre, staff foot or control-point tip. */
    anchorX: number;
    /** Anchor in source pixels: frame centre, staff foot or control-point tip. */
    anchorY: number;
}
