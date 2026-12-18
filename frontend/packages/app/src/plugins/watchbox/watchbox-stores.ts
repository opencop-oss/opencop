// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { QueryClient } from "@tanstack/react-query";
import { createDetectionRecorder, type DetectionRecorder } from "./watchbox-detections.cache";
import { createWatchboxMuteStore, type WatchboxMuteStore } from "./watchbox-mute.store";
import { createWatchboxPanelStore, type WatchboxPanelStore } from "./watchbox-panel.store";
import { createSeenAlerts, type SeenAlerts } from "./watchbox.api";

/** The state one turn on of the `watchbox` feature makes, shared by what it registers. */
export interface WatchboxStores {
    readonly panel: WatchboxPanelStore;
    readonly mutes: WatchboxMuteStore;
    /** The alert deliveries already handled. */
    readonly seenAlerts: SeenAlerts;
    /** Writes live alerts into the detections cache on `queryClient`. */
    readonly detections: DetectionRecorder;
}

/** A fresh set of watchbox state, the detections recorded into `queryClient`'s cache. */
export function createWatchboxStores(queryClient: QueryClient): WatchboxStores {
    return {
        panel: createWatchboxPanelStore(),
        mutes: createWatchboxMuteStore(),
        seenAlerts: createSeenAlerts(),
        detections: createDetectionRecorder(queryClient),
    };
}
