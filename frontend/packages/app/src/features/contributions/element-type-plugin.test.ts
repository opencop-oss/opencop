// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { renderHook } from "~/test";
import { describe, expect, it } from "vitest";
import { definePlugin } from "@opencop/contributions/plugin";
import { createTestHost } from "@opencop/plugin-sdk/testing";
import { Element, PointGeometry, PointStyle, elementFromFeature } from "@opencop/elements";
import { useIngestContext } from "@opencop/ingest/provider";
import { pluginOwner } from "./contribution-guard";
import { MessageProcessor, Source } from "@opencop/ingest";
import { ElementMessage } from "@opencop/proto";
import { testHost } from "~/test/host";

/** The type the fixture plugin adds: written short, stored and sent under the plugin's id. */
const STORED_TYPE = "acme.sensors:reading";

const reading = (position: [number, number], meta: object) =>
    Element.create({
        ...meta,
        type: STORED_TYPE,
        geometry: PointGeometry.fromProperties(position),
        style: new PointStyle({ color: "#00ff00ff", radius: 4 }),
    });

/** A plugin that adds an element type with its own decoders and mapper, and touches no host file. */
const sensors = definePlugin({
    manifest: {
        id: "acme.sensors",
        name: "Sensors",
        version: "1.0.0",
    },
    install(ctx) {
        ctx.registerElementType<ElementMessage>({
            type: "reading",
            fromMessage: (message, meta) =>
                reading([message.positions[0], message.positions[1]], meta),
            fromFeature: (feature, meta) =>
                reading(
                    feature.geometry.type === "Point"
                        ? (feature.geometry.coordinates as [number, number])
                        : [0, 0],
                    meta,
                ),
        });
        ctx.registerElementMapper({ type: STORED_TYPE, map: () => [] });
    },
});

describe("a plugin's own element type", () => {
    it("decodes from the wire and from a persisted row, with nothing in the host naming it", () => {
        const host = createTestHost({ plugin: sensors });
        expect(host.problems).toEqual([]);
        const types = host.contributions.elementTypes;

        const decoded = new MessageProcessor(types).decode(
            ElementMessage.create({
                type: STORED_TYPE,
                objectId: "r1",
                positions: [5, 6],
                stale: 0,
            }),
        );
        expect(decoded?.type).toBe(STORED_TYPE);
        expect(decoded?.geometry.getAllPos()).toEqual([5, 6]);

        const read = elementFromFeature(decoded!.toFeature(), types);
        expect(read?.type).toBe(STORED_TYPE);
        expect(read?.geometry.getAllPos()).toEqual([5, 6]);

        host.uninstall();
        expect(types.decodersFor(STORED_TYPE)).toBeUndefined();
    });
});

/** A source that counts its starts. */
class CountingSource extends Source {
    starts = 0;

    protected onEnable(): void {
        this.starts++;
        this.setState("enabled");
    }

    protected onDisable(): void {}
}

describe("a plugin's element type registering and going", () => {
    it("drops its messages until it registers and decodes them after, without restarting ingest", async () => {
        // The app's ingest provider, which follows the host's element-type registry.
        const { result } = renderHook(() => useIngestContext());
        const { processor, controller } = result.current;
        const message = ElementMessage.create({
            type: STORED_TYPE,
            objectId: "r1",
            positions: [5, 6],
            stale: Date.now() + 3_600_000,
        });
        expect(processor.decode(message)).toBeUndefined();
        const source = new CountingSource("acme-test-source");
        controller.getState().reconcile("test", [source]);
        controller.getState().enable(source.id);

        const unregister = testHost()
            .contextFor(pluginOwner("acme.sensors"))
            .registerElementType({
                type: "reading",
                fromMessage: (message: ElementMessage, meta) =>
                    reading([message.positions[0], message.positions[1]], meta),
                fromFeature: () => undefined,
            });
        expect(processor.decode(message)?.geometry.getAllPos()).toEqual([5, 6]);

        unregister();
        expect(processor.decode(message)).toBeUndefined();
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(source.starts).toBe(1);

        controller.getState().reconcile("test", []);
    });
});
