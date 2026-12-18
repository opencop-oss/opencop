// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Flex, VStack } from "@chakra-ui/react";
import { PanelHeader, PanelSections } from "@opencop/ui";
import { useTranslation } from "react-i18next";
import { TileList } from "~/features/imagery/TileList";
import { TerrainPanel } from "~/features/terrain/TerrainPanel";
import { WeatherPanel } from "~/features/weather/WeatherPanel";
import { useOverlaySection } from "./use-overlay-section.hook";
import { useOverlaysActive } from "./use-overlays-active.hook";
import { usePanelHeights } from "~/features/mapbar/panel-sections.store";

/** The Overlays mapbar tab: imagery overlays, weather and terrain, each a resizable section. */
export function Overlays() {
    const { t } = useTranslation();
    const panelHeights = usePanelHeights("overlays");
    const active = useOverlaysActive();
    const suspendedNotice = active.terrain ? t("overlays.suspendedByTerrain") : undefined;

    const imagery = useOverlaySection({
        id: "imagery",
        title: t("overlays.sections.imagery"),
        searchPlaceholder: t("overlays.searchImagery"),
        active: active.imagery,
        notice: suspendedNotice,
        render: (search) => <TileList search={search} suspended={active.terrain} />,
    });
    const weather = useOverlaySection({
        id: "weather",
        title: t("overlays.sections.weather"),
        searchPlaceholder: t("overlays.searchWeather"),
        active: active.weather,
        notice: suspendedNotice,
        render: (search) => <WeatherPanel search={search} suspended={active.terrain} />,
    });
    const terrain = useOverlaySection({
        id: "terrain",
        title: t("overlays.sections.terrain"),
        active: active.terrain,
        render: () => <TerrainPanel />,
    });

    return (
        <VStack w="full" h="full" align="start" gap="1">
            <PanelHeader title={t("mapbar.overlays")} />
            <Flex direction="column" flex="1 1 0" minH="0px" w="full">
                <PanelSections sections={[imagery, weather, terrain]} {...panelHeights} />
            </Flex>
        </VStack>
    );
}
