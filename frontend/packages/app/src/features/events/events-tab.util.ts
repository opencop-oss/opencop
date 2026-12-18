// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/** The event detail's tabs, in display order. */
const EVENTS_TABS = ["information", "media", "remarks", "history"] as const;

export type EventsTab = (typeof EVENTS_TABS)[number];

export function isEventsTab(value: string): value is EventsTab {
    return (EVENTS_TABS as readonly string[]).includes(value);
}
