// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { SIDCSymbolSet } from "../../core";
import { SearchableTree, type SearchableTreeGroup, type SearchableTreeNode } from "@opencop/ui";
import { sortBy } from "lodash";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { catalogLabel } from "@opencop/mil-std-core";
import { nodeKey, parseNodeKey } from "./node-key.util";

export interface EntityBrowserValue {
    symbolSet: string;
    entity: string;
    entityType: string;
    entitySubType: string;
}

export interface EntityBrowserProps {
    /**
     * Every symbol set the editor can reach. With no `filter` only the set named by
     * `value.symbolSet` is browsable; while filtering, all of them are searched and
     * results are grouped by set.
     */
    symbolSets: readonly [string, SIDCSymbolSet][];
    filter: string;
    /** Match entity and entity-type labels (the tree's interior nodes). */
    matchFolders: boolean;
    /** Match entity-subtype labels (the tree's leaves). */
    matchItems: boolean;
    /** Selects which set is browsable when unfiltered, and which rows read as selected. */
    value: EntityBrowserValue;
    onChange?: (value: EntityBrowserValue) => void;
    expanded: ReadonlySet<string>;
    onToggleExpanded: (key: string) => void;
}

/**
 * A symbol set's entities as tree nodes keyed by `nodeKey`: entities and entity types are
 * folders, entity subtypes are items.
 */
function symbolSetNodes(
    setCode: string,
    symbolSet: SIDCSymbolSet,
    t: TFunction,
): SearchableTreeNode[] {
    return Object.entries(symbolSet.entities).map(([entityCode, entity]) => ({
        id: nodeKey(setCode, entityCode),
        label: catalogLabel(entity.localeKey, entity.label, t),
        code: entityCode,
        selectable: entity.selectable !== false,
        children: Object.entries(entity.entityTypes).map(([typeCode, type]) => ({
            id: nodeKey(setCode, entityCode, typeCode),
            label: catalogLabel(type.localeKey, type.label, t),
            code: typeCode,
            selectable: type.selectable !== false,
            children: Object.entries(type.entitySubTypes).map(([subtypeCode, subtype]) => ({
                id: nodeKey(setCode, entityCode, typeCode, subtypeCode),
                label: catalogLabel(subtype.localeKey, subtype.label, t),
                code: subtypeCode,
                selectable: subtype.selectable !== false,
            })),
        })),
    }));
}

/** The tree id of the row `value` names: its deepest code other than "00". */
function selectedNodeKey({ symbolSet, entity, entityType, entitySubType }: EntityBrowserValue) {
    if (entityType === "00") return nodeKey(symbolSet, entity);
    if (entitySubType === "00") return nodeKey(symbolSet, entity, entityType);
    return nodeKey(symbolSet, entity, entityType, entitySubType);
}

/** Searchable tree browser for SIDC entity / type / subtype hierarchy. */
export function EntityBrowser({
    symbolSets,
    filter,
    matchFolders,
    matchItems,
    value,
    onChange,
    expanded,
    onToggleExpanded,
}: EntityBrowserProps) {
    const { t } = useTranslation();
    const searching = filter !== "";

    // Symbol set sorted to the top of the results, anchored to whatever was selected
    // when the search began. Re-anchoring on every selection would yank the
    // just-clicked group to the top mid-scan.
    const [pinnedSymbolSet, setPinnedSymbolSet] = useState(value.symbolSet);
    const [prevFilter, setPrevFilter] = useState(filter);
    if (filter !== prevFilter) {
        setPrevFilter(filter);
        if (!prevFilter && filter) setPinnedSymbolSet(value.symbolSet);
    }

    // Unfiltered, the browser stays scoped to the selected set, with no header.
    const selectedSetGroups = useMemo((): SearchableTreeGroup[] => {
        const symbolSet = symbolSets.find(([setCode]) => setCode === value.symbolSet)?.[1];
        if (!symbolSet) return [];
        return [{ id: value.symbolSet, nodes: symbolSetNodes(value.symbolSet, symbolSet, t) }];
    }, [symbolSets, value.symbolSet, t]);

    // Filtered, it spans every set, grouped under each set's name. The set names are
    // deliberately not matchable: a set name match would inherit down to every entity it
    // owns and bury the real hits under hundreds of rows.
    const everySetGroups = useMemo(
        (): SearchableTreeGroup[] =>
            searching
                ? symbolSets.map(([setCode, symbolSet]) => ({
                      id: setCode,
                      label: catalogLabel(symbolSet.localeKey, symbolSet.label, t),
                      code: setCode,
                      nodes: symbolSetNodes(setCode, symbolSet, t),
                  }))
                : [],
        [searching, symbolSets, t],
    );

    // The pinned set first: "search within what I'm already on" is the common case.
    const groups = useMemo(
        () =>
            searching
                ? sortBy(everySetGroups, (group) => (group.id === pinnedSymbolSet ? 0 : 1))
                : selectedSetGroups,
        [searching, everySetGroups, pinnedSymbolSet, selectedSetGroups],
    );

    return (
        <SearchableTree
            data-testid="entity-browser"
            h="52"
            label={t("mil-symbols:symbolWizard.entity")}
            groups={groups}
            filter={filter}
            matchFolders={matchFolders}
            matchItems={matchItems}
            expanded={expanded}
            onToggleExpanded={onToggleExpanded}
            selectedId={selectedNodeKey(value)}
            onSelect={(id) => onChange?.(parseNodeKey(id))}
            emptyText={t("common:noResults")}
        />
    );
}
