// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from "vitest";
import type { ContributionContext } from "../contribution-context.ts";
import { nativeOwner } from "../containment/index.ts";
import { createFeatureAvailability, whileAvailableOn } from "./while-available.ts";
import type { Registrations } from "./wrap-registrations.ts";

/** A context whose registrations append to `held` and remove themselves on dispose. */
function setup() {
    const held: string[] = [];
    const add = (entry: string) => {
        held.push(entry);
        return () => {
            held.splice(held.indexOf(entry), 1);
        };
    };
    const registrations = {
        registerTool: (tool: { id: string }) => add(`tool:${tool.id}`),
        registerPanel: (panel: { id: string }) => add(`panel:${panel.id}`),
        registerPickResponse: (id: string) => add(`pick:${id}`),
    } as unknown as Registrations;
    const features = createFeatureAvailability();
    const reportContributionFailure = vi.fn();
    const whileAvailable = whileAvailableOn(
        registrations,
        features,
        { reportContributionFailure },
        nativeOwner("opencop.a"),
    );
    return { held, features, reportContributionFailure, whileAvailable };
}

const tool = (id: string) => ({ id }) as Parameters<ContributionContext["registerTool"]>[0];
const panel = (id: string) => ({ id }) as Parameters<ContributionContext["registerPanel"]>[0];

describe("whileAvailableOn", () => {
    it("holds what install registers exactly while the feature is available", () => {
        const { held, features, whileAvailable } = setup();
        whileAvailable("f", (gated) => {
            gated.registerPanel(panel("p"));
            gated.registerTool(tool("t"));
        });
        expect(held).toEqual([]);

        features.set("f", true);
        expect(held).toEqual(["panel:p", "tool:t"]);

        features.set("f", false);
        expect(held).toEqual([]);

        features.set("f", true);
        expect(held).toEqual(["panel:p", "tool:t"]);
    });

    it("removes newest first", () => {
        const features = createFeatureAvailability();
        const order: string[] = [];
        const registrations = {
            registerPanel: () => () => order.push("panel"),
            registerTool: () => () => order.push("tool"),
        } as unknown as Registrations;
        const gate = whileAvailableOn(
            registrations,
            features,
            { reportContributionFailure: vi.fn() },
            nativeOwner("opencop.a"),
        );
        gate("f", (gated) => {
            gated.registerPanel(panel("p"));
            gated.registerTool(tool("t"));
        });
        features.set("f", true);

        features.set("f", false);

        expect(order).toEqual(["tool", "panel"]);
    });

    it("installs at the call when the feature is already available, and the disposer removes it", () => {
        const { held, features, whileAvailable } = setup();
        features.set("f", true);

        const close = whileAvailable("f", (gated) => void gated.registerTool(tool("t")));
        expect(held).toEqual(["tool:t"]);

        close();
        expect(held).toEqual([]);
        features.set("f", false);
        features.set("f", true);
        expect(held).toEqual([]);
    });

    it("rethrows a throw at the call, leaving nothing registered and nothing subscribed", () => {
        const { held, features, whileAvailable } = setup();
        features.set("f", true);
        const install = vi.fn((gated: ContributionContext) => {
            gated.registerTool(tool("t"));
            throw new Error("broke");
        });

        expect(() => whileAvailable("f", install)).toThrow("broke");
        expect(held).toEqual([]);

        features.set("f", false);
        features.set("f", true);
        expect(install).toHaveBeenCalledOnce();
    });

    it("reports a throw on a later turn on for the owner, leaving nothing, and tries again on the next", () => {
        const { held, features, reportContributionFailure, whileAvailable } = setup();
        let broken = true;
        whileAvailable("f", (gated) => {
            gated.registerTool(tool("t"));
            if (broken) throw new Error("broke");
        });

        features.set("f", true);
        expect(held).toEqual([]);
        expect(reportContributionFailure).toHaveBeenCalledWith(
            expect.objectContaining({ owner: nativeOwner("opencop.a"), contribution: "feature/f" }),
            expect.objectContaining({ message: "broke" }),
        );

        broken = false;
        features.set("f", false);
        features.set("f", true);
        expect(held).toEqual(["tool:t"]);
    });

    it("undoes what install registers after the feature turned off while it ran", () => {
        const { held, features, whileAvailable } = setup();
        whileAvailable("f", (gated) => {
            gated.registerPanel(panel("p"));
            features.set("f", false);
            gated.registerTool(tool("t"));
        });

        features.set("f", true);

        expect(held).toEqual([]);
    });

    it("refuses, and reports, a registration on the gated context after the feature turned off", () => {
        const { held, features, reportContributionFailure, whileAvailable } = setup();
        let kept: ContributionContext | undefined;
        const close = whileAvailable("f", (gated) => {
            kept = gated;
        });
        features.set("f", true);
        features.set("f", false);

        kept?.registerTool(tool("late"));
        expect(held).toEqual([]);
        expect(reportContributionFailure).toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({
                message: expect.stringMatching(/after the feature turned off/),
            }),
        );

        close();
        expect(held).toEqual([]);
    });

    it("refuses a gate inside the gate", () => {
        const { features, reportContributionFailure, whileAvailable } = setup();
        whileAvailable("f", (gated) => void gated.whileAvailable("g", vi.fn()));

        features.set("f", true);

        expect(reportContributionFailure).toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({ message: expect.stringMatching(/inside its gate/) }),
        );
    });
});

describe("createFeatureAvailability with a declared list", () => {
    it("refuses a feature the host does not declare, as the app does", () => {
        const features = createFeatureAvailability({ declared: ["watchbox"] });

        expect(() => features.subscribe("watchbx", () => undefined)).toThrow(
            /"watchbx" is not a runtime feature this host declares/,
        );
        expect(() => features.set("watchbx", true)).toThrow();
    });

    it("serves a declared feature", () => {
        const features = createFeatureAvailability({ declared: ["watchbox"] });
        const heard: boolean[] = [];

        features.subscribe("watchbox", (on) => heard.push(on));
        features.set("watchbox", true);

        expect(heard).toEqual([false, true]);
    });
});
