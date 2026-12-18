// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { noop } from "lodash";
import type { PanelContribution } from "../panel.ts";
import { createContainment, nativeOwner } from "../containment/index.ts";
import { createPanelRegistry, createPanelSwitch } from "./panels.ts";

const A = nativeOwner("opencop.a");
const B = nativeOwner("opencop.b");

function setup() {
    const registry = createPanelRegistry({
        containment: createContainment({ log: { error: noop, warn: noop } }),
        environment: { translationExists: (key) => key === "a:label" },
    });
    const panelSwitch = createPanelSwitch(["settings"]);
    return { registry, panelSwitch };
}

const panel = (id: string): PanelContribution => ({
    id,
    labelKey: "a:label",
    Icon: () => null,
    Content: () => null,
});

describe("createPanelRegistry", () => {
    it("refuses a panel id its owner already holds, naming the holder", () => {
        const { registry } = setup();
        registry.register(A, panel("alerts"));

        expect(() => registry.register(A, panel("alerts"))).toThrow(
            /"opencop.a:alerts" is already held by "opencop.a"/,
        );
    });

    it("stores each owner's short id under its owner, so two owners never collide", () => {
        const { registry } = setup();
        registry.register(A, panel("alerts"));
        registry.register(B, panel("alerts"));

        expect(registry.getEntries().map((entry) => entry.panel.id)).toEqual([
            "opencop.a:alerts",
            "opencop.b:alerts",
        ]);
    });

    it("refuses a panel id the host's mapbar holds", () => {
        const { registry } = setup();

        expect(() => registry.register(A, panel("settings"))).toThrow(
            /"settings" id is one of the mapbar's own/,
        );
    });

    it("refuses a panel whose label key does not resolve", () => {
        const { registry } = setup();

        expect(() => registry.register(A, { ...panel("alerts"), labelKey: "a:missing" })).toThrow(
            /labelKey does not resolve/,
        );
    });

    it("lets an owner open only its own panels", () => {
        const { registry, panelSwitch } = setup();
        registry.register(A, panel("alerts"));
        registry.register(B, panel("other"));

        registry.controlFor(A, panelSwitch).open("alerts");
        expect(panelSwitch.openPanelId()).toBe("opencop.a:alerts");

        expect(() => registry.controlFor(A, panelSwitch).open("opencop.b:other")).toThrow(
            /"opencop.a" has no panel "opencop.b:other"/,
        );
        expect(panelSwitch.openPanelId()).toBe("opencop.a:alerts");
    });
});
