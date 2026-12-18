// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { HistoryTileView } from "@opencop/ui";
import { useCallback } from "react";
import type { HistoryEntry } from "../history.ts";
import { SIDC } from "../sidc.ts";
import { useMilStdEditor } from "./MilStdEditorContext.tsx";
import { useSidc } from "./SidcContext.tsx";

/** What a history entry is searched by: its label, or its code. */
export function historySearchText(entry: HistoryEntry): string {
    return entry.label ?? entry.sidc;
}

/**
 * How the history lists show and pick an entry: as a tile drawn by the plugin's preview and
 * disabled when its tool refuses the code; selected when it is the code being edited; picking
 * it makes its code, with its modifiers, the code being edited.
 */
export function useHistoryView(): {
    describe: (entry: HistoryEntry) => HistoryTileView | null;
    isSelected: (entry: HistoryEntry) => boolean;
    onPick: (entry: HistoryEntry) => void;
} {
    const { preview, refuse } = useMilStdEditor();
    const { sidc, setSidcWithModifiers } = useSidc();
    const current = sidc.toString();
    const onPick = useCallback(
        (entry: HistoryEntry) => {
            const picked = SIDC.tryFromString(entry.sidc);
            if (picked) setSidcWithModifiers(picked, entry.modifiers);
        },
        [setSidcWithModifiers],
    );
    return {
        // A saved entry its tool refuses cannot be placed; it can still be removed.
        describe: (entry) => {
            const code = SIDC.tryFromString(entry.sidc)?.toString();
            if (!code) return null;
            return {
                label: entry.label ?? code.slice(0, 8),
                thumbnailUrl: preview(code) ?? "",
                disabled: refuse(code) !== null,
            };
        },
        isSelected: (entry) => entry.sidc === current,
        onPick,
    };
}
