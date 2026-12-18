// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * The containment vocabulary the app's contribution code names: owners and origins. The
 * containment itself is the host's (`host.registries.containment`), handed to whoever
 * contains or reports; the mechanism and each contribution type's fallbacks live in
 * `@opencop/contributions/containment`.
 */
export {
    describeOrigin,
    nativeOwner,
    pluginOwner,
    type ContributionOrigin,
    type ContributionOwner,
    type OwnerKind,
} from "@opencop/contributions/containment";
