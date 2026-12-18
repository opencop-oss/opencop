// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import {
    OcSelect,
    type OcSelectItem,
    panelLabelProps,
    TreeSearchBar,
    useDebouncedTreeSearch,
} from "@opencop/ui";
import { EditorField, EditorSection, selectProps } from "@opencop/mil-std-core/editor";
import { useTranslation } from "react-i18next";
import { Catalog, symbolSetDataOf } from "../../core";
import { EntityBrowser, type EntityBrowserValue } from "./EntityBrowser";
import { expansionPath, toggleKey } from "./node-key.util";
import { useSidc } from "../SidcContext";
import { items } from "../editor.util";
import { Text, VStack } from "@chakra-ui/react";
import { catalogLabel } from "@opencop/mil-std-core";
import { sortBy } from "lodash";
import { useMemo, useState } from "react";

export function Entity() {
    const { sidc, setSidc } = useSidc();
    const { t } = useTranslation();

    const { search, filter: debouncedFilter, change: changeSearch } = useDebouncedTreeSearch();
    const [expanded, setExpanded] = useState<Set<string>>(() => expansionPath(sidc));

    // The catalog of the standard this code's version digits name: a new symbol's default
    // standard, or an edited element's own.
    const standard = Catalog.standardOf(sidc.version);
    const symbolSets = useMemo(() => Catalog.symbolSets(standard).array, [standard]);
    const symbolSetItems = items(symbolSets, t);

    const symbolSetData = symbolSetDataOf(sidc);

    // Sort "00" to the top if present. Symbol sets that declare "00" carry their
    // own label ("Unspecified", "Not Applicable", etc.) from the generated catalog, so we
    // never synthesise a label here. If "00" is absent, the select falls back
    // to its placeholder when the current value is "00".
    const buildModifiers = (
        source: Record<string, { localeKey: string; label: string }> | undefined,
    ): OcSelectItem[] => {
        const mods = Object.entries(source ?? {}).map(([code, mod]) => ({
            value: code,
            label: catalogLabel(mod.localeKey, mod.label, t),
        }));
        return sortBy(mods, (m) => (m.value === "00" ? 0 : 1));
    };

    const modifiers1 = buildModifiers(symbolSetData?.sectorOneModifiers);
    const modifiers2 = buildModifiers(symbolSetData?.sectorTwoModifiers);

    function toggleExpanded(key: string) {
        setExpanded((prev) => toggleKey(prev, key));
    }

    /**
     * A search result can live in any symbol set, so a pick carries the set with it.
     * Switching sets goes through `withSymbolSet` (which clears the entity path and
     * modifiers) before the picked path is reapplied.
     */
    function selectEntity({ symbolSet, entity, entityType, entitySubType }: EntityBrowserValue) {
        const base = symbolSet === sidc.symbolSet ? sidc : sidc.withSymbolSet(symbolSet);
        const next = base
            .withEntity(entity)
            .withEntityType(entityType)
            .withEntitySubType(entitySubType);
        setSidc(next);
        // Keep the path to the pick open once the search is cleared.
        setExpanded((prev) => new Set([...prev, ...expansionPath(next)]));
    }

    return (
        <EditorSection heading={t("mil-symbols:symbolWizard.entity")}>
            <TreeSearchBar
                search={search}
                onChange={changeSearch}
                labels={{
                    search: t("common:search"),
                    matchFolders: t("mil-std:browser.matchDirectories"),
                    matchItems: t("mil-std:browser.matchLeaves"),
                }}
            />
            <EditorField label={t("mil-symbols:symbolWizard.symbolSet")}>
                <OcSelect
                    value={sidc.symbolSet}
                    items={symbolSetItems}
                    onValueChange={(value) => setSidc(sidc.withSymbolSet(value))}
                    {...selectProps}
                />
            </EditorField>
            {/* A caption, not a field label: the tree is no form control and names itself. */}
            <VStack w="full" minW="0" align="stretch" gap="1">
                <Text {...panelLabelProps} aria-hidden>
                    {t("mil-symbols:symbolWizard.entity")}
                </Text>
                <EntityBrowser
                    symbolSets={symbolSets}
                    filter={debouncedFilter}
                    matchFolders={search.matchFolders}
                    matchItems={search.matchItems}
                    value={{
                        symbolSet: sidc.symbolSet,
                        entity: sidc.entity,
                        entityType: sidc.entityType,
                        entitySubType: sidc.entitySubType,
                    }}
                    onChange={selectEntity}
                    expanded={expanded}
                    onToggleExpanded={toggleExpanded}
                />
            </VStack>
            <EditorField
                key={sidc.symbolSet + "m1"}
                label={t("mil-symbols:symbolWizard.modifier1")}
            >
                <OcSelect
                    items={modifiers1}
                    value={sidc.modifier1}
                    placeholder={t("mil-symbols:symbolWizard.unspecified")}
                    disabled={modifiers1.length < 1}
                    onValueChange={(v) => setSidc(sidc.withModifier1(v))}
                    {...selectProps}
                />
            </EditorField>
            <EditorField
                key={sidc.symbolSet + "m2"}
                label={t("mil-symbols:symbolWizard.modifier2")}
            >
                <OcSelect
                    items={modifiers2}
                    value={sidc.modifier2}
                    placeholder={t("mil-symbols:symbolWizard.unspecified")}
                    disabled={modifiers2.length < 1}
                    onValueChange={(v) => setSidc(sidc.withModifier2(v))}
                    {...selectProps}
                />
            </EditorField>
        </EditorSection>
    );
}
