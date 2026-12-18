// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useSyncExternalStore } from "react";
import type { ToolDescriptor } from "@opencop/tools";
import { useAppHost } from "./HostContext";

export type { ToolDescriptor, ToolParams } from "@opencop/tools";

/** The tool registered under the stored `id` on the host, re-rendering when the tools change. */
export function useTool(id: string | null | undefined): ToolDescriptor | undefined {
    const { tools } = useAppHost().registries;
    return useSyncExternalStore(tools.subscribe, () => (id ? tools.get(id) : undefined));
}
