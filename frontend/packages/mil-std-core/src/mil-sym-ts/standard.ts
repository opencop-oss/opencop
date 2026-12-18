// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import {
    MilStdAttributes,
    MilStdIconRenderer,
    MSLookup,
    SymbolUtilities,
} from "@armyc2.c5isr.renderer/mil-sym-ts-web";
import { LRU } from "@opencop/utils";
import type { WrapperIconResult } from "../icon-result";

/** A known row: the code to hand the library, and the row's facts. */
export interface ResolvedCode {
    /** The code to render and look up: the input after `prepare`, or its `11` reading (the `10` fallback). */
    readonly code: string;
    /** The row is a catalog header (category folder), not a drawable symbol. */
    readonly header: boolean;
    /** The library draws this code from several control points, not as one icon. */
    readonly multiPoint: boolean;
    /** A tactical graphic: a control measure or a weather graphic, single-point or multipoint. */
    readonly tacticalGraphic: boolean;
}

export interface StandardOptions {
    /**
     * Turns a stored code into the code to look up, or `null` when it has none — for example
     * a 2525C code converted to 2525D. The stored code itself when omitted.
     */
    readonly prepare?: (sidc: string) => string | null;
}

/**
 * One plugin's view of the library: code resolution and single icons, with their caches. Its
 * members are plain functions, safe to destructure.
 */
export interface Standard {
    /**
     * The code to draw for `sidc`, and its row's facts, or `null` when no table knows it.
     * Gates, not retries: the prepared code first, then, for a `10` code only, the same code as
     * `11` — a symbol stored as 2525D before APP-6D existed in the library still draws. The
     * stored code is never rewritten.
     */
    resolveStandard: (sidc: string) => ResolvedCode | null;
    /** Whether the library draws `sidc` from several control points; an unknown code is not. */
    isMultiPoint: (sidc: string) => boolean;
    /**
     * Static SVG icon for a code at a frame size (`PixelSize`, the frame's long side; the
     * library's default when omitted): the data URI, intrinsic size and the library's anchor
     * (frame centre for a unit, foot of the staff for a headquarters, tip of a control-measure
     * point). `null` when no table knows the code or it is a catalog header. A known row with no
     * glyph of its own (an "Unspecified" unit) draws as its bare frame, which is that symbol's
     * correct rendering, so `CanRender` is deliberately not the gate here.
     */
    renderIcon: (sidc: string, pixelSize?: number) => WrapperIconResult | null;
    /**
     * The modifier keys a code's library row accepts (`B_ECHELON`, `S_HQ_STAFF_INDICATOR`, …).
     * `[]` for a code no table knows. Not cached: a caller that asks per render memoizes on the
     * code itself.
     */
    getModifierKeys: (sidc: string) => readonly string[];
}

const APP6D = "10";
const D_CH1 = "11";
const RESOLVE_CACHE_SIZE = 5_000;
/** Icons, keyed by frame size and code. */
const ICON_CACHE_SIZE = 2_000;

/** Fresh empty Map per call: defends against a library version that mutates the map it receives. */
const emptyModifiers = (): Map<string, string> => new Map();

function row(code: string) {
    try {
        return MSLookup.getInstance().getMSLInfo(code) ?? null;
    } catch {
        return null;
    }
}

function probe(test: (code: string) => boolean, code: string): boolean {
    try {
        return test(code);
    } catch {
        return false;
    }
}

/**
 * A {@link Standard} with its own caches. Each plugin creates one, with its own `prepare`, so
 * a code it resolves differently never shares a cache entry with another plugin's.
 */
export function createStandard({ prepare = (sidc) => sidc }: StandardOptions = {}): Standard {
    const resolveCache = new LRU<string, ResolvedCode | null>(RESOLVE_CACHE_SIZE);
    const iconCache = new LRU<string, WrapperIconResult | null>(ICON_CACHE_SIZE);

    function resolveStandard(sidc: string): ResolvedCode | null {
        const cached = resolveCache.get(sidc);
        if (cached !== undefined) return cached;

        const input = prepare(sidc);
        let code: string | null = null;
        if (!input) code = null;
        else if (row(input)) code = input;
        else if (input.startsWith(APP6D) && row(D_CH1 + input.slice(2)))
            code = D_CH1 + input.slice(2);

        let result: ResolvedCode | null = null;
        if (code) {
            const info = row(code)!;
            result = {
                code,
                header: info.getMaxPointCount() === 0,
                multiPoint: probe((c) => SymbolUtilities.isMultiPoint(c), code),
                tacticalGraphic: probe((c) => SymbolUtilities.isTacticalGraphic(c), code),
            };
        }
        resolveCache.set(sidc, result);
        return result;
    }

    function renderIcon(sidc: string, pixelSize?: number): WrapperIconResult | null {
        const key = `${pixelSize ?? ""}:${sidc}`;
        // `null` and a populated result are both valid cached values; `undefined` means not cached.
        const cached = iconCache.get(key);
        if (cached !== undefined) return cached;

        let result: WrapperIconResult | null = null;
        const resolved = resolveStandard(sidc);
        if (resolved && !resolved.header) {
            try {
                const attributes = emptyModifiers();
                if (pixelSize) attributes.set(MilStdAttributes.PixelSize, String(pixelSize));
                const info = MilStdIconRenderer.getInstance().RenderSVG(
                    resolved.code,
                    emptyModifiers(),
                    attributes,
                );
                if (info) {
                    const bounds = info.getImageBounds();
                    const rawAnchorX = info.getSymbolCenterX();
                    const rawAnchorY = info.getSymbolCenterY();
                    result = {
                        url: info.getSVGDataURI(),
                        width: bounds.getWidth(),
                        height: bounds.getHeight(),
                        anchorX: Number.isFinite(rawAnchorX) ? rawAnchorX : bounds.getWidth() / 2,
                        anchorY: Number.isFinite(rawAnchorY) ? rawAnchorY : bounds.getHeight() / 2,
                    };
                }
            } catch {
                result = null;
            }
        }
        iconCache.set(key, result);
        return result;
    }

    return {
        resolveStandard,
        isMultiPoint: (sidc) => resolveStandard(sidc)?.multiPoint ?? false,
        renderIcon,
        getModifierKeys: (sidc) => {
            try {
                const code = resolveStandard(sidc)?.code ?? sidc;
                const info = MSLookup.getInstance().getMSLInfo(code);
                return [...(info?.getModifiers() ?? [])];
            } catch {
                return [];
            }
        },
    };
}

/**
 * The library's invalid-symbol code: an unknown-affiliation frame holding an inverted `?`.
 * Drawn for every code outside a tool's capability, so Not Found looks the same everywhere.
 */
const NOT_FOUND_SIDC = "110098000010000000000000000000";
let notFoundIcon: WrapperIconResult | null = null;

/**
 * The Not Found marker as an icon. Rendered directly: `CanRender` is false for the invalid
 * code by design, so this does not go through a {@link Standard}'s `renderIcon` gate.
 */
export function renderNotFoundIcon(): WrapperIconResult {
    if (notFoundIcon) return notFoundIcon;
    const info = MilStdIconRenderer.getInstance().RenderSVG(
        NOT_FOUND_SIDC,
        emptyModifiers(),
        emptyModifiers(),
    )!;
    const bounds = info.getImageBounds();
    notFoundIcon = {
        url: info.getSVGDataURI(),
        width: bounds.getWidth(),
        height: bounds.getHeight(),
        anchorX: info.getSymbolCenterX(),
        anchorY: info.getSymbolCenterY(),
    };
    return notFoundIcon;
}
