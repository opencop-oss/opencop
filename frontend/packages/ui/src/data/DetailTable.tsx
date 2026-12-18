// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Box, SimpleGrid, Table, Text, useSlotRecipe } from "@chakra-ui/react";
import type { ReactElement, ReactNode } from "react";
import { ROW_REVEAL_VAR } from "./row-reveal.const.ts";

export interface DetailTableRow {
    key: string;
    label: ReactNode;
    value: ReactNode;
}

export interface DetailTableProps {
    rows: DetailTableRow[];
    /**
     * Render label/value pairs in a dense two-column grid instead of stacked,
     * full-width table rows. Useful where vertical space is scarce (e.g. a
     * drawer Overview panel). Defaults to the stacked table.
     */
    compact?: boolean;
    /**
     * Gives every compact value the height of a compact (32px) input, with tighter rows, so a
     * value can turn into an input in place without moving the rows around it. Labels and values
     * are inset by an input's border and padding, so an input pulled back by that inset keeps its
     * text where the value's was, without reaching past the table's edge.
     */
    inputHeight?: boolean;
    /** Columns of the compact grid from `md` up; one below `sm`, at most two between. Defaults to 2. */
    columns?: number;
    /** Slightly smaller labels in the stacked table, for dense map panels. Ignored when `compact`. */
    dense?: boolean;
}

function StackedRows({ rows, dense }: { rows: DetailTableRow[]; dense: boolean }): ReactElement {
    return (
        <Table.Root size="md" unstyled w="full">
            <Table.Body>
                {rows.map((row) => (
                    <Table.Row
                        key={row.key}
                        _hover={{ bg: "bg.interactive" }}
                        css={{
                            [ROW_REVEAL_VAR]: "0",
                            "&:hover, &:focus-within": { [ROW_REVEAL_VAR]: "1" },
                        }}
                    >
                        <Table.Cell
                            w="1/3"
                            fontSize={dense ? "2xs" : "xs"}
                            fontWeight="500"
                            letterSpacing={dense ? undefined : "0.5px"}
                            py={dense ? "0.5" : "1"}
                            px={dense ? "1.5" : "2"}
                            lineHeight={dense ? "1.4" : undefined}
                            color="fg.muted"
                            verticalAlign="middle"
                        >
                            {row.label}
                        </Table.Cell>
                        <Table.Cell
                            py="0.5"
                            px={dense ? "1.5" : "2"}
                            lineHeight={dense ? "1.4" : undefined}
                            fontSize="xs"
                            wordBreak="break-all"
                            verticalAlign="middle"
                        >
                            {row.value}
                        </Table.Cell>
                    </Table.Row>
                ))}
            </Table.Body>
        </Table.Root>
    );
}

function CompactRows({
    rows,
    inputHeight,
    columns,
}: {
    rows: DetailTableRow[];
    inputHeight: boolean;
    columns: number;
}): ReactElement {
    const styles = useSlotRecipe({ key: "fieldGroups" })({ inputHeight });
    return (
        <SimpleGrid columns={{ base: 1, sm: Math.min(columns, 2), md: columns }} css={styles.grid}>
            {rows.map((row) => (
                <Box key={row.key} css={styles.item}>
                    <Text css={styles.label}>{row.label}</Text>
                    <Box css={styles.value}>{row.value}</Box>
                </Box>
            ))}
        </SimpleGrid>
    );
}

export function DetailTable({
    rows,
    compact = false,
    inputHeight = false,
    columns = 2,
    dense = false,
}: DetailTableProps): ReactElement {
    return compact ? (
        <CompactRows rows={rows} inputHeight={inputHeight} columns={columns} />
    ) : (
        <StackedRows rows={rows} dense={dense} />
    );
}
