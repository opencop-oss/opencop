// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useMemo } from "react";
import { useAppHost } from "~/features/contributions/HostContext";
import type { LayerExtension } from "@deck.gl/core";
import { ScatterplotLayer } from "@deck.gl/layers";
import { TerrainOutlineExtension } from "@opencop/layers";
import type { ControlPoint } from "@opencop/tools";
import { useRegisterLayers } from "./DeckLayerContext";
import { DECK_PRIORITY_EDIT_HANDLES } from "./deck-layer-priorities";
import { EDIT_HANDLE_STYLE } from "./extensions";
import { useTerrainState } from "./core/slices/terrain/terrain.hook";
import { useInteraction } from "./interaction-runtime/session/selectors";
import { sessionControlPoints } from "./scene-binding/session/session-render";

// Shared so every rebuild hands deck the same extension instance.
const HANDLE_TERRAIN_EXTENSIONS = [
    new TerrainOutlineExtension({ outline: false }),
] as LayerExtension[];

const NO_OFFSET = [0, 0] as const;

/**
 * The running session's edit handles: the control points of the same edit model
 * the drag loop hit-tests, so a handle is drawn exactly where it can be grabbed.
 * Over terrain they float at its height. The id changes with terrain because
 * deck.gl only initializes a layer's extensions when it creates the layer.
 */
export function EditHandlesLayer() {
    const session = useInteraction((s) => s.session);
    const rev = useInteraction((s) => s.rev);
    const terrain = useTerrainState((s) => !!s.terrainConfig);
    const { tools } = useAppHost().registries;

    const layers = useMemo(() => {
        const points = sessionControlPoints(session, tools.get);
        if (points.length === 0) return [];
        return [
            new ScatterplotLayer<ControlPoint, { terrainDrawMode?: "offset" }>({
                id: terrain ? "edit-handles-terrain" : "edit-handles",
                data: points,
                getPosition: (d) => d.position,
                getPixelOffset: (d) => d.pixelOffset ?? NO_OFFSET,
                pickable: false,
                ...(terrain
                    ? { extensions: HANDLE_TERRAIN_EXTENSIONS, terrainDrawMode: "offset" as const }
                    : null),
                ...EDIT_HANDLE_STYLE,
                updateTriggers: { getPosition: rev, getPixelOffset: rev },
            }),
        ];
    }, [session, rev, terrain, tools]);

    useRegisterLayers("edit-handles", layers, DECK_PRIORITY_EDIT_HANDLES);
    return null;
}
