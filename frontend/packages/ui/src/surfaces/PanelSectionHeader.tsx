// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Box, chakra, useSlotRecipe, type HTMLChakraProps } from "@chakra-ui/react";
import type { MouseEvent, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { TbChevronDown } from "react-icons/tb";
import { ignoresHeaderClick } from "./header-click.util.ts";
import { present } from "./slot.util.ts";

export interface PanelSectionHeaderProps extends Omit<
    HTMLChakraProps<"div">,
    "title" | "onClick" | "onToggle" | "children"
> {
    /** The section's name, shown upper-cased. */
    title: string;
    /** A count or short tag after the title. */
    meta?: ReactNode;
    /** Controls at the right of the header. */
    actions?: ReactNode;
    open: boolean;
    /** Called by the chevron and by a click on the band that misses the header's controls. */
    onToggle: (event: MouseEvent) => void;
    /** Id of the content the header opens and closes. */
    contentId: string;
}

/**
 * The header band of a collapsible map-panel section (`panelSection` recipe): chevron, title,
 * meta and actions. Extra props (pointer handlers for dragging) pass through to the band.
 */
export function PanelSectionHeader({
    title,
    meta,
    actions,
    open,
    onToggle,
    contentId,
    ...rest
}: PanelSectionHeaderProps) {
    const { t } = useTranslation();
    const styles = useSlotRecipe({ key: "panelSection" })();

    const onClick = (e: MouseEvent<HTMLDivElement>) => {
        if (!ignoresHeaderClick(e.target, e.currentTarget)) onToggle(e);
    };

    return (
        <Box css={styles.header} data-section-header="" onClick={onClick} {...rest}>
            <chakra.button
                type="button"
                css={styles.chevron}
                aria-label={t("ui:toggleSection", { name: title })}
                aria-expanded={open}
                aria-controls={open ? contentId : undefined}
                onClick={onToggle}
            >
                <TbChevronDown size={14} />
            </chakra.button>
            <chakra.h3 css={styles.title} data-section-title="">
                <span>{title}</span>
                {present(meta) && <chakra.span css={styles.meta}>{meta}</chakra.span>}
            </chakra.h3>
            {present(actions) && <Box css={styles.actions}>{actions}</Box>}
        </Box>
    );
}
