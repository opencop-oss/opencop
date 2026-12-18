// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Flex, Text } from "@chakra-ui/react";
import { getElementKey } from "@opencop/elements";
import type { MyDataSource, MyLayerInfo } from "@opencop/api";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { dataSourceQueries } from "~/features/data-sources/data-sources.queries";
import { layerQueries } from "~/features/layers/layers.queries";
import { getSelectionContainer } from "~/features/selection/selection-access.util";
import { useMapManager } from "~/features/map/MapManagerContext";
import { useViewActions } from "~/features/map/core/slices/view/view.hook";
import { SearchHighlight, VirtualList } from "@opencop/ui";
import { EventListItem } from "./EventListItem";
import { focusElementFromList, selectFromList } from "./events-navigation.store";
import { MIN_QUERY_LENGTH, type SearchResult } from "./event-search.util";

// One PanelCard line.
const RESULT_ROW_HEIGHT = 24;
const RESULT_ROW_GAP = 0;
const MAX_REASON_FIELDS = 3;

const EMPTY_LAYERS: readonly MyLayerInfo[] = [];
const EMPTY_DATA_SOURCES: readonly MyDataSource[] = [];

interface Props {
    results: SearchResult[];
    hasQuery: boolean;
    query: string;
}

export function EventSearchResults({ results, hasQuery, query }: Props) {
    const { t } = useTranslation();
    const mapManager = useMapManager();
    const viewActions = useViewActions();
    // Names the row's source; the row falls back to the source id while these load.
    const { data: myLayers = EMPTY_LAYERS } = useQuery(layerQueries.myList());
    const { data: myDataSources = EMPTY_DATA_SOURCES } = useQuery(dataSourceQueries.myList());

    /** Why a result matched, for the row's tooltip: the first few fields, then how many more. */
    const matchReason = (fields: SearchResult["matchedFields"]): string | undefined => {
        if (fields.length === 0) return undefined;
        const shown = fields.slice(0, MAX_REASON_FIELDS).map((f) => `${f.label}: ${f.value}`);
        const hidden = fields.length - shown.length;
        if (hidden > 0) shown.push(t("events.moreItems", { count: hidden }));
        return shown.join(" · ");
    };
    const resultCountMessage = hasQuery
        ? t("events.searchResultCount", { count: results.length })
        : "";

    if (!hasQuery) {
        const isTooShort = query.trim().length > 0 && query.trim().length < MIN_QUERY_LENGTH;
        return (
            <>
                <Text fontSize="xs" color="fg.muted" aria-live="polite">
                    {resultCountMessage}
                </Text>
                <Flex flex="1" align="center" justify="center" px="4">
                    <Text color="fg.muted" textAlign="center" maxW="sm" aria-live="polite">
                        {t(isTooShort ? "events.searchQueryTooShort" : "events.emptySearchPrompt")}
                    </Text>
                </Flex>
            </>
        );
    }

    return (
        <>
            <Text fontSize="xs" color="fg.muted" aria-live="polite">
                {resultCountMessage}
            </Text>
            {results.length === 0 && (
                <Flex flex="1" align="center" justify="center">
                    <Text color="fg.muted">{t("events.noSearchResults")}</Text>
                </Flex>
            )}
            {results.length > 0 && (
                <VirtualList
                    items={results}
                    estimateSize={() => RESULT_ROW_HEIGHT + RESULT_ROW_GAP}
                    gap={RESULT_ROW_GAP}
                    getItemKey={(r) => getElementKey(r.element)}
                    renderItem={(result, index) => {
                        const { element, matchedFields } = result;
                        const displayName = element.getDisplayName();
                        const normalizedQuery = query.trim();
                        return (
                            <EventListItem
                                element={element}
                                index={index}
                                onClick={() => selectFromList(mapManager, element, "search")}
                                onFocusOnMap={() =>
                                    focusElementFromList(mapManager, element, viewActions)
                                }
                                titleContent={
                                    <SearchHighlight text={displayName} query={normalizedQuery} />
                                }
                                container={getSelectionContainer(
                                    element.source,
                                    myLayers,
                                    myDataSources,
                                )}
                                detail={matchReason(matchedFields)}
                            />
                        );
                    }}
                    containerProps={{ flex: 1, minH: "0" }}
                />
            )}
        </>
    );
}
