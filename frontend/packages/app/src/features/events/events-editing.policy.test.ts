// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Line } from "@opencop/elements";
import type { DrawSession, EditSession } from "~/features/map/interaction-runtime/session/session";
import { emitSessionLifecycle } from "~/features/map/interaction-runtime/session/session-lifecycle";
import { attachEventsEditingPolicy } from "./events-editing.policy";
import { useEventsEditingStore } from "./events-editing.store";
import { testRuntime } from "~/test/host";
import type { InteractionRuntime } from "~/features/map/interaction-runtime/contract";

/** The runtime this test runs on: its own, fresh per test. */
let rt: InteractionRuntime;
beforeEach(() => {
    rt = testRuntime();
});

const element = Line.create({ positions: [0, 0, 1, 1] });

function edit(custody: boolean, isNew = true, sourceId = "local"): EditSession {
    return {
        kind: "edit",
        descriptorId: "tool",
        epoch: 1,
        product: element,
        ref: { sourceId, objectId: element.key },
        custody,
        params: {},
        isNew,
        sub: { hotspot: null, dragging: null },
    };
}

const draw: DrawSession = {
    kind: "draw",
    descriptorId: "tool",
    epoch: 1,
    params: {},
    custody: true,
    locked: 0,
    draft: null,
};

const overlay = () => useEventsEditingStore.getState().overlay;

let detach: () => void;
let myLayerIds: string[] | undefined;

beforeEach(() => {
    useEventsEditingStore.getState().actions.clearOverlay();
    myLayerIds = ["layer-a"];
    detach = attachEventsEditingPolicy(rt, () => myLayerIds);
});

afterEach(() => {
    detach();
    useEventsEditingStore.getState().actions.clearOverlay();
    useEventsEditingStore.getState().actions.setDefaultLayerId(null);
});

describe("the editing overlay follows the custody edit session", () => {
    it("opens empty when a custody edit starts, and not for a custody-less one", () => {
        emitSessionLifecycle(rt, { type: "edit-started", session: edit(false) });
        expect(overlay()).toBeNull();

        emitSessionLifecycle(rt, { type: "edit-started", session: edit(true) });
        expect(overlay()).toEqual({});
    });

    it("clears when the custody edit ends, however it ends", () => {
        for (const how of ["saved", "cancelled", "exited"] as const) {
            emitSessionLifecycle(rt, { type: "edit-started", session: edit(true) });
            useEventsEditingStore.getState().actions.setField(["name"], "x");
            useEventsEditingStore.getState().actions.markTouched("name");

            emitSessionLifecycle(rt, { type: "ended", session: edit(true), how });
            expect(overlay()).toBeNull();
            expect(useEventsEditingStore.getState().touchedFields.size).toBe(0);
        }
    });

    it("leaves an open overlay alone when something other than a custody edit ends", () => {
        emitSessionLifecycle(rt, { type: "edit-started", session: edit(true) });
        useEventsEditingStore.getState().actions.setField(["name"], "x");

        emitSessionLifecycle(rt, { type: "ended", session: draw, how: "exited" });
        emitSessionLifecycle(rt, { type: "ended", session: edit(false), how: "cancelled" });
        emitSessionLifecycle(rt, { type: "activated", descriptorId: "tool", custody: true });
        expect(overlay()).toEqual({ name: "x" });
    });

    it("stops reacting once detached", () => {
        detach();
        emitSessionLifecycle(rt, { type: "edit-started", session: edit(true) });
        expect(overlay()).toBeNull();
        detach = () => {};
    });
});

describe("the session default layer", () => {
    it("pre-fills a new event's source, and leaves an existing event's alone", () => {
        useEventsEditingStore.getState().actions.setDefaultLayerId("layer-a");

        emitSessionLifecycle(rt, { type: "edit-started", session: edit(true, false) });
        expect(overlay()).toEqual({});
        expect(useEventsEditingStore.getState().isNew).toBe(false);

        emitSessionLifecycle(rt, { type: "ended", session: edit(true, false), how: "saved" });
        emitSessionLifecycle(rt, { type: "edit-started", session: edit(true) });
        expect(overlay()).toEqual({ source: "layer-a" });
        expect(useEventsEditingStore.getState().isNew).toBe(true);
    });

    it("outlives the edit session", () => {
        useEventsEditingStore.getState().actions.setDefaultLayerId("layer-a");
        emitSessionLifecycle(rt, { type: "edit-started", session: edit(true) });
        emitSessionLifecycle(rt, { type: "ended", session: edit(true), how: "saved" });

        expect(useEventsEditingStore.getState().isNew).toBe(false);
        expect(useEventsEditingStore.getState().defaultLayerId).toBe("layer-a");
    });

    it("does not pre-fill a new event on a remote source", () => {
        useEventsEditingStore.getState().actions.setDefaultLayerId("layer-a");

        emitSessionLifecycle(rt, { type: "edit-started", session: edit(true, true, "layer-b") });
        expect(overlay()).toEqual({});
        expect(useEventsEditingStore.getState().isNew).toBe(false);
    });

    it("drops a default layer the user no longer has", () => {
        useEventsEditingStore.getState().actions.setDefaultLayerId("layer-a");
        myLayerIds = ["layer-b"];

        emitSessionLifecycle(rt, { type: "edit-started", session: edit(true) });
        expect(overlay()).toEqual({});
        expect(useEventsEditingStore.getState().defaultLayerId).toBeNull();
    });

    it("pre-fills nothing, and keeps the default, before the layer list loads", () => {
        useEventsEditingStore.getState().actions.setDefaultLayerId("layer-a");
        myLayerIds = undefined;

        emitSessionLifecycle(rt, { type: "edit-started", session: edit(true) });
        expect(overlay()).toEqual({});
        expect(useEventsEditingStore.getState().defaultLayerId).toBe("layer-a");
    });
});
