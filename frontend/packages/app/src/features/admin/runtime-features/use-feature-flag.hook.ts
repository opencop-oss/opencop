// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useQuery } from "@tanstack/react-query";
import { isRuntimeFeatureEnabled } from "~/features/admin/app-metadata-state";
import { appMetadataQueries } from "~/features/admin/app-metadata.queries";
import type { RuntimeFeatureId } from "./runtime-features.manifest";

/**
 * Whether a gate has resolved yet.
 *
 * `pending` exists because app metadata arrives asynchronously. Collapsing it into `false` makes a
 * cold load of an enabled deep link indistinguishable from a disabled flag, which is how a route
 * guard ends up bouncing a legitimately enabled page to `/map` before the answer arrives.
 */
export type FeatureGateStatus = "pending" | "enabled" | "disabled";

/**
 * Resolves a runtime feature — a declared frontend flag or a consumed backend feature — to
 * `pending | enabled | disabled`. Metadata resolves every runtime feature's audience for the
 * caller whichever side owns the name, so ownership only decides which array types the id, never
 * how the answer is obtained.
 *
 * The feature's audience is the whole access decision. There is deliberately **no** client-side
 * admin check: that existed only because the old flags lived in one admin's `localStorage` and had
 * no server-side audience to respect. Now the server resolves `features[].enabled` per the stored
 * audience — and it grants admins no bypass, so an admin outside the audience reads `false` here
 * exactly as any other user does.
 *
 * Role restrictions belong at the route (`ProtectedRoute roles={["ROLE_admin"]}`), not in this
 * hook. Keeping them here would make it impossible to express a flag that gates a feature for
 * ordinary users — which `rtsp` is.
 *
 * A settled query that does not list the name reads as `disabled`: an unregistered flag is off,
 * the safe default for an environment where nobody has run Sync. A query that has never resolved
 * and then errors is also `disabled` rather than `pending`, so a failing metadata endpoint denies
 * access instead of hanging.
 */
export function useFeatureStatus(id: RuntimeFeatureId | undefined): FeatureGateStatus {
    const { data, isPending } = useQuery(appMetadataQueries.detail());

    if (!id) return "disabled";
    if (isPending) return "pending";
    // Deliberately keyed on `data`, not `isError`. A query that resolved and is now failing a
    // background refetch reports `isError` while still holding last-known-good data — reading that
    // as denied would bounce an active user off an enabled route on one focus-triggered refetch.
    // Only a query with nothing to read from denies — nullish, because an errored query holds
    // `undefined` while an endpoint answering with a null body resolves to `null`.
    if (data == null) return "disabled";
    return isRuntimeFeatureEnabled(data.features, id) ? "enabled" : "disabled";
}

/**
 * Boolean form for call sites that render conditionally rather than redirect — hiding a card or a
 * menu entry while the answer is pending is invisible to the user, so they do not need the third
 * state. Anything that *navigates* must use {@link useFeatureStatus} instead.
 */
export function useFeatureEnabled(id: RuntimeFeatureId | undefined): boolean {
    return useFeatureStatus(id) === "enabled";
}
