// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { kits, type ToolDescriptor } from "@opencop/tools";

import { getInteractionState, type Session } from "./interaction.store";
import { resetInteractionForTest, setSessionForTest } from "~/test/interaction";
import { createInteractionEnvironment } from "~/features/map/interaction-environment";
import { attachRegistryWatch } from "./registry-watch";
import { noop } from "lodash";

import { nativeOwner } from "~/features/contributions/contribution-guard";
import { subscribeInteraction } from "./interaction.store";
import { registerTool } from "~/test/registries";
import { testHost } from "~/test/host";
import { testRuntime } from "~/test/host";
import type { InteractionRuntime } from "~/features/map/interaction-runtime/contract";

/** The runtime this test runs on: its own, fresh per test. */
let rt: InteractionRuntime;
beforeEach(() => {
    rt = testRuntime();
});

const fixture: ToolDescriptor = {
    id: "fixtureTool",
    produces: { store: "fixtures" },
    draw: kits.point,
};
const other: ToolDescriptor = {
    id: "otherTool",
    produces: { store: "fixtures" },
    draw: kits.point,
};

/** A draw session waiting for its first click. */
function armed(descriptorId: string): Session {
    return {
        kind: "draw",
        descriptorId,
        epoch: 1,
        params: {},
        custody: false,
        draft: null,
        locked: 0,
    };
}

let detach: () => void;

beforeEach(() => {
    resetInteractionForTest();
    detach = attachRegistryWatch(rt, createInteractionEnvironment(testHost()));
});

afterEach(() => {
    detach();
    resetInteractionForTest();
});

describe("registry watch", () => {
    it("exits a session whose descriptor is deregistered", () => {
        const dispose = registerTool(fixture);
        setSessionForTest(armed(fixture.id));

        dispose();

        expect(getInteractionState(rt).session.kind).toBe("idle");
    });

    it("leaves the session alone when a different descriptor is deregistered", () => {
        registerTool(fixture);
        const disposeOther = registerTool(other);
        setSessionForTest(armed(fixture.id));

        disposeOther();

        expect(getInteractionState(rt).session).toEqual(armed(fixture.id));
    });

    it("exits a session whose product's pipeline is about to be deregistered, while the tool still resolves", () => {
        const owner = nativeOwner("opencop.fixture");
        const removePipeline = testHost().registries.pipelines.register(owner, {
            id: "drafts",
            create: () => ({ initialize: noop, dispose: noop }),
        });
        const removeTool = testHost().registries.tools.register(owner, {
            id: "drafter",
            draw: kits.point,
            produces: { store: "drafts" },
        });
        let toolResolvedAtExit: boolean | undefined;
        const unsubscribe = subscribeInteraction(rt, ({ session }) => {
            if (session.kind === "idle")
                toolResolvedAtExit =
                    testHost().registries.tools.get("opencop.fixture:drafter") !== undefined;
        });
        setSessionForTest(armed("opencop.fixture:drafter"));

        removePipeline();

        expect(getInteractionState(rt).session.kind).toBe("idle");
        expect(toolResolvedAtExit).toBe(true);
        unsubscribe();
        removeTool();
    });

    it("does nothing while idle", () => {
        const dispose = registerTool(fixture);
        dispose();
        expect(getInteractionState(rt).session.kind).toBe("idle");
    });
});
