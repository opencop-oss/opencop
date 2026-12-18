// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { ParseKeys } from "i18next";
import type { ComponentType, ReactElement } from "react";
import { AiFillNotification } from "react-icons/ai";
import { NotificationBadge } from "../notifications/DropNotification";
import { FaFilter, FaImages, FaLayerGroup } from "react-icons/fa6";
import { IoIosSettings } from "react-icons/io";
import { IoCameraSharp, IoListSharp } from "react-icons/io5";
import { Filters } from "../filters/Filters";
import { MapCapture } from "../mapcapture/MapCapture";
import { NotificationList } from "../notifications/NotificationList";
import { MapSettings } from "../settings/MapSettings";
import { Overlays } from "../overlays/Overlays";
import { EventsPanel } from "./EventsPanel";
import { EVENTS_PANEL_ID } from "../events/events-panel.const";
import { useOverlaysActive } from "../overlays/use-overlays-active.hook";
import { MapFilterPanel } from "../map-filter/MapFilterPanel";
import { MAP_FILTERS_PANEL_ID } from "../map-filter/map-filter.store";
import { LAYERS_AND_SOURCES_PANEL_ID } from "../filters/filter-panel.store";

export interface PanelDefinition {
    id: string;
    /** i18n key for the panel's label, resolved via t() at render time. */
    translationKey: ParseKeys;
    icon: ComponentType;
    content: ComponentType;
    /** Hook: whether the panel's content is currently on, shown as a dot on its tab. */
    useIsActive?: () => boolean;
    badge?: ReactElement;
    /** When true, the panel is registered and renderable but has no toolbar toggle button. */
    hidden?: boolean;
    /** The tool whose controls the panel holds: its content reads that tool's session. */
    toolId?: string;
}

/** The mapbar's own panels; `MAPBAR_PANEL_LAYOUT` orders them and places contributed ones. */
export const panels: PanelDefinition[] = [
    {
        id: "overlays",
        translationKey: "mapbar.overlays",
        icon: FaImages,
        content: Overlays,
        useIsActive: () => useOverlaysActive().any,
    },
    {
        id: "captures",
        translationKey: "mapbar.captures",
        icon: IoCameraSharp,
        content: MapCapture,
    },
    {
        id: EVENTS_PANEL_ID,
        translationKey: "mapbar.events",
        icon: IoListSharp,
        content: EventsPanel,
    },
    {
        id: MAP_FILTERS_PANEL_ID,
        translationKey: "mapbar.mapFilter",
        icon: FaFilter,
        content: MapFilterPanel,
    },
    {
        // Layer/data-source visibility, not predicate filtering — that lives in
        // the "map-filters" panel above, which keeps the funnel icon.
        id: LAYERS_AND_SOURCES_PANEL_ID,
        translationKey: "mapbar.layersAndSources",
        icon: FaLayerGroup,
        content: Filters,
    },
    {
        id: "notifications",
        translationKey: "mapbar.notifications",
        icon: AiFillNotification,
        content: NotificationList,
        badge: <NotificationBadge />,
    },
    {
        id: "settings",
        translationKey: "mapbar.settings",
        icon: IoIosSettings,
        content: MapSettings,
    },
];
