// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useRef, useState } from "react";
import {
    FilterRulesBuilder,
    PanelField,
    PanelHeader,
    type FilterRulesBuilderHandle,
    type FilterDraft,
    type FilterField,
} from "@opencop/ui";
import { Button, Field, Input, VStack, HStack } from "@chakra-ui/react";
import { useMapFilterStore, type MapFilter } from "./map-filter.store";
import { canCompilePath } from "./compiled-filter.model";
import { useTranslation } from "react-i18next";

const MIN_FILTER_NAME_LENGTH = 3;
const MAX_FILTER_NAME_LENGTH = 64;

export type MapFilterBuilderProps = {
    defaultValue: FilterDraft;
    /** The saved filter being edited; absent when creating one. */
    original?: MapFilter;
    onSave: (filter: MapFilter) => void;
    onBack: () => void;
};

/** A map filter offers only the fields whose property the map can evaluate. */
const offerCompilable = (field: FilterField) => canCompilePath(field.path);

type MapFilterError = "name-too-long" | "name-too-short" | "name-already-exists";

const messageKey = {
    "name-too-long": "filter.errors.name-too-long",
    "name-too-short": "filter.errors.name-too-short",
    "name-already-exists": "filter.errors.name-already-exists",
} as const satisfies Record<MapFilterError, string>;

export function MapFilterBuilder({
    defaultValue,
    original,
    onSave,
    onBack,
}: MapFilterBuilderProps) {
    const { t } = useTranslation();
    const handleRef = useRef<FilterRulesBuilderHandle>(null);
    const [name, setName] = useState(original?.name ?? "");
    const [error, setError] = useState<MapFilterError | null>(null);
    const [isUnsavable, setIsUnsavable] = useState(false);
    const filters = useMapFilterStore((s) => s.filters);

    const handleSave = () => {
        const res = handleRef.current?.attempt();
        if (!res?.ok) return;
        const trimmed = name.trim();
        if (trimmed.length > MAX_FILTER_NAME_LENGTH) return setError("name-too-long");
        if (trimmed.length < MIN_FILTER_NAME_LENGTH) return setError("name-too-short");
        if (filters.some((f) => f.name === trimmed && f.name !== original?.name))
            return setError("name-already-exists");
        onSave({ ...res.result, name: trimmed });
    };

    return (
        <VStack w="full" h="full" gap="2">
            <PanelHeader
                title={original ? t("filter.editFilter") : t("filter.createFilter")}
                back={{ label: t("common:back"), onClick: onBack }}
            />
            {/* Lines the form up with the header's title text. */}
            <VStack w="full" flex="1" minH="0" gap="2" px="1.5">
                <Field.Root invalid={!!error}>
                    <PanelField
                        controlWidth="wide"
                        label={t("filter.name")}
                        inset={false}
                        hint={<Field.ErrorText>{error && t(messageKey[error])}</Field.ErrorText>}
                    >
                        <Input
                            size="panel"
                            variant="flushed"
                            w="full"
                            value={name}
                            autoFocus
                            onChange={(e) => setName(e.target.value)}
                            placeholder={t("filter.namePlaceholder")}
                        />
                    </PanelField>
                </Field.Root>
                <FilterRulesBuilder
                    defaultValue={defaultValue}
                    ref={handleRef}
                    offerField={offerCompilable}
                    allowCustomFields={false}
                    onValidityChange={setIsUnsavable}
                />
                <HStack w="full" justify="end">
                    <Button
                        size="panel"
                        variant="solid"
                        colorPalette="brand"
                        onClick={handleSave}
                        disabled={isUnsavable}
                    >
                        {t("common:save")}
                    </Button>
                </HStack>
            </VStack>
        </VStack>
    );
}
