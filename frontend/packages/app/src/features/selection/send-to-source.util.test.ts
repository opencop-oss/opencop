// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { ApiError } from "@opencop/api";
import { Element, IconStyle, PointGeometry } from "@opencop/elements";
import {
    buildPushFeature,
    countBySource,
    isDestinationRefusal,
    isMapperDecline,
    sendRefusalKey,
} from "./send-to-source.util";

describe("buildPushFeature", () => {
    const element = new Element({
        type: "symbol",
        objectId: "obj-1",
        source: "layer-1",
        displayName: "Alpha",
        geometry: new PointGeometry([1, 2]),
        style: new IconStyle({ size: 1, angle: 0 }),
    });

    it("retargets the source to the destination and keeps everything else", () => {
        const original = element.toFeature();
        const feature = buildPushFeature(element, "source-9");

        expect(feature.properties.opencop.source).toBe("source-9");
        expect(feature.properties.opencop.objectId).toBe("obj-1");
        expect(feature.geometry).toEqual(original.geometry);
        expect(feature.properties.opencop.displayName).toBe(
            original.properties.opencop.displayName,
        );
    });

    it("does not change the element", () => {
        buildPushFeature(element, "source-9");
        expect(element.source).toBe("layer-1");
    });
});

describe("isMapperDecline", () => {
    it.each(["INVALID_OUTBOUND_MAPPING", "UNSUPPORTED_OUTBOUND_MAPPING"])(
        "recognises a 400 with %s",
        (code) => {
            expect(isMapperDecline(new ApiError(400, { code, message: "nope" }))).toBe(true);
        },
    );

    it("does not treat other failures as a decline", () => {
        expect(isMapperDecline(new ApiError(400, { code: "MAPPER_ARCHIVED" }))).toBe(false);
        expect(isMapperDecline(new ApiError(500, { code: "INVALID_OUTBOUND_MAPPING" }))).toBe(
            false,
        );
        expect(isMapperDecline(new ApiError(403, {}))).toBe(false);
        expect(isMapperDecline(new Error("network"))).toBe(false);
        expect(isMapperDecline(undefined)).toBe(false);
    });
});

describe("isDestinationRefusal", () => {
    it.each([401, 403, 404, 503])("recognises a %i", (status) => {
        expect(isDestinationRefusal(new ApiError(status, {}))).toBe(true);
    });

    it("does not treat a failure that belongs to one batch as a refusal", () => {
        // A 500 can come from one element the backend can't encode.
        expect(isDestinationRefusal(new ApiError(500, { code: "INTERNAL_ERROR" }))).toBe(false);
        expect(isDestinationRefusal(new ApiError(400, { code: "INVALID_OUTBOUND_MAPPING" }))).toBe(
            false,
        );
        // A gateway timeout may follow a push the backend already published.
        expect(isDestinationRefusal(new ApiError(502, {}))).toBe(false);
        expect(isDestinationRefusal(new ApiError(504, {}))).toBe(false);
        expect(isDestinationRefusal(new Error("network"))).toBe(false);
        expect(isDestinationRefusal(undefined)).toBe(false);
    });
});

describe("sendRefusalKey", () => {
    it.each([401, 403, 404])("gives the no-access reason for a %i", (status) => {
        expect(sendRefusalKey(new ApiError(status, {}))).toBe("selectionPanel.sendRefusedNoAccess");
    });

    it("gives the unavailable reason for a 503", () => {
        expect(sendRefusalKey(new ApiError(503, {}))).toBe("selectionPanel.sendRefusedUnavailable");
    });

    it("gives no reason for a failure that isn't a refusal", () => {
        expect(sendRefusalKey(new ApiError(500, {}))).toBeUndefined();
        expect(sendRefusalKey(new Error("network"))).toBeUndefined();
        expect(sendRefusalKey(undefined)).toBeUndefined();
    });
});

describe("countBySource", () => {
    it("counts elements by the source they came from", () => {
        expect(
            countBySource([{ source: "a" }, { source: "b" }, { source: "a" }, { source: "a" }]),
        ).toEqual({ a: 3, b: 1 });
    });

    it("is empty for no elements", () => {
        expect(countBySource([])).toEqual({});
    });
});
