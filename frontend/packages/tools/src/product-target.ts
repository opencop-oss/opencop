// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { isNonEmptyString } from "@opencop/utils";
import { ELEMENT_STORE_ID } from "@opencop/elements";

export { ELEMENT_STORE_ID };

/**
 * The id under which the host draws the running session's construction (the path and
 * vertices of a draw in progress, for every tool). Reserved: no owner registers a pipeline
 * under it, and no tool produces into it — a product that is never saved goes to a pipeline
 * of its own owner's.
 */
export const SESSION_STORE_ID = "session";

/**
 * Where a tool's product goes, by the one thing each destination reads:
 *
 * - **the element store** (`ELEMENT_STORE_ID`) with the element `type` the product is: the
 *   product is a persisted element of that type;
 * - **a pipeline's id**, and nothing else: the product stays on the session, and that
 *   pipeline draws it.
 */
export type ProductTarget =
    | { readonly store: typeof ELEMENT_STORE_ID; readonly type: string }
    | { readonly store: string; readonly type?: never };

/**
 * Why a tool's declared product is invalid, or `null`: every tool declares one.
 *
 * Takes the field rather than the tool, so the rule lives beside the tool
 * contract it enforces and every tool registry, native or plugin, applies the same
 * one.
 */
export function productionError(produces: ProductTarget | undefined): string | null {
    if (typeof produces !== "object" || produces === null) return "produces missing";
    const { store, type } = produces as { store?: unknown; type?: unknown };
    if (!isNonEmptyString(store)) return "produces.store missing";
    if (store === SESSION_STORE_ID)
        return `store "${store}" is the host's; produce into a pipeline of your own`;
    if (store === ELEMENT_STORE_ID)
        return isNonEmptyString(type) ? null : "produces into the element store without a type";
    return type === undefined ? null : `produces into pipeline "${store}", which takes no type`;
}

/**
 * The element type a tool produces, or `undefined` when its product is not an
 * element. A product in the element store is a persisted element, which the host
 * holds in that store, locked against live updates, from first placement to
 * Save or Cancel; a product anywhere else never is.
 */
export function producedElementType(produces: ProductTarget | undefined): string | undefined {
    return produces?.store === ELEMENT_STORE_ID ? produces.type : undefined;
}
