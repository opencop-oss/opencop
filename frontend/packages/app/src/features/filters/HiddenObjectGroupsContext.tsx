// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useIngestContext } from "@opencop/ingest/provider";
import { createContext, use, useState, type PropsWithChildren } from "react";
import { HiddenObjectGroups } from "./HiddenObjectGroups";

const HiddenObjectGroupsContext = createContext<HiddenObjectGroups | null>(null);

/** Provides the one {@link HiddenObjectGroups} for the tree. Must be inside the ingest provider. */
export function HiddenObjectGroupsProvider({ children }: PropsWithChildren) {
    const { objectGroups } = useIngestContext();
    const [hidden] = useState(() => new HiddenObjectGroups(objectGroups));
    return <HiddenObjectGroupsContext value={hidden}>{children}</HiddenObjectGroupsContext>;
}

/** The provider's instance, or none outside it, where nothing is hidden. */
export function useHiddenObjectGroups(): HiddenObjectGroups | null {
    return use(HiddenObjectGroupsContext);
}
