// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Capability, Renderer } from "../core";

/** Thumbnail URL for `sidc` in the symbol editor: the symbol, or the Not Found marker. */
export function symbolPreview(sidc: string): string | null {
    return Capability.symbolCapable(sidc)
        ? Renderer.renderPreview(sidc)
        : Renderer.notFoundPreview();
}
