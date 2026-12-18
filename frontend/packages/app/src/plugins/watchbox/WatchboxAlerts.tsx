// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { readPort, useHost, type HostServices } from "@opencop/contributions";
import { useHostElement } from "./use-host-element.hook";
import { useEffect } from "react";
import { Trans, useTranslation } from "react-i18next";
import {
    watchForAlerts,
    type WatchboxAlertEvent,
    type WatchboxAlertEventKind,
} from "./watchbox.api";
import { useQuery } from "@tanstack/react-query";
import { watchboxQueries } from "./watchbox.queries";
import { useWatchboxStores } from "./WatchboxContext";
import type { Watchbox } from "./watchbox.model";
import { Link } from "@chakra-ui/react";
import { TacticalText } from "@opencop/ui";

/** Full sentence per alert kind — word order and verb form differ per locale, so the
 *  verb and the linked object cannot be spliced into a shared template. */
const descriptionKey = {
    ENTER: "watchbox:alerts.enterDescription",
    LEAVE: "watchbox:alerts.leaveDescription",
} as const satisfies Partial<Record<WatchboxAlertEventKind, string>>;

/** Same rule, for an object the alert names but this client does not hold. */
const missingKey = {
    ENTER: "watchbox:alerts.enterMissing",
    LEAVE: "watchbox:alerts.leaveMissing",
} as const satisfies Partial<Record<WatchboxAlertEventKind, string>>;

type AlertDescriptionProps = {
    alert: WatchboxAlertEvent;
    watchbox: Watchbox;
    /** Handed in: the host mounts toast content outside this subject's components. */
    host: HostServices;
};

/** Exported for its tests; rendered only as toast content. */
export function AlertDescription({ alert, watchbox, host }: AlertDescriptionProps) {
    const { t } = useTranslation();
    const { element, selectAndFocus } = useHostElement(host, alert);
    const { data: ds } = useQuery(host.queries.myDataSources());
    const dataSourceName = ds?.find(
        (dataSource) => dataSource.serverId === alert.sourceId,
    )?.serverName;

    // Narrows `kind` for the key maps; notify() already filters to ENTER/LEAVE.
    if (alert.kind !== "ENTER" && alert.kind !== "LEAVE") return null;

    // Prefer the name captured with the alert so the live toast and retained
    // Notifications row identify the object consistently, even if the local
    // element has since been renamed or is not currently held.
    const objectName = alert.objectDisplayName ?? alert.objectId;

    // The data source's own name once the query lands; the raw id until then.
    //
    // NOT `watchbox.sourceStatuses`, which carries a name per source and is
    // already in hand: the API returns that list empty unless the caller
    // manages every layer the watchbox covers (`WatchboxResponseAssembler`
    // gates it on `decision.managesAll()`), so for most recipients of an alert
    // it is `[]`.
    const values = {
        watchboxName: watchbox.name,
        sourceName: dataSourceName ?? alert.sourceId,
    };

    // Told about an object we do not hold: name what happened, then say why
    // there is no link to follow. The display name still comes from the alert
    // payload, with the raw id as its backwards-compatible fallback.
    if (!element)
        return (
            <TacticalText fontSize="xs" color="type.warning" pl="5">
                {t(missingKey[alert.kind], { ...values, objectId: objectName })}{" "}
                {t("watchbox:alerts.missingHint")}
            </TacticalText>
        );

    // The object's name is a link INSIDE the sentence, so the sentence has to
    // stay one translation unit — `tw` puts the source ahead of the object,
    // `fr` puts it last, and neither survives being assembled from fragments.
    return (
        <TacticalText fontSize="xs" color="fg.muted" pl="5">
            <Trans
                i18nKey={descriptionKey[alert.kind]}
                values={{ ...values, objectName }}
                components={{
                    objectLink: (
                        <Link
                            fontFamily="mono"
                            as="button"
                            type="button"
                            fontWeight="bold"
                            color="active"
                            textDecoration="underline"
                            textDecorationColor="currentColor"
                            textUnderlineOffset="2px"
                            onClick={selectAndFocus}
                        />
                    ),
                }}
            />
        </TacticalText>
    );
}

export function WatchboxAlerts() {
    const { t } = useTranslation();
    const { data: watchboxes } = useQuery({
        ...watchboxQueries.watchboxes(),
    });
    const host = useHost();
    const { mutes, seenAlerts, detections } = useWatchboxStores();

    // Pending catch-ups end with the service (leaving the map or a turn off unmounts it);
    // the detections query refetches whenever it mounts again, so nothing is lost.
    useEffect(() => () => detections.dispose(), [detections]);

    useEffect(() => {
        const subs = (watchboxes ?? []).map((watchbox) =>
            watchForAlerts(watchbox.id, {
                subscribe: host.realtime.subscribe,
                seen: seenAlerts,
                notify: (alert) => {
                    // Unconditional: the Notifications tab shows every kind, not just
                    // ENTER/LEAVE, and a muted watchbox still keeps a factual detection
                    // record — only the toast below is silenced. Writes straight into
                    // the cache instead of refetching — see watchbox-detections.cache.ts
                    // for why that's safe.
                    detections.record(alert);

                    if (alert.kind !== "ENTER" && alert.kind !== "LEAVE") return;
                    // Read imperatively rather than subscribing: a toggle mid-session
                    // should take effect on the next alert without tearing down and
                    // recreating every websocket subscription in this effect.
                    const userId = readPort(host.user.id);
                    if (mutes.getState().actions.isMuted(userId, watchbox.id)) {
                        return;
                    }
                    host.notifications.show({
                        type: "important",
                        title: t("watchbox:alerts.title"),
                        content: <AlertDescription alert={alert} watchbox={watchbox} host={host} />,
                    });
                },
            }),
        );

        return () => subs.forEach((unsub) => unsub());
    }, [host, watchboxes, t, mutes, seenAlerts, detections]);

    return null;
}
