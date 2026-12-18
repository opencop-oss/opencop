// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, expectTypeOf, it } from "vitest";
import type { ContributionContext, PluginContributionContext } from "./contribution-context.ts";
import { createContributionRecorder } from "./validation/recorder.ts";

/**
 * Compile-time checks, enforced by `npm run typecheck`: a plugin's context is the native one,
 * so every member it has is the native member itself.
 */
describe("PluginContributionContext", () => {
    it("is the native context: every member is plugin-facing", () => {
        expectTypeOf<PluginContributionContext>().toEqualTypeOf<ContributionContext>();
    });

    it("returns each registration's disposer, as the native context does", () => {
        expectTypeOf<ReturnType<PluginContributionContext["registerTool"]>>().toEqualTypeOf<
            () => void
        >();
    });
});

describe("a gate", () => {
    it("hands its install the members the install's context has", () => {
        const recorder = createContributionRecorder();
        let gatedMembers: string[] = [];
        recorder.ctx.whileAvailable("feature", (gated) => {
            gatedMembers = Object.keys(gated).sort();
        });
        const live = {
            whileAvailable: (_feature: string, turnOn: (gated: ContributionContext) => void) => {
                turnOn(live as never);
                return () => undefined;
            },
        };

        recorder.commit(live as never, (dispose) => dispose);

        expect(gatedMembers).toEqual(Object.keys(recorder.ctx).sort());
    });
});
