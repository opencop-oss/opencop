// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useSyncExternalStore } from "react";
import type { PipelineEntry } from "@opencop/contributions/host";
import { useAppHost } from "./HostContext";

export type { PipelineEntry };

/** Every pipeline registration on the host, with its owner, contained; re-renders on a change. */
export function usePipelineEntries(): readonly PipelineEntry[] {
    const { pipelines } = useAppHost().registries;
    return useSyncExternalStore(pipelines.subscribe, pipelines.getEntries);
}
