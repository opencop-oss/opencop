// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from "vitest";
import { createContainment } from "../containment/containment.ts";
import { nativeOwner, pluginOwner } from "../containment/origin.ts";
import { readPort, subscribePort } from "../port.ts";
import { createHostServiceBroker, ownerServices } from "./host-services.ts";
import { createInMemoryHostServices } from "./in-memory-host-services.ts";

const WATCHBOX = nativeOwner("opencop.watchbox");
const SHAPES = nativeOwner("opencop.shapes");
const FRAME = new Uint8Array([1]);

function setup() {
    const source = createInMemoryHostServices();
    const failures: unknown[] = [];
    const containment = createContainment({
        log: { error: vi.fn(), warn: vi.fn() },
        onFailure: (_, error) => failures.push(error),
    });
    return { source, failures, broker: createHostServiceBroker(source, containment) };
}

describe("ownerServices", () => {
    it("resolves each owner's own services, a plugin's as a native's", () => {
        const { broker } = setup();
        const resolve = ownerServices(broker);
        const plugin = pluginOwner("acme.things");

        expect(resolve(WATCHBOX)).toBe(broker.servicesFor(WATCHBOX));
        expect(resolve(plugin)).toBe(broker.servicesFor(plugin));
    });
});

describe("createHostServiceBroker", () => {
    it("builds one services object per owner", () => {
        const { broker } = setup();

        expect(broker.servicesFor(WATCHBOX)).toBe(broker.servicesFor(WATCHBOX));
        expect(broker.servicesFor(WATCHBOX)).not.toBe(broker.servicesFor(SHAPES));
    });

    it("closes what an owner opened when the owner is released, and only that", () => {
        const { source, broker } = setup();
        const watchboxHeard = vi.fn();
        const shapesHeard = vi.fn();
        broker.servicesFor(WATCHBOX).realtime.subscribe("/topic/a", watchboxHeard);
        broker.servicesFor(SHAPES).realtime.subscribe("/topic/a", shapesHeard);

        broker.releaseOwner(WATCHBOX);
        source.publish("/topic/a", FRAME);

        expect(watchboxHeard).not.toHaveBeenCalled();
        expect(shapesHeard).toHaveBeenCalledWith(FRAME);
    });

    it("keeps an owner's services after release, and a later release closes what they opened since", () => {
        const { source, broker } = setup();
        const services = broker.servicesFor(WATCHBOX);
        broker.releaseOwner(WATCHBOX);

        expect(broker.servicesFor(WATCHBOX)).toBe(services);
        services.realtime.subscribe("/topic/a", vi.fn());
        broker.releaseOwner(WATCHBOX);
        expect(source.subscribedDestinations()).toEqual([]);
    });

    it("closes every subscription on release even when one close throws", () => {
        const source = createInMemoryHostServices();
        let first = true;
        const broker = createHostServiceBroker(
            {
                ...source,
                realtime: {
                    subscribe(destination, handler) {
                        const close = source.realtime.subscribe(destination, handler);
                        if (!first) return close;
                        first = false;
                        return () => {
                            close();
                            throw new Error("boom");
                        };
                    },
                },
            },
            createContainment({ log: { error: vi.fn(), warn: vi.fn() } }),
        );
        const services = broker.servicesFor(WATCHBOX);
        services.realtime.subscribe("/topic/a", vi.fn());
        services.realtime.subscribe("/topic/b", vi.fn());

        expect(() => broker.releaseOwner(WATCHBOX)).toThrow(AggregateError);
        expect(source.subscribedDestinations()).toEqual([]);
    });

    it("lets a subscription close twice, before and after release", () => {
        const { source, broker } = setup();
        const close = broker.servicesFor(WATCHBOX).realtime.subscribe("/topic/a", vi.fn());

        close();
        broker.releaseOwner(WATCHBOX);
        close();

        expect(source.subscribedDestinations()).toEqual([]);
    });

    it("contains a throwing realtime handler and attributes it to the owner", () => {
        const { source, failures, broker } = setup();
        const after = vi.fn();
        broker.servicesFor(WATCHBOX).realtime.subscribe("/topic/a", () => {
            throw new Error("bad frame");
        });
        broker.servicesFor(SHAPES).realtime.subscribe("/topic/a", after);

        source.publish("/topic/a", FRAME);

        expect(failures).toEqual([new Error("bad frame")]);
        expect(after).toHaveBeenCalledOnce();
    });

    it("returns the same element port for the same identity, so a re-render subscribes once", () => {
        const { broker } = setup();
        const { map } = broker.servicesFor(WATCHBOX);
        const identity = { sourceId: "s", objectId: "o" };

        expect(map.element(identity)).toBe(map.element({ ...identity }));
        expect(map.element(identity)).not.toBe(map.element({ sourceId: "s", objectId: "p" }));
    });

    it("drops an element port from its cache once its last subscriber goes", () => {
        const { broker } = setup();
        const { map } = broker.servicesFor(WATCHBOX);
        const identity = { sourceId: "s", objectId: "o" };
        const first = map.element(identity);

        subscribePort(first, vi.fn())();

        expect(map.element(identity)).not.toBe(first);
    });

    it("follows the element through its port", () => {
        const { source, broker } = setup();
        const identity = { sourceId: "s", objectId: "o" };
        const port = broker.servicesFor(WATCHBOX).map.element(identity);
        const heard = vi.fn();
        subscribePort(port, heard);

        source.setElement(identity, { key: "s:o" } as never);

        expect(heard).toHaveBeenCalledOnce();
        expect(readPort(port)).toEqual({ key: "s:o" });
    });
});
