// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { ComponentType } from "react";

/**
 * A component the host keeps mounted while the map is shown, for as long as its
 * registration lives: a subscription, a listener, a notifier. It renders nothing visible
 * of its own; what it shows, it shows through its owner's host services, such as a toast. Its
 * lifetime is the map view's, not the app's.
 */
export interface BackgroundServiceContribution {
    /** Unique across owners; a second registration of a held id is refused. */
    readonly id: string;
    /**
     * Rendered with no props, inside the map view. The host contains it: a throw while rendering or in an effect unmounts
     * this service and is logged against its owner; other services keep running.
     */
    readonly Component: ComponentType;
}
