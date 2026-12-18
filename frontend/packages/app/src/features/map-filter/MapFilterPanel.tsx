// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Button, Center, Text, VStack } from "@chakra-ui/react";
import { useMapFilterStore, type MapFilter } from "./map-filter.store";
import { FilterCard } from "./FilterCard";
import { useEffect, useRef, useState } from "react";
import { FaPlus } from "react-icons/fa";
import { useTranslation } from "react-i18next";
import { MapFilterBuilder } from "./MapFilterBuilder";
import {
    NoResults,
    PanelHeader,
    defaultPredicateDraft,
    draftFromFilter,
    useFilterFields,
    type FilterDraft,
} from "@opencop/ui";
import { matchesSearch } from "@opencop/utils";

export function MapFilterPanel() {
    const { t } = useTranslation();
    const filters = useMapFilterStore((s) => s.filters);
    const { addFilter, replaceFilter, activateFilter, deactivateFilter, removeFilter } =
        useMapFilterStore((s) => s.actions);
    const { fields } = useFilterFields();
    const [editing, setEditing] = useState<{ draft: FilterDraft; original?: MapFilter } | null>(
        null,
    );
    const [search, setSearch] = useState("");
    const visibleFilters = filters.filter((filter) => matchesSearch(filter.name, search));

    // Leaving the builder unmounts the control that opened it, so focus would fall to <body>.
    const panelRef = useRef<HTMLDivElement>(null);
    const wasEditingRef = useRef(false);
    useEffect(() => {
        const leftEditing = wasEditingRef.current && editing === null;
        wasEditingRef.current = editing !== null;
        if (leftEditing) panelRef.current?.focus();
    }, [editing]);

    return (
        <VStack ref={panelRef} tabIndex={-1} outline="none" w="full" h="full" minH="0" gap="2">
            {editing ? (
                <MapFilterBuilder
                    defaultValue={editing.draft}
                    original={editing.original}
                    onSave={(filter: MapFilter) => {
                        setEditing(null);
                        if (editing.original) replaceFilter(editing.original.name, filter);
                        else addFilter(filter);
                    }}
                    onBack={() => setEditing(null)}
                />
            ) : (
                <>
                    <PanelHeader
                        title={t("mapbar.mapFilter")}
                        search={{
                            value: search,
                            onChange: setSearch,
                            placeholder: t("filter.searchPlaceholder"),
                        }}
                        searchActions={
                            <Button
                                variant="panelText"
                                size="panelText"
                                onClick={() =>
                                    setEditing({
                                        draft: {
                                            combinator: "ALL",
                                            predicates: [
                                                defaultPredicateDraft({ operator: "EQUALS" }),
                                            ],
                                        },
                                    })
                                }
                            >
                                <FaPlus />
                                {t("filter.createFilter")}
                            </Button>
                        }
                    />
                    {filters.length === 0 ? (
                        <Center w="full" h="full">
                            <Text fontSize="xs" color="fg.muted">
                                {t("filter.noFilters")}
                            </Text>
                        </Center>
                    ) : (
                        <>
                            <NoResults show={visibleFilters.length === 0} />
                            <VStack w="full" flex="1" minH="0" overflowY="auto" gap="0">
                                {visibleFilters.map((filter) => (
                                    <FilterCard
                                        key={filter.name}
                                        filter={filter}
                                        activate={() => activateFilter(filter.name)}
                                        deactivate={() => deactivateFilter(filter.name)}
                                        edit={() =>
                                            setEditing({
                                                // No `fieldFor`: the map can't evaluate a custom field, so an
                                                // unclaimed predicate stays a raw row that saves verbatim.
                                                draft: draftFromFilter(filter, fields),
                                                original: filter,
                                            })
                                        }
                                        remove={() => removeFilter(filter.name)}
                                    />
                                ))}
                            </VStack>
                        </>
                    )}
                </>
            )}
        </VStack>
    );
}
