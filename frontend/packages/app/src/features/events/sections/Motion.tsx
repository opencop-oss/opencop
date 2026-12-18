// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Text } from "@chakra-ui/react";
import { DetailTable, type DetailTableRow } from "@opencop/ui";
import { useTranslation } from "react-i18next";

export interface MotionProps {
    speed?: number | null;
    course?: number | null;
    heading?: number | null;
}

export function Motion({ speed, course, heading }: MotionProps) {
    const { t } = useTranslation();
    const notApplicable = t("events.notApplicable");
    const deg = t("events.degreesUnit");
    const format = (value: number | null | undefined, unit: string) =>
        value != null ? `${value.toFixed(2)}${unit}` : notApplicable;

    const rows: DetailTableRow[] = [
        {
            key: "speed",
            label: t("events.speed"),
            value: format(speed, ` ${t("events.metersPerSecondUnit")}`),
        },
        { key: "course", label: t("events.course"), value: format(course, deg) },
        { key: "heading", label: t("events.heading"), value: format(heading, deg) },
    ].map((row) => ({
        ...row,
        value: (
            <Text color="bg.contrast" textStyle="xs">
                {row.value}
            </Text>
        ),
    }));

    return <DetailTable rows={rows} dense />;
}
