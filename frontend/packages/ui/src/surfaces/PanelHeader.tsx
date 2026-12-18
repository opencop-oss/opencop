// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Box, chakra, HStack, IconButton, useSlotRecipe } from "@chakra-ui/react";
import type { ReactNode } from "react";
import { LuArrowLeft } from "react-icons/lu";
import { PanelSearch, PanelSearchRow, type PanelSearchProps } from "./PanelSearch.tsx";
import { present } from "./slot.util.ts";

export interface PanelHeaderBack {
    /** Accessible name of the button, e.g. "Back to filters". */
    label: string;
    onClick: () => void;
}

export interface PanelHeaderProps {
    /** The panel's name, shown small and upper-cased. */
    title: string;
    /** A back arrow before the title, for a panel's sub-view. */
    back?: PanelHeaderBack;
    /** Controls at the right of the title row. */
    actions?: ReactNode;
    /** Adds a compact search field under the title. */
    search?: PanelSearchProps;
    /** A custom search field in place of `search`, for a panel that needs its own behaviour. */
    searchField?: ReactNode;
    /** Controls right beside the search field, such as a Create button. Shown only with a search. */
    searchActions?: ReactNode;
}

/**
 * The title block of a map panel: an optional back button, the name and its actions, then an
 * optional search row with its own actions beside the field. Styled by the `panelHeader` recipe.
 */
export function PanelHeader({
    title,
    back,
    actions,
    search,
    searchField,
    searchActions,
}: PanelHeaderProps) {
    const styles = useSlotRecipe({ key: "panelHeader" })();
    const field = searchField ?? (search && <PanelSearch {...search} />);
    return (
        <Box css={styles.root}>
            <Box css={styles.titleRow}>
                {back && (
                    <IconButton
                        size="panelIcon"
                        variant="toolbar"
                        flexShrink={0}
                        aria-label={back.label}
                        onClick={back.onClick}
                    >
                        <LuArrowLeft size={16} />
                    </IconButton>
                )}
                <chakra.h2 css={styles.title}>{title}</chakra.h2>
                {present(actions) && (
                    <HStack gap="1" flexShrink={0}>
                        {actions}
                    </HStack>
                )}
            </Box>
            {present(field) && <PanelSearchRow field={field} actions={searchActions} />}
        </Box>
    );
}
