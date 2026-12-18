// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { DataSourceRoles, type MyDataSource } from "@opencop/api";
import { isOffered } from "~/features/filters/panel-exclusion.util";
import { isAccessModeIncompatibleByTransport } from "./data-source-access.policy";

/**
 * Whether the user can push events to `source`: the source accepts writes over a transport that
 * can carry them (only TCP can, but a stored UDP, RTSP or KAFKA connection may still hold `W` or
 * `RW` from before that rule) and they hold admin-or-higher on it. The backend's push endpoint
 * checks all of these. Whether the source can encode a particular event is the source's egress
 * mapper's call, and only known on push.
 */
export function canPushTo(
    source: Pick<MyDataSource, "access" | "role" | "transportType">,
): boolean {
    return (
        (source.access === "RW" || source.access === "W") &&
        !isAccessModeIncompatibleByTransport(source.transportType, source.access) &&
        (source.role === DataSourceRoles.OWNER || source.role === DataSourceRoles.ADMIN)
    );
}

/**
 * The data sources to offer as a push destination: those `canPushTo` accepts, less any the user
 * excluded (`excludedIds`). The exclusion is the user's own preference, not a backend rule, so it
 * is applied here and not inside `canPushTo`.
 */
export function getPushTargetSources(
    mySources: readonly MyDataSource[],
    excludedIds: ReadonlySet<string>,
): MyDataSource[] {
    return mySources.filter(
        (source) => canPushTo(source) && isOffered(excludedIds, source.serverId),
    );
}
