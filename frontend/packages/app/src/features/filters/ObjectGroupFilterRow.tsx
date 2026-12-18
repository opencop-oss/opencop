// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Badge, Box, Icon, Text } from "@chakra-ui/react";
import { OcTooltip, PanelCard, VisibilityToggle } from "@opencop/ui";
import type { ObjectGroup } from "@opencop/ingest";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { FaObjectGroup } from "react-icons/fa";
import { ObjectGroupName } from "~/features/data-sources/detail/ObjectGroupName";
import { useFilterPanelStore } from "./filter-panel.store";
import { LockedBadge } from "./LockedBadge";

interface ObjectGroupFilterRowProps {
    /** The id of the data source the group belongs to. */
    sourceId: string;
    group: ObjectGroup;
}

/**
 * One Object Group nested under its data source in the Layers & Sources panel, in the same row
 * as a data source nested under a layer: icon, name, and the count (or "Retired") after it. A
 * locked group's icon carries a blue lock badge in its upper right corner. The name
 * sits in a `<bdi>` as in the drawer, so a name with bidirectional-text characters does not
 * reorder its neighbours. The row's accessible name is the whole group name. A retired row is
 * muted.
 *
 * The eye hides the group's objects from the map, as a layer's eye hides the layer, except that
 * the source keeps its subscription and the objects stay in the object lists, which say how many
 * groups are hidden. A hidden group's row drops its count.
 * A retired group holds no objects, so its eye does nothing (and says so with `aria-disabled`)
 * unless an earlier choice left it hidden, which the eye can still undo.
 */
export function ObjectGroupFilterRow({ sourceId, group }: ObjectGroupFilterRowProps): ReactElement {
    const { t } = useTranslation();
    const hidden = useFilterPanelStore((state) =>
        state.hiddenObjectGroups.some(([id, groupId]) => id === sourceId && groupId === group.id),
    );
    const toggleHiddenObjectGroup = useFilterPanelStore((state) => state.toggleHiddenObjectGroup);
    const eyeLabel = t(hidden ? "filters.showObjectGroup" : "filters.hideObjectGroup", {
        name: group.name,
    });
    // Not `disabled`: showing a hidden retired group makes its eye inert in the same render, and a
    // browser blurs a focused button the moment it becomes disabled, dropping focus to <body>.
    const inert = group.retired && !hidden;

    return (
        <PanelCard
            title={group.name}
            titleContent={
                // The card's title slot sets its own colour, so a colour on the card would never
                // reach the name: a retired name is muted here, on the element that holds it.
                <Box as="span" color={group.retired ? "fg.muted" : undefined}>
                    <ObjectGroupName name={group.name} />
                </Box>
            }
            icon={
                <>
                    <Icon color="fg.muted">
                        <FaObjectGroup size={14} />
                    </Icon>
                    {group.locked && <LockedBadge />}
                </>
            }
            // Mirrors the drawer's group row (DataSourceObjectGroupsSection): the Retired badge and
            // the count. The card's meta slot already keeps them on one line and clips them as a
            // unit, so the drawer's `flexShrink`/`nowrap` props are not repeated here.
            meta={
                <>
                    {group.retired ? (
                        <Badge size="xs" colorPalette="gray" variant="outline">
                            {t("dataSources.objectGroups.retired")}
                        </Badge>
                    ) : (
                        !hidden && (
                            <Text as="span" color="inherit" fontVariantNumeric="tabular-nums">
                                {t("dataSources.objectGroups.objectCount", {
                                    count: group.members.size,
                                })}
                            </Text>
                        )
                    )}
                </>
            }
            actions={
                <OcTooltip content={eyeLabel} uppercase={false}>
                    <VisibilityToggle
                        visible={!hidden}
                        onVisibleChange={() => {
                            if (!inert) toggleHiddenObjectGroup(sourceId, group.id);
                        }}
                        label={eyeLabel}
                        aria-disabled={inert || undefined}
                    />
                </OcTooltip>
            }
        />
    );
}
