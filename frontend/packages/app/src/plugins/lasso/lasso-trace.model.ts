// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { v4 as uuid } from "uuid";
import { PolygonGeometry, type DraftObject, type Position2D } from "@opencop/elements";

/** The kind a lasso trace is drafted as. */
export const LASSO_PRODUCT_TYPE = "trace";

/**
 * A lasso trace as the lasso drafts it: the ring laid down so far, of the
 * kind {@link LASSO_PRODUCT_TYPE}. Not an element — a trace is never stored and has no
 * source, symbol or style; it exists only until it becomes a selection.
 */
export interface LassoTrace extends DraftObject {
    readonly type: typeof LASSO_PRODUCT_TYPE;
    readonly geometry: PolygonGeometry;
}

/** A trace started at `cursor`. */
export function lassoTrace(cursor: Position2D): LassoTrace {
    return { key: uuid(), type: LASSO_PRODUCT_TYPE, geometry: new PolygonGeometry([...cursor], 2) };
}
