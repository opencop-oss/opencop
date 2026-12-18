// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { countBy } from "lodash";
import { ApiError, isNonRetryableAuthError } from "@opencop/api";
import type { Element, PartialOCFeature } from "@opencop/elements";

/**
 * The payload that pushes `element` to `sourceId`: its feature with `source` set to the destination.
 *
 * What a send carries is what {@link Element.toFeature} emits: ids, geometry, display name,
 * attributes, timestamps and the element payload. What it omits is documented there. Remarks are
 * their own per-event resource, not part of the feature.
 */
export function buildPushFeature(element: Element, sourceId: string): PartialOCFeature {
    const feature = element.toFeature();
    return {
        ...feature,
        properties: {
            opencop: { ...feature.properties.opencop, source: sourceId },
        },
    };
}

/** The two 400 codes an egress mapper returns when it declines a feature. */
const MAPPER_DECLINE_CODES: ReadonlySet<string> = new Set([
    "UNSUPPORTED_OUTBOUND_MAPPING",
    "INVALID_OUTBOUND_MAPPING",
]);

/**
 * Whether `error` is the backend declining a push because a source's egress mapper can't encode
 * one of its features (a kind of object the source's format has no place for, or one invalid in
 * it): a 400 `ApiError` carrying one of `MAPPER_DECLINE_CODES`. The response doesn't say which
 * feature. The whole request fails before anything reaches the source, so retrying the features
 * one at a time is safe and shows which are declined.
 */
export function isMapperDecline(error: unknown): boolean {
    return (
        error instanceof ApiError &&
        error.status === 400 &&
        error.body.code !== undefined &&
        MAPPER_DECLINE_CODES.has(error.body.code)
    );
}

/** A 503: no connection to route the push through. */
function isUnavailable(error: unknown): boolean {
    return error instanceof ApiError && error.status === 503;
}

/**
 * Whether `error` is the destination refusing the push as a whole rather than one batch failing:
 * a status that doesn't change on retry (401, 403, 404, per `isNonRetryableAuthError`) or 503, no
 * connection to route the push through. The backend answers these before it encodes or sends
 * anything, so later pushes to the same destination would be refused too.
 */
export function isDestinationRefusal(error: unknown): boolean {
    return isNonRetryableAuthError(error) || isUnavailable(error);
}

export type SendRefusalKey =
    | "selectionPanel.sendRefusedNoAccess"
    | "selectionPanel.sendRefusedUnavailable";

/**
 * The translation key for why the destination refused a push, or `undefined` when `error` isn't a
 * refusal. A fixed key stands in for the server's text, which is English only and for a 503 names
 * the source by id.
 */
export function sendRefusalKey(error: unknown): SendRefusalKey | undefined {
    if (!isDestinationRefusal(error)) return undefined;
    return isUnavailable(error)
        ? "selectionPanel.sendRefusedUnavailable"
        : "selectionPanel.sendRefusedNoAccess";
}

/**
 * How many of `elements` came from each source, keyed by the element's `source` (a layer id or a
 * data source's server id).
 */
export function countBySource(
    elements: readonly Pick<Element, "source">[],
): Record<string, number> {
    return countBy(elements, (element) => element.source);
}
