// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Box, Button, IconButton, Menu, Portal } from "@chakra-ui/react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { LuChevronDown } from "react-icons/lu";
import type { CoordFormat } from "@opencop/utils";
import { OcSelect } from "./OcSelect.tsx";

const FORMATS: CoordFormat[] = ["DD", "DMS", "DDM", "MGRS", "UTM"];
const FORMAT_ITEMS = FORMATS.map((f) => ({ value: f, label: f }));

export interface CoordFormatSelectProps {
    /** The selected format. */
    value: CoordFormat;
    onChange: (format: CoordFormat) => void;
    /**
     * `statusBar`: a compact icon button; `inline`: an outlined button beside an input; `compact`:
     * a `row`-size flushed select for dense panel rows; `panel`: a `panel`-size select for map-panel forms.
     */
    variant?: "statusBar" | "inline" | "compact" | "panel";
}

/** A menu for choosing a coordinate format (DD, DMS, DDM, MGRS, UTM). */
export function CoordFormatSelect({
    value: format,
    onChange: setFormat,
    variant = "statusBar",
}: CoordFormatSelectProps): ReactElement {
    const { t } = useTranslation();
    const isInline = variant === "inline";

    if (variant === "panel") {
        return (
            <Box w="20" flexShrink={0}>
                <OcSelect
                    size="panel"
                    variant="flushed"
                    items={FORMAT_ITEMS}
                    value={format}
                    onValueChange={(value) => {
                        const next = FORMATS.find((f) => f === value);
                        if (next) setFormat(next);
                    }}
                    triggerProps={{ "aria-label": t("ui:coordinates.format") }}
                    valueTextProps={{ fontFamily: "mono" }}
                />
            </Box>
        );
    }

    if (variant === "compact") {
        return (
            <Box w="16" flexShrink={0}>
                <OcSelect
                    size="row"
                    variant="flushed"
                    items={FORMAT_ITEMS}
                    value={format}
                    onValueChange={(value) => {
                        const next = FORMATS.find((f) => f === value);
                        if (next) setFormat(next);
                    }}
                    triggerProps={{ "aria-label": t("ui:coordinates.format") }}
                    valueTextProps={{ fontFamily: "mono" }}
                />
            </Box>
        );
    }

    if (isInline) {
        return (
            <Menu.Root>
                <Menu.Trigger asChild>
                    <Button
                        type="button"
                        variant="outline"
                        borderColor="border"
                        size="sm"
                        // Matches the input it sits beside: the row stretches it to that height.
                        h="auto"
                        minH="7"
                        minW="14"
                        px="2"
                        fontFamily="mono"
                        fontWeight="semibold"
                        justifyContent="space-between"
                    >
                        {format}
                        <LuChevronDown />
                    </Button>
                </Menu.Trigger>
                <Portal>
                    <Menu.Positioner>
                        <Menu.Content>
                            {FORMATS.map((f) => (
                                <Menu.Item
                                    key={f}
                                    value={f}
                                    onClick={() => setFormat(f)}
                                    fontFamily="mono"
                                    fontWeight={f === format ? "bold" : "normal"}
                                    color={f === format ? "active" : "fg"}
                                >
                                    {f}
                                </Menu.Item>
                            ))}
                        </Menu.Content>
                    </Menu.Positioner>
                </Portal>
            </Menu.Root>
        );
    }

    return (
        <Menu.Root>
            <Menu.Trigger asChild>
                <IconButton
                    active="iconHover"
                    aria-label={t("ui:coordinates.format")}
                    fontFamily="mono"
                    fontSize="2xs"
                    fontWeight="bold"
                    px="2"
                    minW="0"
                >
                    {format}
                </IconButton>
            </Menu.Trigger>
            <Portal>
                <Menu.Positioner>
                    <Menu.Content>
                        {FORMATS.map((f) => (
                            <Menu.Item
                                key={f}
                                value={f}
                                onClick={() => setFormat(f)}
                                fontWeight={f === format ? "bold" : "normal"}
                                color={f === format ? "active" : "fg"}
                            >
                                {f}
                            </Menu.Item>
                        ))}
                    </Menu.Content>
                </Menu.Positioner>
            </Portal>
        </Menu.Root>
    );
}
