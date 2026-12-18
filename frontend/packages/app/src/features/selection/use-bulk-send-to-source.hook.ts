// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useMemo, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { chunk } from "lodash";
import { useTranslation } from "react-i18next";
import { getElementKey, type Element } from "@opencop/elements";
import type { MyDataSource } from "@opencop/api";
import { eventMutations } from "~/features/events/events.queries";
import { useToast } from "~/features/notifications/use-toast.hook";
import { useAreaSelectionStore } from "./area-selection.store";
import {
    buildPushFeature,
    isDestinationRefusal,
    isMapperDecline,
    sendRefusalKey,
    type SendRefusalKey,
} from "./send-to-source.util";
import { BULK_REQUEST_BATCH_SIZE, settleInBatches } from "./settle-in-batches.util";
import type { SelectionEditability } from "./use-selection-editability.hook";

// Features per request. The lasso has no selection-size cap, so one request for everything could
// be arbitrarily large.
const PUSH_BATCH_SIZE = 100;

interface PushTally {
    /** Elements the source accepted. */
    sent: Element[];
    /** Elements the source's egress mapper declined. They stay checked, and a resend asks again. */
    declined: number;
    /**
     * Elements that failed to send: those in the refused batch and in every batch or one-at-a-time
     * wave skipped after a refusal, plus those in any batch that failed for another reason.
     * Nothing is retried within a send.
     */
    failed: number;
    /** Whether the destination refused the push as a whole, so later batches would be refused too. */
    refused: boolean;
    /** Why the destination refused, as a translation key. The first refusal wins. */
    refusalKey?: SendRefusalKey;
}

/**
 * What `sendSelected` did: `"ran"` when it attempted the send, `"busy"` when another send was
 * already running, and `"skipped"` when a guard (permissions, nothing checked, read-only items)
 * stopped it before any request.
 */
type SendOutcome = "ran" | "busy" | "skipped";

interface BulkSendToSource {
    /** Checked elements the user can't send because they aren't editor-or-higher on their origin. */
    blockedElements: readonly Element[];
    isSending: boolean;
    sendSelected: (target: Pick<MyDataSource, "serverId" | "serverName">) => Promise<SendOutcome>;
}

/**
 * Sends the checked elements to a data source. The destination's own rules are applied by the
 * backend and mirrored by `canPushTo`.
 *
 * Sending is all-or-nothing on permission, like copy and delete: while any checked element is
 * read-only (`blockedElements`), or while `access.permissionStatus` isn't "ready", `sendSelected`
 * does nothing. "Read-only" is `canDelete` from the element's editability, i.e. editor-or-higher
 * on wherever it lives. This is a product rule, not a backend one: the push endpoint checks only
 * the destination. `access` must cover every checked element.
 *
 * Elements go in batches of `PUSH_BATCH_SIZE`, one request each. The backend encodes a whole
 * request before sending any of it, so one feature the source's mapper declines fails the batch
 * with nothing sent; the batch is then retried one feature at a time, which sends what the
 * source can take and counts what it can't. Any other failure fails the batch's elements without
 * a retry, since a push that reached the source would otherwise be sent twice, and the next batch
 * still goes. The exception is the destination refusing the push as a whole
 * (`isDestinationRefusal`): the send stops there, even partway through a one-at-a-time retry, and
 * the batches and features not yet attempted count as failed and stay checked. The backend answers a push with 202 and no per-feature result, so
 * "sent" means accepted.
 *
 * Elements the source accepted are unchecked afterwards, so a retry resends only the rest,
 * declined ones included. If the selection was replaced while the send ran, the new selection is
 * left as it is. The in-flight guard is per hook instance, so a send isn't blocked by one still
 * running from an earlier mount of the hook.
 *
 * Known limitation: the send carries what {@link buildPushFeature} emits, so it omits the fields
 * {@link Element.toFeature} documents as never emitted, and remarks (their own sub-resource). A
 * destination whose egress mapper reads any of them gets the object without it. Fixing it means
 * making `Element` hold them, or fetching the REST detail for each element before the send.
 */
export function useBulkSendToSource(
    checkedElements: readonly Element[],
    access: Pick<SelectionEditability, "editability" | "permissionStatus">,
): BulkSendToSource {
    const { editability, permissionStatus } = access;
    const { t } = useTranslation();
    const { showToast } = useToast();
    const { mutateAsync: pushBatch } = useMutation(eventMutations.pushBatch());
    const [isSending, setIsSending] = useState(false);
    // `isSending` can't stand in for the ref: a send spans several mutation calls, so
    // `isPending` flickers between batches, and it is render state, so two calls in the same task
    // would both read `false`.
    const sendingRef = useRef(false);

    const blockedElements = useMemo(
        () =>
            permissionStatus === "ready"
                ? checkedElements.filter(
                      (element) => !(editability.get(getElementKey(element))?.canDelete ?? false),
                  )
                : [],
        [checkedElements, editability, permissionStatus],
    );

    const sendSelected = useCallback(
        async (target: Pick<MyDataSource, "serverId" | "serverName">): Promise<SendOutcome> => {
            if (sendingRef.current) return "busy";
            if (
                checkedElements.length === 0 ||
                permissionStatus !== "ready" ||
                blockedElements.length > 0
            ) {
                return "skipped";
            }

            sendingRef.current = true;
            setIsSending(true);
            try {
                const push = (elements: readonly Element[]) =>
                    pushBatch({
                        sourceId: target.serverId,
                        features: elements.map((element) =>
                            buildPushFeature(element, target.serverId),
                        ),
                    });

                const pushOneByOne = async (elements: readonly Element[]): Promise<PushTally> => {
                    // The first refusal is the destination's answer to every feature, so the waves
                    // after it reuse it instead of asking again. Requests already in flight still
                    // get their own answer.
                    let refusal: unknown;
                    const outcomes = await settleInBatches(
                        elements,
                        BULK_REQUEST_BATCH_SIZE,
                        async (el) => {
                            if (refusal !== undefined) throw refusal;
                            try {
                                return await push([el]);
                            } catch (error) {
                                if (isDestinationRefusal(error)) refusal ??= error;
                                throw error;
                            }
                        },
                    );
                    const tally: PushTally = { sent: [], declined: 0, failed: 0, refused: false };
                    outcomes.forEach((outcome, i) => {
                        if (outcome.status === "fulfilled") tally.sent.push(elements[i]);
                        else if (isMapperDecline(outcome.reason)) tally.declined += 1;
                        else {
                            tally.failed += 1;
                            if (isDestinationRefusal(outcome.reason)) {
                                tally.refused = true;
                                tally.refusalKey ??= sendRefusalKey(outcome.reason);
                            }
                        }
                    });
                    return tally;
                };

                const pushBatchOf = async (elements: readonly Element[]): Promise<PushTally> => {
                    try {
                        await push(elements);
                        return { sent: [...elements], declined: 0, failed: 0, refused: false };
                    } catch (error) {
                        if (!isMapperDecline(error)) {
                            return {
                                sent: [],
                                declined: 0,
                                failed: elements.length,
                                refused: isDestinationRefusal(error),
                                refusalKey: sendRefusalKey(error),
                            };
                        }
                        // Nothing was sent, so isolating the declined features is safe.
                        return elements.length === 1
                            ? { sent: [], declined: 1, failed: 0, refused: false }
                            : pushOneByOne(elements);
                    }
                };

                const startBoundary = useAreaSelectionStore.getState().boundary;
                const total: PushTally = { sent: [], declined: 0, failed: 0, refused: false };
                for (const batch of chunk(checkedElements, PUSH_BATCH_SIZE)) {
                    // A refusal is the destination's answer, not the batch's: every later batch
                    // would meet it too, and each can hold the request open while the dialog
                    // can't be closed. What is skipped was never sent, so a resend is safe.
                    if (total.refused) {
                        total.failed += batch.length;
                        continue;
                    }
                    const tally = await pushBatchOf(batch);
                    total.sent.push(...tally.sent);
                    total.declined += tally.declined;
                    total.failed += tally.failed;
                    total.refused = tally.refused;
                    total.refusalKey ??= tally.refusalKey;
                }

                // The send outlives the panel: when every element expires mid-send the selection
                // clears, and a new lasso over the same objects reuses their keys. Each lasso gets
                // its own boundary, so a changed one means this untick would hit a newer selection.
                if (useAreaSelectionStore.getState().boundary === startBoundary) {
                    useAreaSelectionStore
                        .getState()
                        .setChecked(total.sent.map(getElementKey), false);
                }

                const parts: string[] = [];
                if (total.sent.length > 0) {
                    parts.push(t("selectionPanel.sentCount", { count: total.sent.length }));
                }
                if (total.declined > 0) {
                    parts.push(t("selectionPanel.declinedCount", { count: total.declined }));
                }
                if (total.failed > 0) {
                    parts.push(t("selectionPanel.sendFailedCount", { count: total.failed }));
                    // The remedy differs: a refusal for access won't change on a retry, an
                    // unavailable connection may.
                    if (total.refusalKey) parts.push(t(total.refusalKey));
                }

                if (total.sent.length === 0) {
                    showToast({
                        type: "error",
                        title: t("selectionPanel.sendFailedTitle"),
                        description: parts.join(" "),
                    });
                } else if (total.declined > 0 || total.failed > 0) {
                    showToast({
                        type: "error",
                        title: t("selectionPanel.sendPartialTitle"),
                        description: [...parts, t("selectionPanel.sendNotSentStaySelected")].join(
                            " ",
                        ),
                    });
                } else {
                    showToast({
                        type: "success",
                        title: t("selectionPanel.sendSuccessTitle", { source: target.serverName }),
                        description: parts.join(" "),
                    });
                }
                return "ran";
            } finally {
                sendingRef.current = false;
                setIsSending(false);
            }
        },
        [blockedElements.length, checkedElements, permissionStatus, pushBatch, showToast, t],
    );

    return { blockedElements, isSending, sendSelected };
}
