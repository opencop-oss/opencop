// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Checkbox, HStack, Text, VStack } from "@chakra-ui/react";
import type { ReactElement } from "react";
import { SearchInput } from "./SearchInput";
import type { TreeSearch } from "./searchable-tree.util";

export interface TreeSearchBarLabels {
    /** The search field's placeholder. */
    search: string;
    /** The checkbox that lets a matching folder match, with everything beneath it. */
    matchFolders: string;
    /** The checkbox that lets a matching item match. */
    matchItems: string;
}

export interface TreeSearchBarProps {
    search: TreeSearch;
    onChange: (search: TreeSearch) => void;
    labels: TreeSearchBarLabels;
}

/**
 * The search field for a `SearchableTree`. While the field holds text, two checkboxes choose
 * whether folders, items or both can match.
 */
export function TreeSearchBar({ search, onChange, labels }: TreeSearchBarProps): ReactElement {
    return (
        <VStack w="full" gap="1">
            <SearchInput
                value={search.filter}
                onChange={(filter) => onChange({ ...search, filter })}
                placeholder={labels.search}
                size="xs"
                fill
            />
            {search.filter && (
                <HStack w="full" gap="3" pl="1">
                    <MatchCheckbox
                        label={labels.matchFolders}
                        checked={search.matchFolders}
                        onChange={(matchFolders) => onChange({ ...search, matchFolders })}
                    />
                    <MatchCheckbox
                        label={labels.matchItems}
                        checked={search.matchItems}
                        onChange={(matchItems) => onChange({ ...search, matchItems })}
                    />
                </HStack>
            )}
        </VStack>
    );
}

function MatchCheckbox({
    label,
    checked,
    onChange,
}: {
    label: string;
    checked: boolean;
    onChange: (checked: boolean) => void;
}) {
    return (
        <Checkbox.Root size="xs" checked={checked} onCheckedChange={(e) => onChange(!!e.checked)}>
            <Checkbox.HiddenInput />
            <Checkbox.Control>
                <Checkbox.Indicator />
            </Checkbox.Control>
            <Checkbox.Label>
                <Text textStyle="xs">{label}</Text>
            </Checkbox.Label>
        </Checkbox.Root>
    );
}
