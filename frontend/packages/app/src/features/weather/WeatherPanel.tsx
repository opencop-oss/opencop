// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Alert, Button, VStack } from "@chakra-ui/react";
import { NoResults, PanelHint, SortableLayerList } from "@opencop/ui";
import { useMemo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { LuCloudRainWind } from "react-icons/lu";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getWeatherOpacity, useWeatherStore } from "./weather.store";
import { isSupportedWeatherTile } from "./weather.util";
import { SortableWeatherEntry } from "./SortableWeatherEntry";
import { tileQueries } from "~/features/imagery/imagery.queries";
import { matchesSearch } from "@opencop/utils";
import { OverlayRow } from "~/features/overlays/OverlayRow";

interface WeatherTileToggleProps {
    id: string;
    label: string;
    opacityLabel: string;
    handle: ReactNode;
    suspended: boolean;
}

function WeatherTileToggle({ id, label, opacityLabel, handle, suspended }: WeatherTileToggleProps) {
    const layers = useWeatherStore((s) => s.layers);
    const checked = layers.find((l) => l.id === id)?.active ?? false;
    const opacity = getWeatherOpacity(layers, id);
    const toggleLayer = useWeatherStore((s) => s.toggleLayer);
    const setOpacity = useWeatherStore((s) => s.setOpacity);

    return (
        <OverlayRow
            name={label}
            icon={<LuCloudRainWind size={13} />}
            visible={checked}
            onVisibleChange={() => toggleLayer(id)}
            opacity={opacity}
            onOpacityChange={(nextOpacity) => setOpacity(id, nextOpacity)}
            opacityLabel={opacityLabel}
            suspended={suspended}
            handle={handle}
        />
    );
}

interface WeatherPanelProps {
    /** Filters the rows by name; reordering still acts on the full list. */
    search?: string;
    /** Locks the rows while terrain is drawn, since weather can't drape on it. */
    suspended?: boolean;
}

/** The weather overlay rows of the Overlays tab: eye, drag handle and opacity. */
export function WeatherPanel({ search = "", suspended = false }: WeatherPanelProps) {
    const { t } = useTranslation();
    const queryClient = useQueryClient();
    const layers = useWeatherStore((s) => s.layers);
    const reorderLayers = useWeatherStore((s) => s.reorderLayers);

    const {
        data: allTiles = [],
        isError,
        isLoading,
    } = useQuery({
        ...tileQueries.list(),
    });

    const weatherTiles = useMemo(() => allTiles.filter(isSupportedWeatherTile), [allTiles]);

    const layerIds = useMemo(() => layers.map((l) => l.id), [layers]);

    const opacityLabel = t("weather.opacity") as string;

    // Show tiles that exist, plus any active ones still in the store (e.g. during error state).
    const visibleTiles = useMemo(() => {
        if (isError) {
            const activeIds = new Set(layers.filter((l) => l.active).map((l) => l.id));
            return weatherTiles.length > 0
                ? weatherTiles
                : allTiles.filter((tile) => isSupportedWeatherTile(tile) && activeIds.has(tile.id));
        }
        return weatherTiles;
    }, [weatherTiles, allTiles, layers, isError]);

    // Render tiles in layers sequence (last in list = on top visually = highest z-index).
    const orderedVisibleTiles = useMemo(() => {
        return [...visibleTiles].sort((a, b) => {
            const ai = layerIds.indexOf(a.id);
            const bi = layerIds.indexOf(b.id);
            return (ai === -1 ? Infinity : ai) - (bi === -1 ? Infinity : bi);
        });
    }, [visibleTiles, layerIds]);

    const shownTiles = orderedVisibleTiles.filter((tile) => matchesSearch(tile.name, search));

    return (
        <VStack w="full" align="stretch" gap="0">
            <SortableLayerList ids={layerIds} onReorder={(ids) => reorderLayers(ids)}>
                <VStack w="full" align="stretch" gap="0">
                    {shownTiles.map((tile) => (
                        <SortableWeatherEntry key={tile.id} id={tile.id}>
                            {(handle) => (
                                <WeatherTileToggle
                                    id={tile.id}
                                    label={tile.name}
                                    opacityLabel={opacityLabel}
                                    handle={handle}
                                    suspended={suspended}
                                />
                            )}
                        </SortableWeatherEntry>
                    ))}
                </VStack>
            </SortableLayerList>
            <NoResults show={orderedVisibleTiles.length > 0 && shownTiles.length === 0} />
            {isError && (
                <Alert.Root status="error" size="sm" mt="1">
                    <Alert.Indicator />
                    <Alert.Content>
                        <Alert.Description>{t("weather.sourceLoadFailed")}</Alert.Description>
                    </Alert.Content>
                    <Button
                        size="xs"
                        variant="ghost"
                        flexShrink={0}
                        onClick={() =>
                            queryClient.invalidateQueries({
                                queryKey: tileQueries.lists(),
                            })
                        }
                    >
                        {t("weather.retry")}
                    </Button>
                </Alert.Root>
            )}
            {!isLoading && !isError && weatherTiles.length === 0 && (
                <PanelHint>{t("weather.noSourcesAvailable")}</PanelHint>
            )}
        </VStack>
    );
}
