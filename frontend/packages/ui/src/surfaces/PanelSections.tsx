// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Box, useControllableState, useSlotRecipe } from "@chakra-ui/react";
import { findLastIndex, mean } from "lodash";
import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ignoresHeaderClick } from "./header-click.util.ts";
import { PanelSearch, PanelSearchRow, type PanelSearchProps } from "./PanelSearch.tsx";
import type { CollapsiblePanelSectionProps } from "./CollapsiblePanelSection.tsx";
import { PanelSectionHeader } from "./PanelSectionHeader.tsx";
import { cascadeResize } from "./panel-sections.util.ts";
import { ResizeHandle } from "./ResizeHandle.tsx";
import { scrollbarStyles } from "./scrollbar.util.ts";
import { usePointerDrag } from "./use-pointer-drag.hook.ts";

/** Smallest height (px) a section can be dragged down to: its header plus a little content. */
const MIN_SECTION_PX = 64;
/** How far (px) a press on a header must travel before it counts as a drag, not a click. */
const HEADER_DRAG_THRESHOLD_PX = 3;

/** One section's share of the height it splits with its neighbour, as a whole percent. */
function sharePercent(wa: number, wb: number): number {
    return Math.round((wa / (wa + wb)) * 100);
}

/**
 * A section's full height when nothing caps it: header, content padding and body. Relies on the
 * markup below: the body's parent is the content box, and the header band is the content's
 * previous sibling.
 */
function naturalHeight(body: HTMLElement): number | undefined {
    const content = body.parentElement;
    const header = content?.previousElementSibling;
    if (!content || !header) return undefined;
    const style = getComputedStyle(content);
    return (
        header.getBoundingClientRect().height +
        parseFloat(style.paddingTop) +
        parseFloat(style.paddingBottom) +
        body.getBoundingClientRect().height
    );
}

/** One section of a `PanelSections` stack; the header props match `CollapsiblePanelSection`'s. */
export interface PanelSection extends Pick<
    CollapsiblePanelSectionProps,
    "title" | "meta" | "actions" | "open" | "defaultOpen" | "onOpenChange"
> {
    /** Stable key; also how the section's height is remembered across renders. */
    id: string;
    /** A search field at the top of the section's content, filtering its list. */
    search?: PanelSearchProps;
    /** Controls beside the search field, such as a sort button. Shown only with `search`. */
    searchActions?: ReactNode;
    children: ReactNode;
}

export interface PanelSectionsProps {
    /** `false`, `null` and `undefined` entries are skipped, so sections can be conditional inline. */
    sections: (PanelSection | false | null | undefined)[];
    /** Dragged section heights in px by section id; omit to keep them in component state. */
    heights?: Record<string, number>;
    onHeightsChange?: (heights: Record<string, number>) => void;
}

/**
 * A stack of collapsible map-panel sections that share the panel's height, VS Code sidebar
 * style. Until the first drag, open sections split the free height but none grows past its
 * measured content height, so a short section leaves the spare room to the lists around it.
 * The first drag freezes the layout into explicit heights (spare room to the last open
 * section); from then on a handle, or a section's header band, moves the boundary above it and
 * pushes through neighbours already at their minimum. A press on a header that doesn't travel
 * stays a click that toggles the section. Give the parent a bounded height.
 *
 * Not built on Ark's Splitter: it sizes panels by percent from the start, so it can't cap a
 * section at its content before the first drag, and it expects a fixed set of panels while
 * sections here open, close and come and go.
 */
export function PanelSections({ sections, heights, onHeightsChange }: PanelSectionsProps) {
    const { t } = useTranslation();
    const styles = useSlotRecipe({ key: "panelSection" })();
    const baseId = useId();

    const visible = sections.filter((s): s is PanelSection => !!s);
    const [ownOpen, setOwnOpen] = useState<Record<string, boolean>>({});
    const isOpen = (s: PanelSection) => s.open ?? ownOpen[s.id] ?? s.defaultOpen ?? true;
    const setOpen = (s: PanelSection, open: boolean) => {
        if (s.open === undefined) setOwnOpen((prev) => ({ ...prev, [s.id]: open }));
        s.onOpenChange?.(open);
    };
    const openSections = visible.filter(isOpen);

    // Height weights per open section, in px once set. Empty until the first drag.
    const [weights, setWeights] = useControllableState<Record<string, number>>({
        value: heights,
        defaultValue: {},
        onChange: onHeightsChange,
    });
    const resized = Object.keys(weights).length > 0;
    // A section opened after a drag joins at the open sections' average height, not at 1 px.
    const openWeights = openSections.flatMap((s) => weights[s.id] ?? []);
    const fallbackWeight = openWeights.length > 0 ? mean(openWeights) : 1;
    const weightOf = (id: string) => weights[id] ?? fallbackWeight;
    const elementsRef = useRef(new Map<string, HTMLElement>());
    const rootRef = useRef<HTMLDivElement>(null);

    // Measured so an un-resized section can be capped at its content; CSS `max-content` doesn't
    // hold for flex items.
    const [natural, setNatural] = useState<Record<string, number>>({});
    const observerRef = useRef<ResizeObserver | null>(null);
    const getObserver = () => {
        observerRef.current ??= new ResizeObserver((entries) => {
            setNatural((prev) => {
                let next = prev;
                for (const { target } of entries) {
                    if (!(target instanceof HTMLElement)) continue;
                    const id = target.dataset.sectionBody;
                    const height = naturalHeight(target);
                    if (!id || height === undefined || prev[id] === height) continue;
                    if (next === prev) next = { ...prev };
                    next[id] = height;
                }
                return next;
            });
        });
        return observerRef.current;
    };
    useEffect(() => () => observerRef.current?.disconnect(), []);
    // One stable ref callback per section, so React attaches it on mount and detaches it (and
    // stops observing) on unmount, not on every render.
    const bodyCallbacksRef = useRef(new Map<string, (el: HTMLDivElement | null) => () => void>());
    const bodyRef = (id: string) => {
        let ref = bodyCallbacksRef.current.get(id);
        if (!ref) {
            ref = (el) => {
                if (!el) return () => {};
                getObserver().observe(el);
                return () => {
                    getObserver().unobserve(el);
                    bodyCallbacksRef.current.delete(id);
                };
            };
            bodyCallbacksRef.current.set(id, ref);
        }
        return ref;
    };

    /** Moves the boundary after the open section at `boundary` by `delta` px (see `cascadeResize`). */
    const resize = (boundary: number, delta: number) => {
        const heights: Record<string, number> = {};
        for (const s of openSections) {
            heights[s.id] = elementsRef.current.get(s.id)?.getBoundingClientRect().height ?? 0;
        }
        // Before the first drag the stack may not fill the panel; hand the spare room to the
        // last open section so freezing the layout into weights doesn't move anything.
        const root = rootRef.current;
        const last = openSections[openSections.length - 1];
        if (!resized && root?.lastElementChild && last) {
            const spare =
                root.getBoundingClientRect().bottom -
                root.lastElementChild.getBoundingClientRect().bottom;
            heights[last.id] += Math.max(0, spare);
        }
        const next = cascadeResize(
            heights,
            openSections.map((s) => s.id),
            boundary,
            delta,
            MIN_SECTION_PX,
        );
        if (next) setWeights(next);
    };

    const headerDrag = usePointerDrag<number>({
        axis: "y",
        threshold: HEADER_DRAG_THRESHOLD_PX,
        onDrag: (delta, boundary) => resize(boundary, delta),
    });

    return (
        <Box ref={rootRef} css={styles.root}>
            {visible.map((section, index) => {
                const open = isOpen(section);
                const openIndex = openSections.indexOf(section);
                const nextOpen = openSections[openIndex + 1];
                const contentId = `${baseId}-${section.id}`;
                // A header drags the boundary below the nearest open section above it; with no
                // open section above, there is nothing to resize.
                const boundaryAbove = findLastIndex(
                    openSections,
                    (s) => visible.indexOf(s) < index,
                );

                return (
                    <Fragment key={section.id}>
                        <Box
                            ref={(el: HTMLDivElement | null) => {
                                if (el) elementsRef.current.set(section.id, el);
                                else elementsRef.current.delete(section.id);
                            }}
                            role="region"
                            aria-label={section.title}
                            css={styles.section}
                            style={
                                open
                                    ? {
                                          flex: `${weightOf(section.id)} 1 0px`,
                                          minHeight: MIN_SECTION_PX,
                                          // Until resized, never taller than its content.
                                          maxHeight: resized ? undefined : natural[section.id],
                                      }
                                    : { flex: "0 0 auto" }
                            }
                        >
                            <PanelSectionHeader
                                title={section.title}
                                meta={section.meta}
                                actions={section.actions}
                                open={open}
                                contentId={contentId}
                                onToggle={(event) => {
                                    if (!headerDrag.consumeClick(event)) setOpen(section, !open);
                                }}
                                // A header that drags to resize; without this a touch drag scrolls instead.
                                touchAction={boundaryAbove >= 0 ? "none" : undefined}
                                data-resizable={boundaryAbove >= 0 ? "" : undefined}
                                {...headerDrag.bind(
                                    boundaryAbove,
                                    (e) =>
                                        boundaryAbove >= 0 &&
                                        !ignoresHeaderClick(e.target, e.currentTarget),
                                )}
                            />
                            {open && (
                                <Box id={contentId} css={{ ...styles.content, ...scrollbarStyles }}>
                                    <Box
                                        ref={bodyRef(section.id)}
                                        data-section-body={section.id}
                                        css={styles.body}
                                    >
                                        {section.search && (
                                            <PanelSearchRow
                                                px="1"
                                                pb="1"
                                                field={<PanelSearch {...section.search} />}
                                                actions={section.searchActions}
                                            />
                                        )}
                                        {section.children}
                                    </Box>
                                </Box>
                            )}
                        </Box>
                        {open && nextOpen && (
                            // Takes no height, so opening a section doesn't push the content
                            // down; the handle straddles the next section's top rule.
                            <Box position="relative" h="0" zIndex="1">
                                <Box position="absolute" top="-4px" left="0" right="0">
                                    <ResizeHandle
                                        quiet
                                        label={t("ui:resizeSection", { name: section.title })}
                                        valueNow={sharePercent(
                                            weightOf(section.id),
                                            weightOf(nextOpen.id),
                                        )}
                                        valueMin={0}
                                        valueMax={100}
                                        onResize={(delta) => resize(openIndex, delta)}
                                    />
                                </Box>
                            </Box>
                        )}
                    </Fragment>
                );
            })}
        </Box>
    );
}
