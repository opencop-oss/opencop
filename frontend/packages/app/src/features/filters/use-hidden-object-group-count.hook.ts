// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useObjectGroupsOf } from "@opencop/ingest";
import { useMemo } from "react";
import { useFilterPanelStore, type HiddenObjectGroup } from "./filter-panel.store";

/**
 * The Object Groups the user has hidden, as the map filter count counts active filters: the hidden
 * groups the sources still hold, which is what a person looking for missing objects needs to know.
 * `hidden` is every stored choice, so clearing them also forgets those of groups no longer held.
 */
export function useHiddenObjectGroupCount(): {
    count: number;
    hidden: readonly HiddenObjectGroup[];
} {
    const hidden = useFilterPanelStore((state) => state.hiddenObjectGroups);
    const sourceIds = useMemo(() => [...new Set(hidden.map(([sourceId]) => sourceId))], [hidden]);
    const held = useObjectGroupsOf(sourceIds);

    const count = hidden.filter(([sourceId, groupId]) =>
        held.get(sourceId)?.some((g) => g.id === groupId),
    ).length;
    return { count, hidden };
}
