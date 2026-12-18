// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * The attached host — the slot in a runtime through which its commands reach
 * the map. Set by `attach(host)` on the runtime `createInteractionRuntime()`
 * made and cleared by its `detach()`; everything effectful a command does goes
 * through it, so nothing fires before the map exists.
 *
 * NO LIVE SESSION EVER SEES `null` HERE, and the guarantee is structural
 * rather than a disposer list: `detach` ends the session (releasing custody)
 * before it clears the slot, and `MapManager.dispose()` detaches the runtime
 * before it drops the map and the deck. So the window in which `getHost(rt)`
 * returns null is the window in which the session is necessarily idle.
 *
 * That is why the commands' null checks are uniform refusals rather than
 * partial-cleanup paths: they guard the entry points a caller can reach
 * before the map exists (activating a tool, editing an element from a panel),
 * and are unreachable from anything holding a session. A check here that
 * *skipped* work instead of refusing would be a silent custody leak in a
 * state that cannot occur — worse than a refusal, and misleading to read.
 *
 * ONE HOST PER RUNTIME. A runtime's owners, claimants, key bindings and
 * surface belong to the one map it is attached to, so a second host attaching
 * while the first is bound would evict the first map's owners silently. That
 * is made loud: attaching a different host over a bound one throws in DEV. A
 * StrictMode double-mount detaches before it re-attaches and never trips it;
 * re-attaching the same host is allowed. A second map gets a second runtime.
 */
import type { InteractionHost } from "./contract";
import type { RuntimeState } from "./state";

/**
 * Attach `host` to the runtime `rt`; returns the detach. One host per runtime: a second
 * attach while one is bound is a defect (in DEV it throws).
 */
export function attachHost(rt: RuntimeState, host: InteractionHost): () => void {
    if (import.meta.env.DEV && rt.host !== null && rt.host !== host) {
        throw new Error(
            "a second interaction host attached to a runtime while another is bound. Detach the first before binding another.",
        );
    }
    rt.host = host;
    return () => {
        if (rt.host === host) rt.host = null;
    };
}

/** The host `rt` is attached to, or `null`. */
export function getHost(rt: RuntimeState): InteractionHost | null {
    return rt.host;
}
