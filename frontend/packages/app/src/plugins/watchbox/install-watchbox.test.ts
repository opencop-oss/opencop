// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import Logger from "js-logger";
import { noop } from "lodash";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ContributionContext } from "@opencop/contributions";

import {
    createFeatureAvailability,
    whileAvailableOn,
    type Registrations,
} from "@opencop/contributions/host";
import { nativeOwner } from "~/features/contributions/contribution-guard";
import { installWatchbox, WATCHBOX_ALERTS_SERVICE_ID } from "./install-watchbox";

import { WATCHBOX_STORE_ID } from "./watchbox.store";
import { WATCHBOX_PANEL_ID, WATCHBOX_TOOL_ID } from "./watchbox-ids.const";

/** The ids the host stores watchbox's tool, panel, store and service under. */
const TOOL = `opencop.watchbox:${WATCHBOX_TOOL_ID}`;
const PANEL = `opencop.watchbox:${WATCHBOX_PANEL_ID}`;
const STORE = `opencop.watchbox:${WATCHBOX_STORE_ID}`;
import { createWatchboxPanelStore } from "./watchbox-panel.store";
import { createWatchboxMuteStore, WATCHBOX_MUTE_STORAGE_KEY } from "./watchbox-mute.store";
import type { StorePickTarget } from "@opencop/contributions";
import { createTestHost } from "@opencop/plugin-sdk/testing";
import { getTool } from "~/test/registries";
import { testHost } from "~/test/host";

/** Watchbox's live context on the test's host: one object per test, so a spy on it holds. */
let context: ReturnType<ReturnType<typeof testHost>["contextFor"]>;
beforeEach(() => {
    context = testHost().contextFor(nativeOwner("opencop.watchbox"));
});
const watchboxContext = () => context;

// Spied so a test can reach the state each turn on makes.
vi.mock("./watchbox-panel.store", async (importOriginal) => {
    const actual = await importOriginal<typeof import("./watchbox-panel.store")>();
    return { ...actual, createWatchboxPanelStore: vi.fn(actual.createWatchboxPanelStore) };
});
vi.mock("./watchbox-mute.store", async (importOriginal) => {
    const actual = await importOriginal<typeof import("./watchbox-mute.store")>();
    return { ...actual, createWatchboxMuteStore: vi.fn(actual.createWatchboxMuteStore) };
});

/**
 * Availability is registration: the watchbox drawing, click, panel and tool exist
 * in the registries exactly while the backend reports the feature on. The test
 * gives the context a gate over in-memory features, so it drives the flag directly.
 */

/** `ctx` with a gate over `features`, as the host builds one. */
function gatedOn(ctx: Registrations, features: ReturnType<typeof createFeatureAvailability>) {
    return {
        ...ctx,
        whileAvailable: whileAvailableOn(
            ctx,
            features,
            testHost().registries.containment,
            nativeOwner("opencop.watchbox"),
        ),
    } satisfies ContributionContext;
}

const disposers: (() => void)[] = [];

/** Install against in-memory features; disposed after each test. */
function install() {
    const features = createFeatureAvailability();
    const dispose = installWatchbox(gatedOn(watchboxContext(), features));
    disposers.push(dispose);
    return {
        flag: { report: (on: boolean) => features.set("watchbox", on) },
        dispose,
    };
}

beforeEach(() => undefined);
afterEach(() => {
    disposers.splice(0).forEach((dispose) => dispose());
});

describe("installWatchbox", () => {
    it("holds its own namespace while installed, whatever the feature reports, and releases it", () => {
        const { dispose } = install();
        expect(testHost().registries.translations.holderOf("watchbox")).toBe("opencop.watchbox");

        dispose();

        expect(testHost().registries.translations.holderOf("watchbox")).toBeUndefined();
    });

    it("runs its alerts service only while the feature is on, and removes it", () => {
        const services = () =>
            testHost()
                .registries.backgroundServices.getEntries()
                .map(({ ownerId, service }) => [ownerId, service.id]);
        const { flag, dispose } = install();
        expect(services()).toEqual([]);

        flag.report(true);
        expect(services()).toEqual([
            ["opencop.watchbox", `opencop.watchbox:${WATCHBOX_ALERTS_SERVICE_ID}`],
        ]);

        flag.report(false);
        expect(services()).toEqual([]);

        flag.report(true);
        dispose();
        expect(services()).toEqual([]);
    });

    it("keeps a mute across a turn off and on: the next turn's mutes load the saved ones", () => {
        const created = vi.mocked(createWatchboxMuteStore);
        localStorage.removeItem(WATCHBOX_MUTE_STORAGE_KEY);
        created.mockClear();
        const { flag } = install();

        flag.report(true);
        const first = created.mock.results[0].value as ReturnType<typeof createWatchboxMuteStore>;
        first.getState().actions.setMuted("user-1", "w1", true);
        flag.report(false);
        flag.report(true);

        expect(created).toHaveBeenCalledTimes(2);
        const second = created.mock.results[1].value as ReturnType<typeof createWatchboxMuteStore>;
        expect(second).not.toBe(first);
        expect(second.getState().actions.isMuted("user-1", "w1")).toBe(true);
        localStorage.removeItem(WATCHBOX_MUTE_STORAGE_KEY);
    });

    it("registers the tool when the feature is on and deregisters it when it turns off", () => {
        const { flag } = install();
        expect(getTool(TOOL)).toBeUndefined();

        flag.report(true);
        expect(getTool(TOOL)?.id).toBe(TOOL);

        flag.report(false);
        expect(getTool(TOOL)).toBeUndefined();
    });

    it("lists its mapbar panel while the feature is on, and removes it when it turns off", () => {
        const panelIds = () =>
            testHost()
                .registries.panels.getEntries()
                .map(({ ownerId, panel }) => [ownerId, panel.id]);
        const { flag } = install();
        expect(panelIds()).toEqual([]);

        flag.report(true);
        expect(panelIds()).toEqual([["opencop.watchbox", PANEL]]);

        flag.report(false);
        expect(panelIds()).toEqual([]);
    });

    it("registers the click response under the store id with the tool and withdraws it with it", () => {
        const withdraw = vi.fn();
        const registerPickResponse = vi
            .spyOn(watchboxContext(), "registerPickResponse")
            .mockReturnValue(withdraw);
        const { flag } = install();

        flag.report(true);
        expect(registerPickResponse).toHaveBeenCalledTimes(1);
        expect(registerPickResponse.mock.calls[0][0]).toBe(WATCHBOX_STORE_ID);
        expect(withdraw).not.toHaveBeenCalled();

        flag.report(false);
        expect(withdraw).toHaveBeenCalledTimes(1);
        registerPickResponse.mockRestore();
    });

    it("starts each turn on with nothing selected or hidden, and the click writes the new turn's state", () => {
        const created = vi.mocked(createWatchboxPanelStore);
        const clickOn = (key: string): StorePickTarget => ({
            screen: { x: 0, y: 0 },
            hit: { responseId: STORE, ref: { type: STORE, key } },
            elements: [],
        });
        const click = (key: string) =>
            testHost()
                .registries.pickResponses.entries()
                .find(([id]) => id === STORE)?.[1]
                .onClick(clickOn(key));
        created.mockClear();
        const { flag } = install();

        flag.report(true);
        click("w1");
        const first = created.mock.results[0].value as ReturnType<typeof createWatchboxPanelStore>;
        first.getState().setHideDisabled(true);
        expect(first.getState().selected).toBe("w1");

        flag.report(false);
        flag.report(true);

        expect(created).toHaveBeenCalledTimes(2);
        const second = created.mock.results[1].value as ReturnType<typeof createWatchboxPanelStore>;
        expect(second.getState().selected).toBeNull();
        expect(second.getState().hideDisabled).toBe(false);
        click("w2");
        expect(second.getState().selected).toBe("w2");
        expect(first.getState().selected).toBe("w1");
    });

    // The flag can be on at install (`subscribeFeature` reports the cached
    // answer synchronously) or turn on later; a refusal must leave nothing registered in both.
    it.each([
        ["turns on after install", false],
        ["is already on at install", true],
    ])("a registration refused when the flag %s leaves nothing registered", (_, onAtInstall) => {
        vi.spyOn(Logger.get("plugins"), "error").mockImplementation(noop);
        const features = createFeatureAvailability();
        if (onAtInstall) features.set("watchbox", true);
        const refusing = gatedOn(
            {
                ...watchboxContext(),
                registerTool: () => {
                    throw new Error("refused");
                },
            },
            features,
        );
        disposers.push(
            testHost().natives.install(
                [{ id: "opencop.watchbox", install: (ctx) => installWatchbox(ctx) }],
                () => refusing,
            ),
        );

        if (!onAtInstall) features.set("watchbox", true);

        // The tool registers last, so what registered before it is rolled back.
        expect(getTool(TOOL)).toBeUndefined();
        expect(
            testHost()
                .registries.pickResponses.entries()
                .map(([id]) => id),
        ).not.toContain(STORE);
        expect(testHost().registries.pipelines.getEntries()).toEqual([]);
        expect(testHost().registries.panels.getEntries()).toEqual([]);
        vi.restoreAllMocks();
    });

    it("the disposer removes the tool and stops following the flag", () => {
        const { flag, dispose } = install();
        flag.report(true);

        dispose();
        expect(getTool(TOOL)).toBeUndefined();

        flag.report(false);
        flag.report(true);
        expect(getTool(TOOL)).toBeUndefined();
    });

    it("removes the tool before the panel, so a running session ends while its panel is listed", () => {
        const { flag } = install();
        flag.report(true);
        const panelListedAtToolRemoval: boolean[] = [];
        const stop = testHost().registries.tools.subscribe(() => {
            if (!getTool(TOOL))
                panelListedAtToolRemoval.push(
                    testHost()
                        .registries.panels.getEntries()
                        .some(({ panel }) => panel.id === PANEL),
                );
        });

        flag.report(false);
        stop();

        expect(panelListedAtToolRemoval).toEqual([true]);
    });
});

describe("installWatchbox in a test host", () => {
    const install = () => createTestHost({ id: "opencop.watchbox", install: installWatchbox });
    const registered = (host: ReturnType<typeof install>) => ({
        tool: host.contributions.tools.get(TOOL) !== undefined,
        panels: host.contributions.panels.getEntries().map(({ panel }) => panel.id),
        services: host.contributions.backgroundServices
            .getEntries()
            .map(({ service }) => service.id),
        pipelines: host.contributions.pipelines.getEntries().map(({ pipeline }) => pipeline.id),
        pickResponses: host.contributions.pickResponses.entries().map(([id]) => id),
    });
    const none = { tool: false, panels: [], services: [], pipelines: [], pickResponses: [] };
    const all = {
        tool: true,
        panels: [PANEL],
        services: [`opencop.watchbox:${WATCHBOX_ALERTS_SERVICE_ID}`],
        // One id: the pipeline's store and the pick on its objects.
        pipelines: [STORE],
        pickResponses: [STORE],
    };

    it("registers its gated contributions exactly while the feature is on, and leaves nothing on uninstall", () => {
        const host = install();
        expect(host.problems).toEqual([]);
        expect(registered(host)).toEqual(none);

        host.features.set("watchbox", true);
        expect(registered(host)).toEqual(all);

        host.features.set("watchbox", false);
        expect(registered(host)).toEqual(none);

        host.features.set("watchbox", true);
        // The test host's own check fails the test if anything is left registered.
        host.uninstall();
    });

    it("clears the turn's selection on a selection act from the host", () => {
        const created = vi.mocked(createWatchboxPanelStore);
        created.mockClear();
        const host = install();
        host.features.set("watchbox", true);
        const panel = created.mock.results[0].value as ReturnType<typeof createWatchboxPanelStore>;
        panel.getState().select("w1");

        host.selectionActs.emit({ kind: "dismissed" });

        expect(panel.getState().selected).toBeNull();
        host.uninstall();
    });
});
