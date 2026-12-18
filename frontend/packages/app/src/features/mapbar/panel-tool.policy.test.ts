// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it, beforeEach } from "vitest";
import { act } from "~/test";
import { nativeOwner } from "~/features/contributions/contribution-guard";

import { getInteractionState } from "~/features/map/interaction-runtime/session/interaction.store";
import { resetInteractionForTest, setSessionForTest } from "~/test/interaction";
import { useMapbarStore } from "./mapbar.store";
import { attachPanelToolPolicy } from "./panel-tool.policy";
import { testHost } from "~/test/host";
import { testRuntime } from "~/test/host";
import type { InteractionRuntime } from "~/features/map/interaction-runtime/contract";

/** The runtime this test runs on: its own, fresh per test. */
let rt: InteractionRuntime;
beforeEach(() => {
    rt = testRuntime();
});

const disposers: (() => void)[] = [];

/** A panel holding `toolId`'s controls, and `toolId`'s draw running. */
function setup({ toolId = "tool", running = "opencop.acme:tool" } = {}) {
    disposers.push(
        testHost().registries.panels.register(nativeOwner("opencop.acme"), {
            id: "acme",
            labelKey: "mapbar.settings",
            Icon: () => null,
            Content: () => null,
            toolId,
        }),
        attachPanelToolPolicy(rt, testHost().registries.panels),
    );
    act(() => useMapbarStore.getState().openPanel("opencop.acme:acme"));
    act(() =>
        setSessionForTest({
            kind: "draw",
            descriptorId: running,
            epoch: 1,
            params: {},
            custody: false,
            locked: 0,
            draft: null,
        }),
    );
}
const sessionKind = () => getInteractionState(rt).session.kind;

afterEach(() => {
    for (const dispose of disposers.splice(0).reverse()) dispose();
    act(() => useMapbarStore.getState().closePanel());
    act(() => resetInteractionForTest());
});

describe("attachPanelToolPolicy", () => {
    it("ends the declared tool's session when its panel closes", () => {
        setup();

        act(() => useMapbarStore.getState().closePanel());

        expect(sessionKind()).toBe("idle");
    });

    it("closes its panel, and ends its tool's session, before the panel is unregistered", () => {
        setup();
        const [removePanel] = disposers.splice(0, 1);

        act(() => removePanel());

        expect(useMapbarStore.getState().sidebarPanel).toBe("");
        expect(sessionKind()).toBe("idle");
    });

    it("ends it when another panel replaces its panel", () => {
        setup();

        act(() => useMapbarStore.getState().openPanel("settings"));

        expect(sessionKind()).toBe("idle");
    });

    it("leaves another tool's session alone", () => {
        setup({ running: "other.tool" });

        act(() => useMapbarStore.getState().closePanel());

        expect(sessionKind()).toBe("draw");
    });
});
