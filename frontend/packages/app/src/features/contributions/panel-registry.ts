// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useSyncExternalStore } from "react";
import type { PanelEntry } from "@opencop/contributions/host";
import { useAppHost } from "./HostContext";

export type { PanelEntry };

/** Every panel registered on the host, with its owner, contained; re-renders on a change. */
export function useContributedPanels(): readonly PanelEntry[] {
    const { panels } = useAppHost().registries;
    return useSyncExternalStore(panels.subscribe, panels.getEntries);
}
