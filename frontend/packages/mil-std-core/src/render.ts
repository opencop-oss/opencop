// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { LRU } from "@opencop/utils";
import type { WrapperIconResult } from "./icon-result";
import { renderMilsymbolIcon } from "./milsymbol";
import { renderNotFoundIcon } from "./mil-sym-ts";
import type { IconRouter } from "./route";

/**
 * A rendered icon: the `source` arm of a plugin's `Renderer.render(...)` and the Not Found
 * marker. Narrower than `@opencop/elements`' own `IconSource` union, which also admits bare
 * URL strings and atlas hints; the two are unrelated types.
 */
export interface IconSource {
    /** SVG or raster data: URI suitable for any `<img src>` or icon-atlas consumer. */
    url: string;
    /** Intrinsic width in pixels. */
    width: number;
    /** Intrinsic height in pixels. */
    height: number;
    /** Optional anchor point in source pixels for precise placement. */
    anchorX?: number;
    /** Optional anchor point in source pixels for precise placement. */
    anchorY?: number;
    /**
     * Stable, opaque identifier for atlas dedupe (or any per-icon caching key on the consumer
     * side). Consumers must treat it as an opaque string — do **not** parse it as a SIDC even
     * when today's value happens to equal one. The contract is "two icons with the same id
     * render to the same pixels" and nothing more.
     */
    id?: string;
}

/**
 * Single-icon rendering for one plugin, through its {@link IconRouter}: each code is drawn by the
 * library its route names (mil-sym-ts for a multipoint graphic's glyph; otherwise milsymbol
 * wherever it can draw, mil-sym-ts where it cannot). Each entry point
 * owns a cache keyed for its audience, so a consumer (an icon-atlas slot, an identity-based memo)
 * can rely on `===` identity per code; each library seam caches its render underneath. Its members
 * are plain functions, safe to destructure.
 */
export interface IconRenderer {
    /** The Not Found marker as an icon, with a stable atlas id. */
    notFound: () => IconSource;
    /** The Not Found marker as a thumbnail URL, for `<img src>` surfaces. */
    notFoundPreview: () => string;
    /**
     * A thumbnail URL for UI surfaces, or `null` when the library has no symbol for the code,
     * so the caller picks the fallback (usually {@link notFoundPreview}).
     */
    renderPreview: (sidc: string) => string | null;
    /** The map icon for a single-point code, or the Not Found marker. Cached per code. */
    mapIcon: (sidc: string) => IconSource;
}

const MAP_ICON_CACHE_SIZE = 2_000;
/**
 * Frame size for map icons, in pixels (`PixelSize`, the frame's long side). The scene scales
 * every icon to the operator's symbol size by height, so this only sets raster sharpness: crisp
 * at the sizes icons reach on the map, including when pitched.
 */
const MAP_ICON_PIXEL_SIZE = 64;
/** Frame size for UI thumbnails: larger, for crisp editor and list previews. */
const PREVIEW_PIXEL_SIZE = 100;
/** Stable id of the Not Found marker, for icon-atlas dedupe. */
const NOT_FOUND_ID = "opencop:not-found";

/** An {@link IconRenderer} with its own map-icon cache, through `router`. */
export function createIconRenderer(router: IconRouter): IconRenderer {
    const mapIconCache = new LRU<string, IconSource>(MAP_ICON_CACHE_SIZE);
    let notFoundIcon: IconSource | undefined;
    const notFound = (): IconSource =>
        (notFoundIcon ??= { ...renderNotFoundIcon(), id: NOT_FOUND_ID });

    const drawIcon = (sidc: string, pixelSize: number): WrapperIconResult | null => {
        const route = router.route(sidc);
        if (!route) return null;
        return route.library === "milsymbol"
            ? renderMilsymbolIcon(sidc, pixelSize)
            : router.standard.renderIcon(sidc, pixelSize);
    };

    return {
        notFound,
        notFoundPreview: () => renderNotFoundIcon().url,
        // Each seam caches the icon, so the URL stays the same string while it is cached.
        renderPreview: (sidc) => drawIcon(sidc, PREVIEW_PIXEL_SIZE)?.url ?? null,
        mapIcon: (sidc) => {
            const cached = mapIconCache.get(sidc);
            if (cached !== undefined) return cached;
            const icon = drawIcon(sidc, MAP_ICON_PIXEL_SIZE);
            const result: IconSource = icon ? { ...icon, id: sidc } : notFound();
            mapIconCache.set(sidc, result);
            return result;
        },
    };
}
