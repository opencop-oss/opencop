// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Fragment, useMemo, useState } from "react";
import { Button, Flex, NumberInput, Text, VStack } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
    OcSelect,
    OcSlider,
    OcSwatch,
    OcSwitch,
    PanelField,
    PanelHeader,
    PanelHint,
    PanelSections,
} from "@opencop/ui";
import { useMapSettingsStore, type AngleUnit } from "../map/map-settings.store";
import { useTextSettings } from "~/features/contributions/element-mapper-registry";
import { useMetricRows } from "./Metrics";
import { filterSettings, type SettingsSection } from "./settings-search.util";
import { TextZoomThresholdControl } from "./TextZoomThresholdControl";
import { usePanelHeights, usePanelSections } from "~/features/mapbar/panel-sections.store";
import type { AngleOrientation } from "@opencop/utils";

const ANGLE_UNITS: AngleUnit[] = ["degrees", "mils", "both"];
const ANGLE_ORIENTATIONS: AngleOrientation[] = ["ccw", "cw"];

/** Narrows a select's string value to one of `options`, or nothing for a value outside them. */
function pick<T extends string>(options: readonly T[], value: string): T | undefined {
    return options.find((option) => option === value);
}

export function MapSettings() {
    const { t } = useTranslation();
    const settings = useMapSettingsStore((s) => s);
    const textSettings = useTextSettings();
    const textTypes = useMemo(() => textSettings.map(({ type }) => type), [textSettings]);
    const metricRows = useMetricRows();
    const [search, setSearch] = useState("");
    const searching = search.trim() !== "";
    const store = useMapSettingsStore.getState;
    const panelSections = usePanelSections("settings");
    const panelHeights = usePanelHeights("settings");
    const angleUnitLabels = useMemo<Record<AngleUnit, string>>(
        () => ({
            degrees: t("mapSettings.angleUnits.degrees"),
            mils: t("mapSettings.angleUnits.mils"),
            both: t("mapSettings.angleUnits.both"),
        }),
        [t],
    );

    const angleOrientationLabels = useMemo<Record<AngleOrientation, string>>(
        () => ({
            ccw: t("mapSettings.angleOrientations.ccw"),
            cw: t("mapSettings.angleOrientations.cw"),
        }),
        [t],
    );

    // Open sections persist; a search shows every match without touching them.
    const sectionState = (id: string) =>
        searching
            ? { id, open: true }
            : {
                  id,
                  open: panelSections.isOpen(id, false),
                  onOpenChange: (open: boolean) => panelSections.setOpen(id, open),
              };

    const sections: SettingsSection[] = [
        {
            ...sectionState("general"),
            title: t("common:general"),
            rows: [
                {
                    id: "outline-color",
                    label: t("mapSettings.outlineColor"),
                    render: (label) => (
                        <PanelField label={label} field={false}>
                            <OcSwatch
                                alpha={false}
                                label={label}
                                value={settings.outlineColor}
                                onChange={(v) => store().setOutlineColor(v)}
                                compact
                                rootProps={{ w: "36" }}
                            />
                        </PanelField>
                    ),
                },
                {
                    id: "symbol-size",
                    label: t("mapSettings.symbolSize"),
                    render: (label) => (
                        <PanelField
                            label={label}
                            layout="stacked"
                            labelEnd={
                                <Text fontFamily="mono" fontSize="xs">
                                    {`${settings.symbolSize.toFixed(2)}px`}
                                </Text>
                            }
                        >
                            <OcSlider
                                ariaLabel={label}
                                min={5}
                                max={50}
                                step={0.1}
                                value={settings.symbolSize}
                                onChange={(v) => store().setSymbolSize(v)}
                                rootProps={{ h: "6" }}
                            />
                        </PanelField>
                    ),
                },
            ],
        },
        {
            ...sectionState("text"),
            title: t("mapSettings.text"),
            rows: [
                {
                    id: "text-size",
                    label: t("mapSettings.size"),
                    render: (label) => (
                        <PanelField label={label}>
                            <NumberInput.Root
                                size="row"
                                variant="flushed"
                                defaultValue={settings.textSize.toString()}
                                min={5}
                                max={50}
                                onValueChange={(e) => {
                                    if (
                                        !isNaN(e.valueAsNumber) &&
                                        e.valueAsNumber >= 5 &&
                                        e.valueAsNumber <= 50
                                    )
                                        store().setTextSize(e.valueAsNumber);
                                }}
                            >
                                <NumberInput.Input />
                            </NumberInput.Root>
                        </PanelField>
                    ),
                },
                {
                    id: "angle-unit",
                    label: t("mapSettings.angleUnit"),
                    render: (label) => (
                        <PanelField label={label} controlWidth="narrow">
                            <OcSelect
                                size="row"
                                variant="flushed"
                                items={ANGLE_UNITS.map((value) => ({
                                    value,
                                    label: angleUnitLabels[value],
                                }))}
                                value={settings.angleUnit}
                                onValueChange={(value) => {
                                    const unit = pick(ANGLE_UNITS, value);
                                    if (unit) store().setAngleUnit(unit);
                                }}
                            />
                        </PanelField>
                    ),
                },
                {
                    id: "angle-orientation",
                    label: t("mapSettings.angleOrientation"),
                    render: (label) => (
                        <PanelField label={label} controlWidth="narrow">
                            <OcSelect
                                size="row"
                                variant="flushed"
                                items={ANGLE_ORIENTATIONS.map((value) => ({
                                    value,
                                    label: angleOrientationLabels[value],
                                }))}
                                value={settings.angleOrientation}
                                onValueChange={(value) => {
                                    const orientation = pick(ANGLE_ORIENTATIONS, value);
                                    if (orientation) store().setAngleOrientation(orientation);
                                }}
                            />
                        </PanelField>
                    ),
                },
                {
                    id: "text-zoom-threshold",
                    label: t("mapSettings.textZoomThreshold"),
                    render: (label) => <TextZoomThresholdControl label={label} />,
                },
            ],
        },
        {
            ...sectionState("text-visibility"),
            title: t("mapSettings.visibility"),
            actions: (
                <>
                    <Button
                        variant="panelText"
                        size="panelText"
                        onClick={() => store().setAllTextEnabled(true, textTypes)}
                    >
                        {t("mapSettings.showAll")}
                    </Button>
                    <Button
                        variant="panelText"
                        size="panelText"
                        onClick={() => store().setAllTextEnabled(false, textTypes)}
                    >
                        {t("mapSettings.hideAll")}
                    </Button>
                </>
            ),
            rows: textSettings.map(({ type, labelKey }) => ({
                id: type,
                label: t(labelKey as never),
                render: (label) => (
                    <PanelField label={label}>
                        <OcSwitch
                            label={label}
                            checked={settings.textEnabled[type] ?? true}
                            onCheckedChange={(v) => store().setTextEnabled(v, type)}
                            variant="row"
                        />
                    </PanelField>
                ),
            })),
        },
        {
            ...sectionState("metrics"),
            title: t("common:metrics"),
            intro: (
                <PanelHint pl="9" pr="2" pt="0">
                    {t("mapSettings.metricsDescription")}
                </PanelHint>
            ),
            rows: metricRows,
        },
    ];
    const shown = filterSettings(sections, search);

    return (
        <VStack w="full" h="full" minH="0" align="stretch" gap="2">
            <PanelHeader
                title={t("mapbar.settings")}
                search={{
                    value: search,
                    onChange: setSearch,
                    placeholder: t("mapSettings.searchPlaceholder"),
                }}
            />
            <Flex direction="column" flex="1 1 0" minH="0" w="full">
                {shown.length === 0 ? (
                    <PanelHint>{t("mapSettings.noMatches")}</PanelHint>
                ) : (
                    <PanelSections
                        // Search reshapes the sections, so it neither reads nor overwrites the saved heights.
                        {...(searching ? {} : panelHeights)}
                        sections={shown.map(({ intro, rows, ...section }) => ({
                            ...section,
                            children: rows.length > 0 && (
                                <>
                                    {intro}
                                    {rows.map((row) => (
                                        <Fragment key={row.id}>{row.render(row.label)}</Fragment>
                                    ))}
                                </>
                            ),
                        }))}
                    />
                )}
            </Flex>
        </VStack>
    );
}
