// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useGeometrySubscription } from "@opencop/ingest";
import type { CircleGeometry, Element } from "@opencop/elements";
import { useTranslation } from "react-i18next";
import { useNumericInput } from "./use-numeric-input.hook.ts";
import { useUnitState } from "./use-unit-state.hook.ts";
import { Box, HStack, NumberInput } from "@chakra-ui/react";
import { useId } from "react";
import {
    OcSelect,
    PanelField,
    CoordinateInputField,
    useCoordinateInput,
    useDisplayPreferences,
} from "@opencop/ui";
import {
    formatDistance,
    fromMeters,
    toMeters,
    type DistanceUnit,
    type MeasurementSystem,
} from "@opencop/utils";

const UNIT_ITEMS: { label: string; value: DistanceUnit }[] = [
    { label: "m", value: "m" },
    { label: "km", value: "km" },
    { label: "mi", value: "mi" },
    { label: "ft", value: "ft" },
];

function getDefaultRadiusUnit(radiusMeters: number, system: MeasurementSystem): DistanceUnit {
    const unit = formatDistance(radiusMeters, system).unit;

    switch (unit) {
        case "km":
        case "mi":
        case "ft":
            return unit;
        default:
            return "m";
    }
}

// Round rather than floor: `m`/`km` do round-trip exactly (`setRadius` stores metres verbatim),
// but `ft`/`mi` take a conversion round-trip through turf's lossy `convertLength`
// (250 ft -> 76.19999756 m -> 249.99999999999997 ft), which would floor a whole unit off the
// value the user just typed.
const formatRadius = (v: number) => Math.round(v).toString();

/** `readOnly`: the operator may not change the geometry; values still show and can be copied. */
export function CircleInput({
    element,
    readOnly = false,
}: {
    element: Element<CircleGeometry>;
    readOnly?: boolean;
}) {
    const { t } = useTranslation();
    const { measurementSystem: system } = useDisplayPreferences();
    useGeometrySubscription(element);
    const lngLat = element.geometry.getLngLat(0);
    const geometryRadius = element.geometry.getRadius();
    const res = useCoordinateInput(lngLat, (v) => {
        element.geometry.setPos([v.lng, v.lat], 0);
    });
    const { error, ...inputProps } = res;
    const [unit, setUnit] = useUnitState<DistanceUnit>(
        `${element.key}:${system}`,
        getDefaultRadiusUnit(geometryRadius, system),
    );

    const radiusInputId = useId();
    const radiusInput = useNumericInput(
        fromMeters(geometryRadius, unit),
        (v) => element.geometry.setRadius(toMeters(v, unit)),
        formatRadius,
    );

    return (
        <>
            <CoordinateInputField
                inline
                size="panel"
                variant="flushed"
                label={t("shapes:coordinates.position")}
                error={error}
                showFormatSelector
                readOnly={readOnly}
                {...inputProps}
            />

            {/* One row: the radius and its unit share the control column. */}
            <PanelField
                controlWidth="wide"
                label={t("shapes:coordinates.radius")}
                inset={false}
                // A number and its unit: each names itself.
                field={false}
            >
                <HStack w="full" gap="1.5">
                    <NumberInput.Root
                        size="panel"
                        variant="flushed"
                        ids={{ input: radiusInputId }}
                        min={0}
                        readOnly={readOnly}
                        flex="1"
                        minW="0"
                        {...radiusInput}
                    >
                        {!readOnly && <NumberInput.Control />}
                        <NumberInput.Input aria-label={t("shapes:coordinates.radius")} />
                    </NumberInput.Root>
                    <Box w="20" flexShrink={0}>
                        <OcSelect
                            value={unit}
                            items={UNIT_ITEMS}
                            size="panel"
                            variant="flushed"
                            onValueChange={(v) => setUnit(v as DistanceUnit)}
                            triggerProps={{ "aria-label": t("shapes:coordinates.unit") }}
                        />
                    </Box>
                </HStack>
            </PanelField>
        </>
    );
}
