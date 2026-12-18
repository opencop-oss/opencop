// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import {
    Box,
    chakra,
    useControllableState,
    useSlotRecipe,
    type HTMLChakraProps,
} from "@chakra-ui/react";
import { useId, type MouseEvent, type ReactNode, type Ref } from "react";
import { useTranslation } from "react-i18next";
import { TbChevronDown } from "react-icons/tb";
import { ActionsMenu, type ActionsMenuProps } from "../overlays/ActionsMenu.tsx";
import { OcTooltip } from "../overlays/OcTooltip.tsx";
import { ignoresHeaderClick } from "./header-click.util.ts";
import { present } from "./slot.util.ts";

export interface PanelCardProps extends Omit<
    HTMLChakraProps<"div">,
    "title" | "children" | "content"
> {
    ref?: Ref<HTMLDivElement>;
    /** The row's name: the visible title and the card's accessible name. */
    title: string;
    /** Rich rendering for the title. `title` stays the accessible name. */
    titleContent?: ReactNode;
    /** Leading icon, after the chevron. */
    icon?: ReactNode;
    /** Inline detail after the title (a count, a type label, a badge). */
    meta?: ReactNode;
    /** Trailing controls that show state (an eye, a switch). Always visible. */
    actions?: ReactNode;
    /** Trailing action buttons (copy, locate, delete), before the state controls in `actions`. */
    buttons?: ReactNode;
    /** The row's "…" actions menu, after `buttons` and before `actions`. */
    menu?: ActionsMenuProps;
    /**
     * A drag handle for a sortable row. It sits alone at the far right, after a divider, apart
     * from `actions` and the menu.
     */
    handle?: ReactNode;
    /** A second line under the title. */
    description?: ReactNode;
    /** Always-rendered content inside the border, under the header; the caller decides when. */
    body?: ReactNode;
    /** Accordion content. Its presence adds the chevron. */
    children?: ReactNode;
    /** `"inside"` opens the content within the card's border; `"below"` nests it under the card. */
    placement?: "inside" | "below";
    /** Controlled open state of the accordion content. Uncontrolled rows start closed. */
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    /** Accessible name of the chevron. Defaults to "Toggle {title} details". */
    toggleLabel?: string;
    /** The emphasized fill, for a row that needs attention. */
    highlighted?: boolean;
    /**
     * The row's primary action. The title becomes a button that carries it (keyboard and
     * assistive tech), and a mouse click anywhere on the header that misses its own controls
     * runs it too. Without it, a header click on an expandable card toggles the accordion.
     */
    onActivate?: () => void;
    /** Accessible name of the title button. Defaults to `title`. */
    activateLabel?: string;
    /** OcTooltip on the title (the title button, when `onActivate` is set), e.g. name and detail. */
    titleTooltip?: ReactNode;
}

/**
 * A flat map-panel row: optional chevron accordion, optional icon, a required title, inline
 * meta, trailing state controls, action buttons and "…" menu, and content that opens
 * under an indent guide (`"inside"`) or nests beneath the row (`"below"`). Styled by the
 * theme's `panelCard` slot recipe.
 *
 * The card is a `role="group"` named by `title`; extra root props (a `ref`, `role`,
 * `aria-label`, `data-*`) pass through to the outer element.
 */
export function PanelCard({
    title,
    titleContent,
    icon,
    meta,
    actions,
    buttons,
    menu,
    handle,
    description,
    body,
    children,
    placement = "inside",
    open: openProp,
    onOpenChange,
    toggleLabel,
    highlighted = false,
    onActivate,
    activateLabel,
    titleTooltip,
    ...rest
}: PanelCardProps) {
    const { t } = useTranslation();
    const contentId = useId();
    const expandable = present(children);
    const [expanded, setExpanded] = useControllableState({
        value: openProp,
        defaultValue: false,
        onChange: onOpenChange,
    });

    const recipe = useSlotRecipe({ key: "panelCard" });
    const styles = recipe({
        highlighted,
        interactive: onActivate != null || expandable,
    });

    const onHeaderClick = (e: MouseEvent<HTMLDivElement>) => {
        if (ignoresHeaderClick(e.target, e.currentTarget)) return;
        if (onActivate) onActivate();
        else if (expandable) setExpanded(!expanded);
    };

    const titleInner = (
        <>
            <chakra.span data-panel-card-name="">{titleContent ?? title}</chakra.span>
            {present(meta) && <chakra.span css={styles.meta}>{meta}</chakra.span>}
        </>
    );

    const open = expandable && expanded;
    const withTooltip = (node: ReactNode) =>
        present(titleTooltip) ? (
            <OcTooltip content={titleTooltip} uppercase={false} openDelay={300}>
                {node}
            </OcTooltip>
        ) : (
            node
        );

    return (
        <Box role="group" aria-label={title} css={styles.root} {...rest}>
            <Box css={styles.card}>
                <Box css={styles.header} onClick={onHeaderClick}>
                    {(expandable || present(icon)) && (
                        <Box css={styles.lead}>
                            {expandable && (
                                <chakra.button
                                    type="button"
                                    css={styles.chevron}
                                    aria-label={
                                        toggleLabel ?? t("ui:toggleDetails", { name: title })
                                    }
                                    aria-expanded={expanded}
                                    aria-controls={expanded ? contentId : undefined}
                                    onClick={() => setExpanded(!expanded)}
                                >
                                    <TbChevronDown size={14} />
                                </chakra.button>
                            )}
                            {present(icon) && <Box css={styles.icon}>{icon}</Box>}
                        </Box>
                    )}
                    <Box css={styles.main}>
                        {withTooltip(
                            onActivate ? (
                                <chakra.button
                                    type="button"
                                    data-panel-card-activate=""
                                    css={styles.title}
                                    aria-label={activateLabel}
                                    onClick={onActivate}
                                >
                                    {titleInner}
                                </chakra.button>
                            ) : (
                                <Box css={styles.title}>{titleInner}</Box>
                            ),
                        )}
                        {present(description) && <Box css={styles.description}>{description}</Box>}
                    </Box>
                    {(menu || present(actions) || present(buttons)) && (
                        <Box css={styles.actions}>
                            {buttons}
                            {menu && <ActionsMenu {...menu} />}
                            {actions}
                        </Box>
                    )}
                    {present(handle) && <Box css={styles.handle}>{handle}</Box>}
                </Box>
                {body}
                {open && placement === "inside" && (
                    <Box id={contentId} css={styles.content}>
                        {children}
                    </Box>
                )}
            </Box>
            {open && placement === "below" && (
                <Box id={contentId} css={styles.nested}>
                    {children}
                </Box>
            )}
        </Box>
    );
}
