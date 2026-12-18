// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useSyncExternalStore } from "react";
import type { Element } from "@opencop/elements";
import type { ElementTypeHostEntry, Host } from "@opencop/contributions/host";
import { useAppHost } from "./HostContext";

/**
 * Whether `element`'s type is registered on `host`: the one test for whether its type's owner's
 * code (a details contribution, a menu item, a mapper's preview, a tool) may receive it. Ingest
 * never builds an element of an unregistered type, but an owner that goes after start-up leaves
 * its elements in the store until the next page load.
 */
export function ownsElement(host: Host, element: Element): boolean {
    return host.registries.elementTypes.owns(element);
}

/** Every element-type registration on the host, re-rendering when one is added or removed. */
export function useElementTypeEntries(): readonly ElementTypeHostEntry[] {
    const { elementTypes } = useAppHost().registries;
    return useSyncExternalStore(elementTypes.subscribe, elementTypes.getEntries);
}
