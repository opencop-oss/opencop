// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * The symbols core's rendering API. Each symbol and preview is drawn by the library this
 * plugin's router names for the code: milsymbol wherever it can draw, mil-sym-ts otherwise. A
 * code outside the Symbol tool's capability draws the Not Found marker.
 *
 * Two entry points, with deliberately distinct audiences:
 *
 *   - `renderPreview(sidc)` — a thumbnail *URL* for UI surfaces, or `null` when the library
 *     has no symbol for the code, so the caller picks the fallback (usually
 *     {@link notFoundPreview}).
 *   - `render({ sidc })` — the map icon for a single-point code, with its anchor and a stable
 *     atlas id. Throws for a multipoint code: a programmer error.
 *
 * Both run through this plugin's router, so a 2525C code reaches mil-sym-ts converted, and
 * milsymbol as stored.
 */
import { createIconRenderer, type IconSource } from "@opencop/mil-std-core";
import { router, standard } from "./mil-sym-ts";

export type { IconSource } from "@opencop/mil-std-core";

/** What {@link render} returns: the icon, tagged so a caller reads it as `.source`. */
export type RenderResult = { kind: "icon"; source: IconSource };

const renderer = createIconRenderer(router);

export const { notFound, notFoundPreview, renderPreview } = renderer;

/** The map icon for a single-point code, or the Not Found marker. Throws for a multipoint code. */
export function render({ sidc }: { sidc: string }): RenderResult {
    if (standard.isMultiPoint(sidc)) {
        throw new Error(
            `Renderer.render requires a single-point SIDC; got multipoint SIDC ${sidc}.`,
        );
    }
    return { kind: "icon", source: renderer.mapIcon(sidc) };
}
