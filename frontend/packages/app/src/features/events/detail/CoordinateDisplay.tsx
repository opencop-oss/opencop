// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Box, HStack, Text } from "@chakra-ui/react";
import { CopyButton, DetailTable, type DetailTableRow, CoordFormatSelect } from "@opencop/ui";
import { useTranslation } from "react-i18next";
import { useCoordFormat } from "~/features/coordinates/CoordFormatContext";
import { formatCoord } from "@opencop/utils";

export interface CoordinateDisplayProps {
    lat: number;
    lng: number;
    label?: string;
}

export function CoordinateDisplay({ lat, lng, label }: CoordinateDisplayProps) {
    const { t } = useTranslation();
    const { format, setFormat } = useCoordFormat();

    const formattedCoords = formatCoord(lat, lng, format);

    const rows: DetailTableRow[] = [
        {
            key: "position",
            label: label ?? t("events.fieldPosition"),
            value: (
                <HStack gap="1">
                    <Text color="bg.contrast" textStyle="xs">
                        {formattedCoords}
                    </Text>
                    <CopyButton value={formattedCoords} inline />
                    <Box ms="auto">
                        <CoordFormatSelect value={format} onChange={setFormat} variant="compact" />
                    </Box>
                </HStack>
            ),
        },
    ];

    return <DetailTable rows={rows} dense />;
}
