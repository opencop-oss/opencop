// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Button, HStack, Text, VStack } from "@chakra-ui/react";
import { EditorField, EditorSection, selectProps } from "@opencop/mil-std-core/editor";
import {
    OcSelect,
    PanelHint,
    panelLabelProps,
    TreeSearchBar,
    useDebouncedTreeSearch,
} from "@opencop/ui";
import { useMemo, useState, type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { EntityBrowser, type EntityBrowserValue } from "../ui/entity/EntityBrowser";
import { expansionPath, toggleKey } from "../ui/entity/node-key.util";
import { ANY, patternSymbolSets, positionOptions } from "./pattern-options.util";
import {
    isPositionAvailable,
    withPosition,
    type SidcPattern,
    type SidcPatternPosition,
} from "./sidc-pattern.model";

/** `"00"` is the tree's "nothing picked at this level", which in a pattern is "any". */
const open = (code: string) => (code === "00" ? undefined : code);

/**
 * The Symbol condition's form: the Symbol editor's sections, where every field also offers
 * **Any**. Picking a folder in the entity tree matches it and everything beneath it.
 */
export function SymbolPatternForm({
    pattern,
    onChange,
}: {
    pattern: SidcPattern;
    onChange: (pattern: SidcPattern) => void;
}): ReactElement {
    const { t } = useTranslation();
    const { search, filter, change } = useDebouncedTreeSearch();
    const [expanded, setExpanded] = useState(() => expansionPath(pattern));
    const symbolSets = useMemo(() => patternSymbolSets(), []);

    const select = (position: SidcPatternPosition, label: string) => {
        const items = [
            { value: ANY, label: t("mil-symbols:filter.pattern.any") },
            ...positionOptions(pattern, position, t),
        ];
        return (
            <EditorField key={position} label={label}>
                <OcSelect
                    value={pattern[position] ?? ANY}
                    items={items}
                    disabled={!isPositionAvailable(pattern, position)}
                    onValueChange={(value) =>
                        onChange(withPosition(pattern, position, value === ANY ? undefined : value))
                    }
                    {...selectProps}
                />
            </EditorField>
        );
    };

    /** A tree pick sets the entity path, switching symbol set for a search result. */
    function pickEntity({ symbolSet, entity, entityType, entitySubType }: EntityBrowserValue) {
        let next = withPosition(pattern, "symbolSet", symbolSet);
        next = withPosition(next, "entity", open(entity));
        next = withPosition(next, "entityType", open(entityType));
        next = withPosition(next, "entitySubType", open(entitySubType));
        onChange(next);
        setExpanded((prev) => new Set([...prev, ...expansionPath(next)]));
    }

    return (
        <VStack w="full" align="stretch" gap="3">
            <EditorSection heading={t("mil-symbols:symbolWizard.classification")}>
                {select("context", t("mil-symbols:symbolWizard.context"))}
                {select("identity", t("mil-symbols:symbolWizard.standardIdentity"))}
                {select("status", t("mil-symbols:symbolWizard.status"))}
            </EditorSection>
            <EditorSection heading={t("mil-symbols:symbolWizard.entity")}>
                {select("symbolSet", t("mil-symbols:symbolWizard.symbolSet"))}
                <VStack w="full" minW="0" align="stretch" gap="1">
                    <HStack justify="space-between">
                        {/* A caption, not a field label: the tree names itself. */}
                        <Text {...panelLabelProps} aria-hidden>
                            {t("mil-symbols:symbolWizard.entity")}
                        </Text>
                        {/* aria-disabled, not disabled: disabling on its own click drops focus. */}
                        <Button
                            variant="panelText"
                            size="panelText"
                            aria-disabled={pattern.entity === undefined}
                            onClick={() => {
                                if (pattern.entity === undefined) return;
                                onChange(withPosition(pattern, "entity", undefined));
                            }}
                        >
                            {t("mil-symbols:filter.pattern.anyEntity")}
                        </Button>
                    </HStack>
                    <TreeSearchBar
                        search={search}
                        onChange={change}
                        labels={{
                            search: t("common:search"),
                            matchFolders: t("mil-std:browser.matchDirectories"),
                            matchItems: t("mil-std:browser.matchLeaves"),
                        }}
                    />
                    {/* With no set chosen the tree is empty until a search spans every set. */}
                    {pattern.symbolSet === undefined && filter === "" ? (
                        <PanelHint px="0">{t("mil-symbols:filter.pattern.entityHint")}</PanelHint>
                    ) : (
                        <EntityBrowser
                            symbolSets={symbolSets}
                            filter={filter}
                            matchFolders={search.matchFolders}
                            matchItems={search.matchItems}
                            value={{
                                symbolSet: pattern.symbolSet ?? "",
                                entity: pattern.entity ?? "00",
                                entityType: pattern.entityType ?? "00",
                                entitySubType: pattern.entitySubType ?? "00",
                            }}
                            onChange={pickEntity}
                            expanded={expanded}
                            onToggleExpanded={(key) => setExpanded((prev) => toggleKey(prev, key))}
                        />
                    )}
                </VStack>
                {select("modifier1", t("mil-symbols:symbolWizard.modifier1"))}
                {select("modifier2", t("mil-symbols:symbolWizard.modifier2"))}
            </EditorSection>
            <EditorSection heading={t("mil-symbols:symbolWizard.designation")}>
                {select("amplifier", t("mil-symbols:symbolWizard.amplifier"))}
                {select("descriptor", t("mil-symbols:symbolWizard.descriptor"))}
            </EditorSection>
        </VStack>
    );
}
