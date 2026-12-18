// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { render, screen, userEvent, server, http, HttpResponse, API_BASE, within } from "~/test";
import { beforeEach, describe, expect, it } from "vitest";
import type { MapTile, TileConfig } from "@opencop/api";
import { useSelectedTerrainStore } from "~/features/terrain/selected-terrain.store";
import { useWeatherStore } from "~/features/weather/weather.store";
import { useImageryOverlayStore } from "~/features/imagery/imagery-overlay.store";
import { usePanelSectionsStore } from "~/features/mapbar/panel-sections.store";
import { useMapStore } from "~/features/map/core/map.store";
import type { TerrainConfig } from "~/features/map/core/slices/terrain/terrain.slice";
import { Overlays } from "./Overlays";

const TILES_URL = `${API_BASE}/map/tiles`;

function makeTile(id: string, name: string, config: MapTile["config"]): MapTile {
    return {
        id,
        name,
        description: "",
        url: `https://example.com/${id}/{z}/{x}/{y}.png`,
        token: null,
        attribution: null,
        primary: false,
        enabled: true,
        accessScope: "GLOBAL",
        config,
    };
}

const basemap = (tile: TileConfig): MapTile["config"] => ({
    type: "BASEMAP",
    extension: null,
    tile,
});
const raster: TileConfig = { kind: "RASTER", tileSize: 256, minZoom: null, maxZoom: null };
const terrainMesh: TileConfig = {
    kind: "TERRAIN_MESH",
    encoding: "TERRARIUM",
    meshMaxError: 4,
    elevationUrl: undefined,
    decoderConfig: undefined,
    exaggeration: undefined,
    boundsPadding: undefined,
};

const TILES: MapTile[] = [
    makeTile("sat", "Satellite", basemap(raster)),
    makeTile("topo", "Topographic", basemap(raster)),
    makeTile("precip", "Precipitation", {
        type: "WEATHER",
        extension: {
            extensionType: "WEATHER",
            features: [{ feature: "PRECIPITATION", url: "https://example.com/precip" }],
        },
        tile: raster,
    }),
    makeTile("alps", "Alps", basemap(terrainMesh)),
    makeTile("rockies", "Rockies", basemap(terrainMesh)),
];

function section(name: string) {
    return screen.getByRole("region", { name });
}

beforeEach(() => {
    server.use(http.get(TILES_URL, () => HttpResponse.json(TILES)));
    useSelectedTerrainStore.getState().actions.reset();
    useWeatherStore.setState({ layers: [] });
    useImageryOverlayStore.setState({ overlays: [], listOrder: [] });
    usePanelSectionsStore.setState({ open: {} });
    useMapStore.setState({ terrainConfig: null });
});

describe("Overlays", () => {
    it("renders imagery, weather and terrain as sections with their rows", async () => {
        render(<Overlays />);

        await screen.findByRole("button", { name: "Show Satellite" });
        expect(within(section("Imagery")).getByText("Topographic")).toBeInTheDocument();
        expect(within(section("Weather")).getByText("Precipitation")).toBeInTheDocument();
        expect(
            within(section("Terrain")).getByRole("combobox", { name: "Terrain" }),
        ).toBeInTheDocument();
    });

    it("filters only its own section's rows and says when nothing matches", async () => {
        render(<Overlays />);
        await screen.findByRole("button", { name: "Show Satellite" });

        await userEvent.type(screen.getByRole("searchbox", { name: "Search imagery" }), "TOPO");

        const imagery = section("Imagery");
        expect(within(imagery).queryByText("Satellite")).toBeNull();
        expect(within(imagery).getByText("Topographic")).toBeInTheDocument();
        expect(within(section("Weather")).getByText("Precipitation")).toBeInTheDocument();

        await userEvent.type(screen.getByRole("searchbox", { name: "Search weather" }), "wind");
        expect(within(section("Weather")).getByText("No results")).toBeInTheDocument();
    });

    it("picks the terrain from a select and shows its settings below", async () => {
        render(<Overlays />);
        const terrain = await screen.findByRole("region", { name: "Terrain" });
        const select = await within(terrain).findByRole("combobox", { name: "Terrain" });
        expect(within(terrain).queryByRole("group", { name: /settings/ })).toBeNull();

        await userEvent.click(select);
        await userEvent.click(await screen.findByRole("option", { name: "Alps" }));
        expect(useSelectedTerrainStore.getState().terrainId).toBe("alps");
        expect(useSelectedTerrainStore.getState().textureId).toBe("sat");
        expect(within(terrain).getByRole("group", { name: "Alps settings" })).toBeVisible();

        await userEvent.click(select);
        await userEvent.click(await screen.findByRole("option", { name: "Rockies" }));
        expect(useSelectedTerrainStore.getState().terrainId).toBe("rockies");

        await userEvent.click(select);
        await userEvent.click(await screen.findByRole("option", { name: "Off" }));
        expect(useSelectedTerrainStore.getState().terrainId).toBeUndefined();
        expect(within(terrain).queryByRole("group", { name: /settings/ })).toBeNull();
    });

    it("remembers a collapsed section", async () => {
        render(<Overlays />);
        await screen.findByRole("button", { name: "Show Satellite" });

        await userEvent.click(
            within(section("Weather")).getAllByRole("button", { name: /weather/i })[0],
        );

        expect(usePanelSectionsStore.getState().open["overlays:weather"]).toBe(false);
        expect(screen.queryByText("Precipitation")).toBeNull();
    });

    it("pauses imagery and weather while a terrain mesh is drawn", async () => {
        useMapStore.setState({ terrainConfig: {} as TerrainConfig });
        render(<Overlays />);

        expect(await screen.findByRole("button", { name: "Show Satellite" })).toBeDisabled();
        expect(screen.getByRole("button", { name: "Show Precipitation" })).toBeDisabled();
        expect(
            within(section("Imagery")).getByText("Paused while terrain is on"),
        ).toBeInTheDocument();
        expect(
            within(section("Weather")).getByText("Paused while terrain is on"),
        ).toBeInTheDocument();
    });
});
