// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useSyncExternalStore } from "react";
import type { BackgroundServiceEntry } from "@opencop/contributions/host";
import { useAppHost } from "./HostContext";

export type { BackgroundServiceEntry };

/** Every background service on the host, with its `Component` contained; re-renders on a change. */
export function useBackgroundServices(): readonly BackgroundServiceEntry[] {
    const { backgroundServices } = useAppHost().registries;
    return useSyncExternalStore(backgroundServices.subscribe, backgroundServices.getEntries);
}
