// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useMemo } from "react";
import { useToolSession, useToolSessionRevision } from "@opencop/tools";
import { polygonFromPositions } from "./polygon.model";
import type { WatchboxPolygon } from "./watchbox.model";

/**
 * The FINISHED polygon as GeoJSON — the form's input — or null while drawing or idle.
 * Read inside the watchbox panel, whose registration opens the watchbox tool's session
 * to it. The polygon is mutated in place by the draw and drag handlers, so this reads
 * the session's revision too, and recomputes on every geometry mutation: the form
 * follows a drag.
 */
export function useWatchboxPolygon(): WatchboxPolygon | null {
    const { phase, draft } = useToolSession();
    const rev = useToolSessionRevision();
    const product = phase === "edit" ? draft : null;
    return useMemo(() => {
        void rev; // geometry is mutable; the fence forces recompute on vertex moves
        return product ? polygonFromPositions(product.geometry.getAllPos() as number[]) : null;
    }, [product, rev]);
}
