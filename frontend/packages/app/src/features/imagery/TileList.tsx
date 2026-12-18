// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { ReactNode } from "react";
import { Text, VStack } from "@chakra-ui/react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { tileQueries, wmsCapabilitiesQueries } from "~/features/imagery/imagery.queries";
import type { MapTile, WmsTileConfig, WmtsTileConfig } from "@opencop/api";
import { NoResults, PanelLoading, SortableLayerList } from "@opencop/ui";
import { isKvpWmtsUrl } from "@opencop/layers";
import { isImageryOverlayCapable } from "./imagery.util";
import { isWeatherTile } from "~/features/weather/weather.util";
import { getTileKind } from "./tile-config.util";
import type { ImageryOverlayEntry } from "./imagery-overlay.store";
import { useImageryOverlayStore, useImageryOverlayActions } from "./imagery-overlay.store";
import { SortableImageryEntry } from "./SortableImageryEntry";
import { matchesSearch } from "@opencop/utils";
import { compact, differenceBy, keyBy } from "lodash";

function buildOverlayTooltip(
    tile: MapTile,
    kindLabel: string,
    hasHistory: string,
    noHistory: string,
): ReactNode {
    const isWmsCapable = tile.config.tile.kind === "WMS" || tile.config.tile.kind === "WMTS";
    return (
        <VStack align="start" gap="1" maxW="xs">
            <Text fontSize="xs" fontWeight="semibold">
                {tile.name}
            </Text>
            {tile.description && <Text fontSize="xs">{tile.description}</Text>}
            <Text fontSize="2xs" color="fg.muted">
                {kindLabel}
            </Text>
            <Text fontSize="xs" color={isWmsCapable ? "type.success" : "fg.subtle"}>
                {isWmsCapable ? hasHistory : noHistory}
            </Text>
        </VStack>
    );
}

interface WmsAwareSortableEntryProps {
    overlay: ImageryOverlayEntry;
    tile: MapTile;
    kindLabel: string;
    onOpacityChange: (v: number) => void;
    onVisibleChange: (v: boolean) => void;
    suspended: boolean;
}

function WmsAwareSortableEntry({
    overlay,
    tile,
    kindLabel,
    onOpacityChange,
    onVisibleChange,
    suspended,
}: WmsAwareSortableEntryProps) {
    const { t } = useTranslation();
    const { setOverlayTime } = useImageryOverlayActions();

    const tileUrl = tile.url ?? "";
    const isWms = tile.config.tile.kind === "WMS";
    const isWmts = tile.config.tile.kind === "WMTS";
    const isKvpWmts = isWmts && isKvpWmtsUrl(tileUrl);

    const wmsLayerName = isWms ? ((tile.config.tile as WmsTileConfig).layers[0] ?? "") : "";
    const kvpWmtsLayerName = isKvpWmts ? ((tile.config.tile as WmtsTileConfig).layer ?? "") : "";

    const [detailsOpen, setDetailsOpen] = useState(false);

    const { data: wmsCapabilities, isFetched: wmsFetched } = useQuery({
        ...wmsCapabilitiesQueries.timeDimension(tileUrl, wmsLayerName),
        enabled: isWms && !!tileUrl && !!wmsLayerName && (overlay.visible || detailsOpen),
    });

    const { data: kvpWmtsCapabilities, isFetched: kvpWmtsFetched } = useQuery({
        ...wmsCapabilitiesQueries.kvpWmtsTimeDimension(tileUrl, kvpWmtsLayerName),
        enabled: isKvpWmts && !!tileUrl && !!kvpWmtsLayerName && (overlay.visible || detailsOpen),
    });

    const capabilities = isWms ? wmsCapabilities : kvpWmtsCapabilities;
    const capsFetched = isWms ? wmsFetched : kvpWmtsFetched;
    const hasTimeControls = capsFetched && !!capabilities;

    // overlay.time === null is the "always latest" sentinel — the layer omits the TIME
    // parameter so the server returns its current data on every tile fetch. We only write
    // a date into the store when the user explicitly picks one. For display purposes we
    // fall back to capabilities.timeMax so the picker starts at the latest available date.
    const effectiveTime = overlay.time ?? capabilities?.timeMax.toISO() ?? null;

    const nameTooltip = buildOverlayTooltip(
        tile,
        kindLabel,
        t("imagery.overlay.hasHistory"),
        t("imagery.overlay.noHistory"),
    );

    return (
        <SortableImageryEntry
            id={overlay.id}
            name={tile.name}
            kindLabel={kindLabel}
            nameTooltip={nameTooltip}
            opacity={overlay.opacity}
            visible={overlay.visible}
            suspended={suspended}
            onOpacityChange={onOpacityChange}
            onVisibleChange={onVisibleChange}
            hasTimeControls={hasTimeControls}
            time={effectiveTime}
            timeMin={capabilities?.timeMin ?? null}
            timeMax={capabilities?.timeMax ?? null}
            step={capabilities?.step ?? null}
            onTimeChange={(ti) => setOverlayTime(overlay.id, ti)}
            detailsOpen={detailsOpen}
            onDetailsOpenChange={setDetailsOpen}
        />
    );
}

interface TileListProps {
    /** Filters the rows by name; reordering still acts on the full list. */
    search?: string;
    /** Locks the rows while terrain is drawn, since imagery can't drape on it. */
    suspended?: boolean;
}

/** The imagery overlay rows of the Overlays tab: eye, drag handle, opacity and WMS time. */
export function TileList({ search = "", suspended = false }: TileListProps) {
    const { t } = useTranslation();
    const { data: allTiles = [], isLoading } = useQuery(tileQueries.list());

    const overlays = useImageryOverlayStore((s) => s.overlays);
    const { toggleOverlay, setOverlayOpacity, setOverlayVisible, reorderOverlays } =
        useImageryOverlayActions();

    const overlayCandidates = useMemo(
        () =>
            allTiles.filter((tile) => {
                const kind = getTileKind(tile);
                return (
                    (kind === "RASTER" || kind === "WMS" || kind === "WMTS") &&
                    !isWeatherTile(tile) &&
                    isImageryOverlayCapable(tile)
                );
            }),
        [allTiles],
    );

    // The store keeps the dragged order so it survives this list unmounting. Dragged tiles hold
    // their slot; tiles the user never dragged follow in API order.
    const userOrder = useImageryOverlayStore((s) => s.listOrder);
    const orderedCandidates = useMemo(() => {
        const byId = keyBy(overlayCandidates, "id");
        const ordered = compact(userOrder.map((id) => byId[id]));
        return [...ordered, ...differenceBy(overlayCandidates, ordered, "id")];
    }, [overlayCandidates, userOrder]);

    const overlayById = useMemo(
        () =>
            new Map(
                overlays.flatMap((o) => {
                    const tile = allTiles.find((ti) => ti.id === o.id);
                    return tile ? [[o.id, { overlay: o, tile }] as const] : [];
                }),
            ),
        [overlays, allTiles],
    );

    if (isLoading) {
        return <PanelLoading />;
    }

    if (overlayCandidates.length === 0) {
        return (
            <VStack w="full" py="4" gap="1">
                <Text color="fg.muted" fontSize="sm">
                    {t("imagery.noTiles")}
                </Text>
                <Text color="fg.muted" fontSize="xs">
                    {t("imagery.contactAdmin")}
                </Text>
            </VStack>
        );
    }

    const candidateIds = orderedCandidates.map((t) => t.id);
    const shownCandidates = orderedCandidates.filter((tile) => matchesSearch(tile.name, search));

    return (
        <VStack w="full" align="stretch" gap="0" userSelect="none">
            <NoResults show={shownCandidates.length === 0} />
            <SortableLayerList ids={candidateIds} onReorder={reorderOverlays}>
                <VStack w="full" align="stretch" gap="0">
                    {shownCandidates.map((tile) => {
                        const kind = getTileKind(tile);
                        const kindLabel = t(`adminImagery.kinds.${kind.toLowerCase()}` as never);
                        const activeEntry = overlayById.get(tile.id);
                        const overlay: ImageryOverlayEntry = activeEntry?.overlay ?? {
                            id: tile.id,
                            opacity: 50,
                            time: null,
                            visible: false,
                        };

                        return (
                            <WmsAwareSortableEntry
                                key={tile.id}
                                overlay={overlay}
                                tile={tile}
                                kindLabel={kindLabel}
                                suspended={suspended}
                                onOpacityChange={(v) => {
                                    if (activeEntry) setOverlayOpacity(tile.id, v);
                                }}
                                onVisibleChange={(v) => {
                                    if (activeEntry) {
                                        setOverlayVisible(tile.id, v);
                                    } else if (v) {
                                        toggleOverlay(tile.id);
                                    }
                                }}
                            />
                        );
                    })}
                </VStack>
            </SortableLayerList>
        </VStack>
    );
}
