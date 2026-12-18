// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import Logger from "js-logger";
import { describe, expect, it, vi } from "vitest";
import { noop } from "lodash";
import {
    CONSECUTIVE_FAILURE_LIMIT,
    createContainment,
    nativeOwner,
} from "@opencop/contributions/containment";
import { createHostServiceBroker, createInMemoryHostServices } from "@opencop/contributions/host";
import { createSeenAlerts, watchForAlerts } from "./watchbox.api";

const frame = (text: string) => new TextEncoder().encode(text);

describe("watchForAlerts", () => {
    it("drops a frame that does not decode, so a run of them does not mute the watchbox", () => {
        vi.spyOn(Logger.get("watchbox"), "warn").mockImplementation(noop);
        const source = createInMemoryHostServices();
        const containment = createContainment({ log: { error: noop, warn: noop } });
        const host = createHostServiceBroker(source, containment).servicesFor(
            nativeOwner("opencop.watchbox"),
        );
        const notify = vi.fn();
        watchForAlerts("w1", {
            subscribe: host.realtime.subscribe,
            notify,
            seen: createSeenAlerts(),
        });

        for (let i = 0; i < CONSECUTIVE_FAILURE_LIMIT; i++)
            source.publish("/topic/watchbox/w1", frame("not json"));
        source.publish(
            "/topic/watchbox/w1",
            frame(JSON.stringify({ watchboxId: "w1", eventId: "e1", kind: "ENTER" })),
        );

        expect(notify).toHaveBeenCalledOnce();
        expect(containment.tripped()).toEqual([]);
    });
});
