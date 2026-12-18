// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { PanelSection } from "@opencop/ui";
import type { ReactNode } from "react";
import { matchesSearch } from "@opencop/utils";

/** One setting row: its name, which search matches, and the row, rendered with that name. */
export interface SettingRow {
    id: string;
    label: string;
    render: (label: string) => ReactNode;
}

/** A settings section described as data, so search can tell which rows (and sections) match. */
export interface SettingsSection extends Omit<PanelSection, "children"> {
    /** Shown above the rows while the section has any. */
    intro?: ReactNode;
    rows: SettingRow[];
}

/**
 * Narrows sections to the rows whose label contains `query`, case-insensitively. A section whose
 * title matches keeps all its rows; a section left with no rows is dropped.
 */
export function filterSettings(sections: SettingsSection[], query: string): SettingsSection[] {
    if (!query.trim()) return sections;
    const matches = (text: string) => matchesSearch(text, query);
    return sections
        .map((section) =>
            matches(section.title)
                ? section
                : { ...section, rows: section.rows.filter((row) => matches(row.label)) },
        )
        .filter((section) => section.rows.length > 0);
}
