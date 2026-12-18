// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Text, VStack } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import type { MapTile } from "@opencop/api";
import { SELECTED_TILE_KEY } from "@opencop/api";
import {
    OcSelect,
    OcSwitch,
    PANEL_FIELD_INSET,
    PanelField,
    PanelHint,
    PanelLoading,
} from "@opencop/ui";
import { tileQueries } from "~/features/imagery/imagery.queries";
import { getTileKind } from "~/features/imagery/tile-config.util";
import { isWeatherTile } from "~/features/weather/weather.util";
import { useTerrainActions, useTerrainState } from "../map/core/slices/terrain/terrain.hook";
import { useSelectedTerrainActions, useSelectedTerrainState } from "./selected-terrain.store";

/** The select's value for "no terrain". */
const NO_TERRAIN = "__none__";

/**
 * The Terrain section of the Overlays tab: a select picks the active terrain (or none), and an
 * inspector below shows the active terrain's settings.
 */
export function TerrainPanel() {
    const { t } = useTranslation();
    const terrainId = useSelectedTerrainState((s) => s.terrainId);
    const { setTerrainId, setTextureId, reset: resetSelection } = useSelectedTerrainActions();

    const { data: tiles = [], isLoading } = useQuery(tileQueries.list());
    const terrainTiles = tiles.filter((tile) => getTileKind(tile) === "TERRAIN_MESH");
    const rasterTiles = tiles.filter(
        (tile) => getTileKind(tile) === "RASTER" && !isWeatherTile(tile),
    );
    const activeTerrain = terrainTiles.find((tile) => tile.id === terrainId);

    // Textures default to the current basemap when it is raster, else the first raster tile.
    const activate = (tile: MapTile) => {
        const imageryTileId = sessionStorage.getItem(SELECTED_TILE_KEY);
        const imageryTile = imageryTileId ? tiles.find((ti) => ti.id === imageryTileId) : null;
        const defaultTexture =
            imageryTile && getTileKind(imageryTile) === "RASTER" ? imageryTile : rasterTiles[0];
        setTerrainId(tile.id);
        if (defaultTexture) setTextureId(defaultTexture.id);
    };

    if (isLoading) {
        return <PanelLoading />;
    }

    if (terrainTiles.length === 0) {
        return <PanelHint>{t("terrain.noSources")}</PanelHint>;
    }

    return (
        <VStack w="full" align="stretch" gap="0.5">
            <PanelField label={t("terrain.terrain")} controlWidth="narrow">
                <OcSelect
                    size="row"
                    variant="flushed"
                    items={[
                        { value: NO_TERRAIN, label: t("terrain.off") },
                        ...terrainTiles.map((tile) => ({ value: tile.id, label: tile.name })),
                    ]}
                    value={activeTerrain?.id ?? NO_TERRAIN}
                    onValueChange={(value) => {
                        const tile = terrainTiles.find((ti) => ti.id === value);
                        if (tile) activate(tile);
                        else resetSelection();
                    }}
                    // Terrain needs a raster texture; without one it can only stay off.
                    disabled={!activeTerrain && rasterTiles.length === 0}
                />
            </PanelField>
            {rasterTiles.length === 0 && (
                <PanelHint py="0">{t("terrain.addRasterFirst")}</PanelHint>
            )}
            {activeTerrain && (
                <TerrainProperties terrain={activeTerrain} rasterTiles={rasterTiles} />
            )}
        </VStack>
    );
}

interface TerrainPropertiesProps {
    terrain: MapTile;
    rasterTiles: MapTile[];
}

/** The active terrain's settings: its texture and how features sit on the surface. */
function TerrainProperties({ terrain, rasterTiles }: TerrainPropertiesProps) {
    const { t } = useTranslation();
    const textureId = useSelectedTerrainState((s) => s.textureId);
    const { setTextureId } = useSelectedTerrainActions();
    const drapeEnabled = useTerrainState((s) => s.drape);
    const depthCompare = useTerrainState((s) => s.depthCompare);
    const { setDrape, setDepthCompare } = useTerrainActions();

    return (
        // A subtree of the Terrain field: the guide starts under its label, the controls stay
        // aligned with the field's control above.
        <VStack
            align="stretch"
            gap="0.5"
            ml={PANEL_FIELD_INSET}
            pl="3"
            pr="2"
            borderLeftWidth="1px"
            borderColor="border.muted/60"
            role="group"
            aria-label={t("terrain.settingsFor", { name: terrain.name })}
        >
            <PanelField inset={false} label={t("terrain.texture")} controlWidth="narrow">
                {rasterTiles.length === 0 ? (
                    <Text color="fg.muted" fontSize="xs">
                        {t("terrain.noRasterTiles")}
                    </Text>
                ) : (
                    <OcSelect
                        size="row"
                        variant="flushed"
                        items={rasterTiles.map((tile) => ({
                            value: tile.id,
                            label: tile.name,
                        }))}
                        value={textureId ?? ""}
                        onValueChange={setTextureId}
                    />
                )}
            </PanelField>
            <PanelField
                inset={false}
                label={t("terrain.depthCompare")}
                info={t("terrain.depthCompareInfo")}
            >
                <OcSwitch
                    label={t("terrain.depthCompare")}
                    checked={depthCompare === "always"}
                    onCheckedChange={(checked) => setDepthCompare(checked ? "always" : "lessequal")}
                    variant="row"
                />
            </PanelField>
            <PanelField inset={false} label={t("terrain.drape")} info={t("terrain.drapeInfo")}>
                <OcSwitch
                    label={t("terrain.drape")}
                    checked={drapeEnabled}
                    onCheckedChange={setDrape}
                    variant="row"
                />
            </PanelField>
        </VStack>
    );
}
