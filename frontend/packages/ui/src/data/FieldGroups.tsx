// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Box, useSlotRecipe } from "@chakra-ui/react";
import type { ReactElement, ReactNode } from "react";
import { DetailTable, type DetailTableRow } from "./DetailTable.tsx";
import { FieldSection } from "./FieldSection.tsx";

/** One named group of a drawer's fields. */
export interface FieldGroup {
    key: string;
    title: string;
    rows: readonly DetailTableRow[];
    /** Starts folded when false. Defaults to open. */
    defaultOpen?: boolean;
    /** Holds the group open and stops it folding, e.g. while its fields are being edited. */
    forceOpen?: boolean;
}

export interface FieldGroupsProps {
    groups: readonly FieldGroup[];
    /**
     * Gives every value the height of a compact input, so a drawer that edits in place keeps its
     * text in the same spot when a value becomes an input.
     */
    inputHeight?: boolean;
    /** Rendered after the groups in the same stack, e.g. a section that is not a field list. */
    children?: ReactNode;
}

/**
 * A drawer's Overview fields in named, foldable groups, laid out by the theme's `fieldGroups`
 * recipe: each group a `FieldSection` over a compact three-column `DetailTable`. A group with no
 * rows is left out, so a caller can build its groups without checking which ones have anything to
 * show.
 */
export function FieldGroups({
    groups,
    inputHeight = false,
    children,
}: FieldGroupsProps): ReactElement {
    const styles = useSlotRecipe({ key: "fieldGroups" })();
    return (
        <Box css={styles.root}>
            {groups
                .filter((group) => group.rows.length > 0)
                .map((group) => (
                    <FieldSection
                        key={group.key}
                        title={group.title}
                        defaultOpen={group.defaultOpen}
                        forceOpen={group.forceOpen}
                    >
                        <DetailTable
                            compact
                            inputHeight={inputHeight}
                            columns={3}
                            rows={[...group.rows]}
                        />
                    </FieldSection>
                ))}
            {children}
        </Box>
    );
}
