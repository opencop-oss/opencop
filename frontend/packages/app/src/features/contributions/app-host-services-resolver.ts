// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { HostServicesResolver } from "@opencop/contributions";
import { ownerServices, type Host } from "@opencop/contributions/host";

/** Each owner's host services for `useHost()` on `host`: the same object its `ctx.host` is. */
export function hostServicesResolver(host: Host): HostServicesResolver {
    return ownerServices(host.registries.services);
}
