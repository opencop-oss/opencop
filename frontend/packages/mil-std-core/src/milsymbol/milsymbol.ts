// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import ms from "milsymbol";
import { LRU } from "@opencop/utils";
import type { WrapperIconResult } from "../icon-result";

/**
 * milsymbol's `size` for one unit of mil-sym-ts's `PixelSize`, so a code drawn by either library
 * comes out about the same height at the same frame size. Calibrated in Chromium on a friend land
 * unit (milsymbol `size` 40.4 matches `PixelSize` 64); other frames land within about 10%
 * (`__contract__/milsymbol.browser.test.ts` pins both).
 */
export const MILSYMBOL_SIZE_PER_PIXEL = 40.4 / 64;

/** Answers and icons, keyed by code and by frame size and code. */
const CACHE_SIZE = 2_000;
const acceptsCache = new LRU<string, boolean>(CACHE_SIZE);
const iconCache = new LRU<string, WrapperIconResult | null>(CACHE_SIZE);

/** A milsymbol symbol for `code`, or `null` when milsymbol refuses it or throws. */
function build(code: string, size?: number): InstanceType<typeof ms.Symbol> | null {
    try {
        const symbol = size === undefined ? new ms.Symbol(code) : new ms.Symbol(code, { size });
        return symbol.isValid() === true ? symbol : null;
    } catch {
        return null;
    }
}

/**
 * Whether milsymbol has a symbol for `code`: its own `isValid()` gate, which reads the code's
 * letters or digits against milsymbol's tables. Any case for a letter code; 20 or 30 digits for a
 * numeric one. Never throws; cached per code. Accepting a code says nothing about its kind:
 * milsymbol accepts some codes the rendering standard calls a catalog header or a multipoint
 * graphic, so a caller asks those facts elsewhere first.
 */
export function milsymbolAccepts(code: string): boolean {
    const cached = acceptsCache.get(code);
    if (cached !== undefined) return cached;
    const accepted = build(code) !== null;
    acceptsCache.set(code, accepted);
    return accepted;
}

/**
 * Static SVG icon for a code milsymbol accepts, at a frame size in mil-sym-ts's `PixelSize`
 * units: the data URI, intrinsic size and milsymbol's anchor (frame centre for a unit, foot of the
 * staff for a headquarters, the point of a control-measure point). `null` when milsymbol does
 * not accept the code. Drawn in milsymbol's default 2525 style; cached per frame size and code.
 */
export function renderMilsymbolIcon(code: string, pixelSize: number): WrapperIconResult | null {
    const key = `${pixelSize}:${code}`;
    // `null` and a populated result are both valid cached values; `undefined` means not cached.
    const cached = iconCache.get(key);
    if (cached !== undefined) return cached;

    let result: WrapperIconResult | null = null;
    const symbol = build(code, pixelSize * MILSYMBOL_SIZE_PER_PIXEL);
    if (symbol) {
        const { width, height } = symbol.getSize();
        const anchor = symbol.getAnchor();
        result = { url: symbol.toDataURL(), width, height, anchorX: anchor.x, anchorY: anchor.y };
    }
    iconCache.set(key, result);
    return result;
}
