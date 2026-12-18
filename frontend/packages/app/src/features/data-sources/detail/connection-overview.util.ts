// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { MAP_VISIBILITY_ROW_KEY } from "~/features/drawers/map-visibility.const";

/** Keys of the overview rows that `ConnectionOverview` turns into inputs while editing. */
export const OVERVIEW_EDIT_KEYS = {
    name: "name",
    access: "accessMode",
    mapper: "mapper",
    egressMapper: "egressMapper",
    defaultVisible: MAP_VISIBILITY_ROW_KEY,
} as const;

/** Key of the overview row naming how a connection frames its stream. */
export const FRAMING_ROW_KEY = "framing";

/** The sections a connection's overview is grouped into, in order; each lays its rows three to a line. */
export const OVERVIEW_GROUPS = [
    { key: "connection", titleKey: "dataSources.overviewConnection" },
    { key: "configuration", titleKey: "dataSources.overviewConfiguration" },
    { key: "activity", titleKey: "dataSources.overviewActivity" },
] as const;

export type OverviewGroupKey = (typeof OVERVIEW_GROUPS)[number]["key"];

const CONFIGURATION_KEYS: ReadonlySet<string> = new Set([
    OVERVIEW_EDIT_KEYS.access,
    OVERVIEW_EDIT_KEYS.mapper,
    OVERVIEW_EDIT_KEYS.egressMapper,
    OVERVIEW_EDIT_KEYS.defaultVisible,
    FRAMING_ROW_KEY,
]);

const ACTIVITY_KEYS: ReadonlySet<string> = new Set([
    "createdAt",
    "createdBy",
    "updatedAt",
    "updatedBy",
    "lastEventAt",
]);

/**
 * The section an overview row belongs in. A linked resource row (`<type>:<id>`) is configuration;
 * any row not named here is about the connection itself.
 */
export function overviewGroup(rowKey: string): OverviewGroupKey {
    if (CONFIGURATION_KEYS.has(rowKey) || rowKey.includes(":")) return "configuration";
    if (ACTIVITY_KEYS.has(rowKey)) return "activity";
    return "connection";
}
