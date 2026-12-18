// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Logger from "js-logger";
import { nativeOwner } from "~/features/contributions/contribution-guard";

import { PluginManager } from "@opencop/contributions/host";
import { definePlugin } from "@opencop/contributions/plugin";
import { installPlugins, STANDARD_PLUGIN_IDS, withPlugins } from "./plugins";
import { NATIVE_SUBJECT_IDS } from "~/features/contributions/install-built-in-subjects";
import { getAllTools, getRegisteredFilterFields, registerDetailsHeader } from "~/test/registries";
import { testHost } from "~/test/host";

// Lets one test break the native uninstall, to show the cleanup check catches it, and
// another make it report a throw, to show the uninstall surfaces it.
const broken = vi.hoisted(() => ({
    skipNativeDispose: false,
    skipped: [] as Array<() => unknown>,
    nativeDisposeThrew: [] as unknown[],
}));
// Wraps the test host's native installer, so a test can break or fail its dispose.
beforeEach(() => {
    const { natives } = testHost();
    const install = natives.install.bind(natives);
    vi.spyOn(natives, "install").mockImplementation((...args) => {
        const dispose = install(...args);
        return () => {
            if (!broken.skipNativeDispose) return [...dispose(), ...broken.nativeDisposeThrew];
            broken.skipped.push(dispose);
            return [];
        };
    });
});

/** A fake the test registers: the translation namespace `namespace`, held by a test owner. */
const holdNamespace = (namespace: string) =>
    testHost()
        .contextFor(nativeOwner("opencop.test"))
        .registerTranslations({ namespace, resources: { en: { fake: "Fake" } } });

const disposers: Array<() => void> = [];
afterEach(() => {
    for (const dispose of disposers.splice(0)) dispose();
    vi.restoreAllMocks();
});

const quietPluginLog = () =>
    vi.spyOn(Logger.get("plugins"), "error").mockImplementation(() => undefined);

describe("installPlugins", () => {
    it("installs a native and a standard plugin by id, and removes both", () => {
        const before = getAllTools().length;
        const uninstall = installPlugins(["opencop.shapes", "opencop.mil-symbols"]);

        expect(getAllTools().length).toBeGreaterThan(before);
        expect(
            getRegisteredFilterFields().some((field) =>
                field.id.startsWith("opencop.mil-symbols:"),
            ),
        ).toBe(true);

        uninstall();
        expect(getAllTools()).toHaveLength(before);
        expect(getRegisteredFilterFields()).toEqual([]);
    });

    it("installs a test's fixture plugin module beside an id, and removes both", () => {
        const fixture = definePlugin({
            manifest: { id: "test.fixture", name: "Fixture", version: "0.0.0" },
            install(ctx) {
                ctx.registerTranslations({
                    namespace: "fixture",
                    resources: { en: { greeting: "Hello" } },
                });
            },
        });
        const { translations } = testHost().registries;
        const uninstall = installPlugins(["opencop.shapes", fixture]);

        expect(translations.holderOf("fixture")).toBe("test.fixture");
        expect(translations.held()).toContain("shapes");

        uninstall();
        expect(translations.held()).not.toContain("fixture");
        expect(translations.held()).not.toContain("shapes");
    });

    it("refuses an id that names no plugin", () => {
        expect(() => installPlugins(["opencop.nowhere"])).toThrow(
            'no native or standard plugin "opencop.nowhere"',
        );
    });

    it("fails loudly when a native collides with a fake the test registered", () => {
        quietPluginLog();
        disposers.push(holdNamespace("shapes"));

        expect(() => installPlugins(["opencop.shapes"])).toThrow(
            /opencop\.shapes failed:.*translations "shapes" is held by opencop\.test/,
        );
    });

    it("fails loudly when a standard plugin collides with a fake the test registered", () => {
        disposers.push(holdNamespace("mil-symbols"));

        expect(() => installPlugins(["opencop.mil-symbols"])).toThrow(
            /opencop\.mil-symbols failed:.*"mil-symbols" is held by opencop\.test/,
        );
    });

    it("blames only what it installed: a fake registered after install is not its leak", () => {
        const uninstall = installPlugins(["opencop.shapes"]);
        disposers.push(registerDetailsHeader(nativeOwner("opencop.test"), { type: "fixture" }));
        expect(() => uninstall()).not.toThrow();
    });

    it("catches an uninstall that leaves its entries behind", () => {
        const uninstall = installPlugins(["opencop.shapes"]);
        broken.skipNativeDispose = true;
        try {
            expect(() => uninstall()).toThrow(
                expect.objectContaining({
                    errors: [
                        new Error(
                            "installPlugins: opencop.shapes left entries registered after uninstall",
                        ),
                        new Error(
                            "installPlugins: opencop.shapes left translations held after uninstall: shapes",
                        ),
                    ],
                }),
            );
        } finally {
            broken.skipNativeDispose = false;
            for (const dispose of broken.skipped.splice(0)) dispose();
        }
    });

    it("catches an uninstall that leaves a translation namespace held", () => {
        const { translations } = testHost().registries;
        const register = translations.register.bind(translations);
        const removers: Array<() => void> = [];
        // Leaks: the plugin's translations disposer is dropped, so its namespace stays held.
        vi.spyOn(translations, "register").mockImplementation((bundle, owner) => {
            removers.push(register(bundle, owner));
            return () => undefined;
        });
        const uninstall = installPlugins(["opencop.mil-symbols"]);
        try {
            expect(() => uninstall()).toThrow(
                "opencop.mil-symbols left translations held after uninstall: mil-symbols",
            );
        } finally {
            for (const remove of removers.splice(0)) remove();
        }
    });

    it("fails the uninstall with what a native disposer threw", () => {
        const uninstall = installPlugins(["opencop.shapes"]);
        const threw = new Error("native disposer threw");
        broken.nativeDisposeThrew.push(threw);
        try {
            expect(() => uninstall()).toThrow(threw);
        } finally {
            broken.nativeDisposeThrew.length = 0;
        }
    });

    it("fails the uninstall with what a plugin's uninstall threw", () => {
        const uninstall = installPlugins(["opencop.mil-symbols"]);
        const threw = new Error("plugin uninstall threw");
        const unload = PluginManager.prototype.unload;
        vi.spyOn(PluginManager.prototype, "unload").mockImplementation(function (
            this: PluginManager,
            id,
        ) {
            return [...unload.call(this, id), threw];
        });
        expect(() => uninstall()).toThrow(threw);
    });
});

describe("every plugin the app ships", () => {
    // Every key a plugin's contributions name must resolve when it registers. A string
    // missing from one locale falls back to English, which `i18n:completeness` reports.
    it("installs and uninstalls", () => {
        const installAndUninstall = () =>
            installPlugins([...NATIVE_SUBJECT_IDS, ...STANDARD_PLUGIN_IDS])();

        expect(installAndUninstall).not.toThrow();
    });
});

describe("withPlugins", () => {
    withPlugins(["opencop.mil-symbols"]);

    it("installs before each test of its describe", () => {
        expect(getRegisteredFilterFields().length).toBeGreaterThan(0);
    });
});

describe("outside a withPlugins describe", () => {
    it("has nothing installed", () => {
        expect(getRegisteredFilterFields()).toEqual([]);
    });
});
