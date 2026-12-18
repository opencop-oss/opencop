// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Alert, Badge, Flex, Stack, Text, VisuallyHidden } from "@chakra-ui/react";
import { DrawerSectionHeader } from "@opencop/ui";
import { useObjectGroups, type ObjectGroup, type ObjectGroupsStatus } from "@opencop/ingest";
import { useState, type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { FaLock } from "react-icons/fa";
import { useSpinDelay } from "spin-delay";
import { ObjectGroupName } from "./ObjectGroupName";

interface DataSourceObjectGroupsSectionProps {
    /** The data source's `serverId`, which names its subscription. */
    sourceId: string;
}

/**
 * The translation key of each status's notice, or `null` for a status that shows none. Every
 * status has an entry, so adding one to `ObjectGroupsStatus` fails to compile here until it says
 * what its notice is.
 */
const NOTICE_KEYS = {
    waiting: null,
    live: null,
    refreshing: "dataSources.objectGroups.refreshing",
    failed: "dataSources.objectGroups.failed",
    denied: "dataSources.objectGroups.denied",
} as const satisfies Record<ObjectGroupsStatus, string | null>;

/**
 * A data source's Object Groups as the client holds them, read-only. The list is the snapshot
 * the server sent when the source started showing on the map, with the changes received since
 * applied, so it is empty for a source that is hidden, not live, or has not been sent a
 * snapshot yet, and it says which state it is in:
 *
 * - `waiting`: a line that says none have been received. It does not promise any will come,
 *   because a server that does not deliver groups sends nothing.
 * - `live`: the rows, or a line that the source has none.
 * - `refreshing`: the rows stay and a muted caption says they may be out of date. The caption
 *   appears only after a short delay and stays for a minimum time, the repo's loading-indicator
 *   pattern, so a resync that returns quickly changes nothing on screen. A refresh that follows
 *   a failure has no delay: the failed alert is replaced by the caption at once, because the rows
 *   were already known to be out of date, and the caption still stays for the minimum time.
 * - `failed`: the server ended the subscription. The held rows stay under a warning alert that
 *   updates have stopped.
 * - `denied`: the server refused the subscription. There are no rows, only an error alert.
 *
 * Failed and denied are alerts, not captions, so a lost list does not look like the routine
 * refreshing line. The alert carries no `role`, which leaves the status region below as the one
 * live region that holds the notice.
 *
 * The status region is in the DOM from the section's first render and mirrors whatever line has
 * just appeared or changed: the group total while live, otherwise the notice, and nothing while
 * waiting. Focus does not move when these change, so a region that was already mounted is what
 * can announce them; a section mounted after the snapshot has arrived renders it already filled.
 * The drawer mounts only the open section, so a status that changes while another section is
 * open is not mirrored anywhere until this one opens. Only the total is mirrored for the rows: a
 * rename, a retired group or a changed object count updates its row and nothing else, because
 * one frame can change many counts.
 */
export function DataSourceObjectGroupsSection({
    sourceId,
}: DataSourceObjectGroupsSectionProps): ReactElement {
    const { t } = useTranslation();
    const { status, groups } = useObjectGroups(sourceId);
    // Whether the refresh in progress follows a failure is known only from the status this render
    // replaced, so it is kept as state adjusted during render (React's pattern for deriving state
    // from a change in a value), not set from an effect.
    const [seen, setSeen] = useState({ status, afterFailure: false });
    if (seen.status !== status) setSeen({ status, afterFailure: seen.status === "failed" });
    const refreshingShown = useSpinDelay(status === "refreshing", {
        delay: seen.afterFailure ? 0 : 500,
        minDuration: 200,
        ssr: false,
    });
    // A refresh that has not outlasted the delay reads as live; one that has ended inside the
    // minimum time still reads as refreshing. One that follows a failure has no delay, because the
    // rows were already known to be out of date: it reads as refreshing from the first render, and
    // the hook only holds it for the minimum time.
    const shown: ObjectGroupsStatus =
        status === "refreshing" && !seen.afterFailure && !refreshingShown
            ? "live"
            : status === "live" && refreshingShown
              ? "refreshing"
              : status;

    const noticeKey = NOTICE_KEYS[shown];
    const notice = noticeKey ? t(noticeKey) : null;
    const statusText =
        shown === "live" ? t("dataSources.objectGroups.summary", { count: groups.length }) : notice;

    return (
        <Stack gap={3}>
            <DrawerSectionHeader title={t("dataSources.objectGroups.label")} />
            {/* Empty until there is something to say; see the component doc. */}
            <VisuallyHidden role="status">{statusText ?? ""}</VisuallyHidden>
            {notice &&
                (shown === "refreshing" ? (
                    <Text color="fg.muted">{notice}</Text>
                ) : (
                    <Alert.Root
                        data-notice={shown}
                        status={shown === "denied" ? "error" : "warning"}
                        size="sm"
                    >
                        <Alert.Indicator />
                        <Alert.Content>
                            <Alert.Description>{notice}</Alert.Description>
                        </Alert.Content>
                    </Alert.Root>
                ))}
            {shown === "waiting" ? (
                <Text color="fg.muted">{t("dataSources.objectGroups.waiting")}</Text>
            ) : groups.length === 0 ? (
                (shown === "live" || shown === "refreshing") && (
                    <Text color="fg.muted">{t("dataSources.objectGroups.none")}</Text>
                )
            ) : (
                <Stack
                    as="ul"
                    role="list"
                    gap={0}
                    m={0}
                    p={0}
                    listStyleType="none"
                    borderWidth="1px"
                    borderColor="border.muted"
                    borderRadius="md"
                    overflow="hidden"
                >
                    {groups.map((group) => (
                        <ObjectGroupRow key={group.id} group={group} />
                    ))}
                </Stack>
            )}
        </Stack>
    );
}

/**
 * One group: its name and lock marker on the left, its object count (or "Retired") on the right.
 * Every row shares the same padding, type size and divider, so rows differ in height only when a
 * long name wraps. The name, marker and count align on the name's first line rather than the
 * row's middle, so a wrapped name does not push its count down the row. A retired row is muted
 * and an ordinary one is set to the default text colour, so the name, which takes its row's
 * colour, does not pick up whatever colour the drawer around the list is set to.
 */
function ObjectGroupRow({ group }: { group: ObjectGroup }): ReactElement {
    const { t } = useTranslation();

    return (
        <Flex
            as="li"
            align="baseline"
            justify="space-between"
            gap={3}
            px={3}
            py={2.5}
            fontSize="sm"
            color={group.retired ? "fg.muted" : "fg"}
            borderBottomWidth="1px"
            borderColor="border.muted"
            _last={{ borderBottomWidth: 0 }}
        >
            <Flex align="baseline" gap={2} minW={0}>
                <ObjectGroupName name={group.name} />
                {group.locked && (
                    <Badge size="xs" colorPalette="gray" variant="subtle" flexShrink={0}>
                        <FaLock size={9} aria-hidden={true} />
                        {t("dataSources.objectGroups.locked")}
                    </Badge>
                )}
            </Flex>
            {group.retired ? (
                <Badge size="xs" colorPalette="gray" variant="outline" flexShrink={0}>
                    {t("dataSources.objectGroups.retired")}
                </Badge>
            ) : (
                <Text
                    as="span"
                    color="fg.muted"
                    flexShrink={0}
                    whiteSpace="nowrap"
                    fontVariantNumeric="tabular-nums"
                >
                    {t("dataSources.objectGroups.objectCount", { count: group.members.size })}
                </Text>
            )}
        </Flex>
    );
}
