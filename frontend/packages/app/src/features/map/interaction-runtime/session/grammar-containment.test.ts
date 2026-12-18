// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Logger from "js-logger";
import { Point } from "@opencop/elements";
import {
    ELEMENT_STORE_ID,
    ToolError,
    createPointGrammar,
    type ToolDescriptor,
} from "@opencop/tools";

import { deriveLocks } from "../arbitration/derive/locks";
import { sessionDrawHints } from "./derive/draw-hints";
import { pluginOwner } from "~/features/contributions/contribution-guard";
import { getInteractionState } from "./interaction.store";
import { activate, resetInteraction } from "./commands";
import { attachHost } from "../host";
import { fakeHost } from "~/test/interaction-runtime-harness";
import { getTool, registerTool } from "~/test/registries";
import { testRuntime } from "~/test/host";
import type { InteractionRuntime } from "~/features/map/interaction-runtime/contract";

/** The runtime this test runs on: its own, fresh per test. */
let rt: InteractionRuntime;
beforeEach(() => {
    rt = testRuntime();
});

/**
 * A throwing tool `grammar` factory is contained, and the two reasons it can throw stay
 * distinguishable.
 *
 * A params-derived `grammar` is contributed code fed the operator's current params, so a
 * throw is a question of blame, not just of recovery:
 *
 * - `ToolError` is the contract's declared refusal ("no drawable tool for these
 *   params"). Expected; the session refuses and nothing is reported.
 * - anything else is a defect in the subject. Contained and attributed to the
 *   tool, never rethrown — the nearest boundary above the interaction runtime is
 *   `MapView`, so escaping here replaces the whole map because one tool is broken.
 */

const THROWN = "tool grammar exploded";

/** A tool whose grammar throws `error`, registered by the `mil-symbols` plugin. */
function registerThrowingTool(id: string, error: unknown): void {
    registerTool(
        {
            id,
            produces: { store: ELEMENT_STORE_ID, type: "point" },
            draw: {
                grammar: () => {
                    throw error;
                },
            },
        } satisfies ToolDescriptor,
        pluginOwner("opencop.mil-symbols"),
    );
}

let errors: string[];
let unconfigure: () => void;

beforeEach(() => {
    errors = [];
    vi.spyOn(Logger.get("plugins"), "error").mockImplementation((...args: unknown[]) => {
        errors.push(args.map(String).join(" "));
    });
    resetInteraction(rt);
    unconfigure = attachHost(rt, fakeHost().host);
});

afterEach(() => {
    resetInteraction(rt);
    unconfigure();
    vi.restoreAllMocks();
});

describe("a throwing tool grammar factory is contained", () => {
    it("does not let a non-ToolError escape the command", () => {
        registerThrowingTool("brokenTool", new Error(THROWN));

        // Escaping here reaches `MapView`'s boundary and replaces the whole map.
        expect(() => activate(rt, "opencop.mil-symbols:brokenTool")).not.toThrow();
    });

    it("refuses instead of opening a session with nothing bound to it", () => {
        registerThrowingTool("brokenTool", new Error(THROWN));

        const result = activate(rt, "opencop.mil-symbols:brokenTool");

        expect(result).toMatchObject({ ok: false });
        expect(getInteractionState(rt).session.kind).toBe("idle");
    });

    it("reports a defect as a contained contribution failure, attributed to the tool", () => {
        registerThrowingTool("brokenTool", new Error(THROWN));

        activate(rt, "opencop.mil-symbols:brokenTool");

        const reported = errors.find((e) => e.includes("contribution"));
        expect(reported).toBeDefined();
        // Owner and phase, not the host frame it happened to throw in.
        expect(reported).toContain("opencop.mil-symbols:opencop.mil-symbols:brokenTool:grammar");
    });

    it("reports a factory that returns no grammar as a defect, and refuses", () => {
        registerTool(
            {
                id: "emptyTool",
                produces: { store: ELEMENT_STORE_ID, type: "point" },
                // An untrusted plugin is not held to the types.
                draw: { grammar: () => undefined as never },
            },
            pluginOwner("opencop.mil-symbols"),
        );

        expect(activate(rt, "opencop.mil-symbols:emptyTool")).toMatchObject({ ok: false });
        expect(getInteractionState(rt).session.kind).toBe("idle");
        expect(errors.find((e) => e.includes("contribution"))).toContain("emptyTool:grammar");
    });

    it("treats a ToolError as an expected refusal, not a defect", () => {
        registerThrowingTool("refusingTool", new ToolError("no drawable tool"));

        const result = activate(rt, "opencop.mil-symbols:refusingTool");

        expect(result).toMatchObject({ ok: false });
        expect(getInteractionState(rt).session.kind).toBe("idle");
        expect(errors.filter((e) => e.includes("contribution"))).toHaveLength(0);
    });

    it("leaves an already-open session untouched when the new tool's grammar throws", () => {
        registerTool({
            id: "goodTool",
            produces: { store: ELEMENT_STORE_ID, type: "point" },
            draw: {
                grammar: createPointGrammar({
                    create: (cursor) => Point.create({ position: cursor }),
                }),
            },
        } satisfies ToolDescriptor);
        registerThrowingTool("brokenTool", new Error(THROWN));

        expect(activate(rt, "goodTool")).toEqual({ ok: true });
        activate(rt, "opencop.mil-symbols:brokenTool");

        // The broken activation aborted the previous session before resolving the
        // grammar, so the runtime lands on idle rather than a half-switched state.
        expect(getInteractionState(rt).session.kind).toBe("idle");
    });
});

describe("a tool grammar factory", () => {
    it("runs once per epoch: activation resolves it, and every later reader reuses it", () => {
        const factory = vi.fn(() =>
            createPointGrammar({ create: (cursor) => Point.create({ position: cursor }) }),
        );
        registerTool({
            id: "countedTool",
            produces: { store: ELEMENT_STORE_ID, type: "point" },
            draw: { grammar: factory },
        } satisfies ToolDescriptor);

        expect(activate(rt, "countedTool")).toEqual({ ok: true });
        const { session } = getInteractionState(rt);
        const resolve = () => getTool("countedTool");
        for (let frame = 0; frame < 3; frame++) {
            deriveLocks(rt, session, resolve, { hoveringElement: false });
            sessionDrawHints(rt, session, resolve);
        }

        expect(factory).toHaveBeenCalledTimes(1);
    });
});
