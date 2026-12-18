// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { isPlainObject, isString, isUndefined } from "lodash";

/** A saved code: its code, its modifiers and the operator's optional label. */
export interface HistoryEntry {
    id: string;
    sidc: string;
    modifiers: Record<string, string>;
    label?: string;
}

/** A stored entry a plugin can read back. */
export function isHistoryEntry(value: unknown): value is HistoryEntry {
    const entry = value as Partial<HistoryEntry> | null;
    return (
        isString(entry?.id) &&
        isString(entry.sidc) &&
        isPlainObject(entry.modifiers) &&
        (isUndefined(entry.label) || isString(entry.label))
    );
}
