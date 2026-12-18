// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useBackgroundServices } from "./background-service-registry";

/**
 * Keeps every registered background service mounted while rendered: one registered
 * later mounts then, and one removed unmounts. Each renders inside its owner's
 * containment boundary, so one that throws unmounts alone.
 */
export function BackgroundServiceOutlet() {
    return useBackgroundServices().map(({ ownerId, service: { id, Component } }) => (
        <Component key={`${ownerId}/${id}`} />
    ));
}
