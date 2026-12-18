// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useRastersSuspended } from "~/features/map/core/slices/terrain/terrain.hook";
import { useImageryOverlayStore } from "~/features/imagery/imagery-overlay.store";
import { useWeatherStore } from "~/features/weather/weather.store";

export interface OverlaysActive {
    /** A terrain mesh is drawn. Imagery and weather are then suspended: they cannot drape on it. */
    terrain: boolean;
    /** An imagery overlay is drawn on the map. */
    imagery: boolean;
    /** A weather layer is drawn on the map. */
    weather: boolean;
    /** Anything in the Overlays tab is drawn. */
    any: boolean;
}

/** What the Overlays tab currently draws on the map, honouring terrain's suspension of the rest. */
export function useOverlaysActive(): OverlaysActive {
    const terrain = useRastersSuspended();
    const imageryOn = useImageryOverlayStore((s) => s.overlays.some((o) => o.visible));
    const weatherOn = useWeatherStore((s) => s.layers.some((l) => l.active));
    const imagery = imageryOn && !terrain;
    const weather = weatherOn && !terrain;
    return { terrain, imagery, weather, any: terrain || imagery || weather };
}
