// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { QueryClient } from "@tanstack/react-query";
import { noop } from "lodash";
import {
    createNativeTestHost,
    createTestHostCore,
    type CapabilityOverrides,
    type TestHost,
    type TestHostOptions,
} from "./test-host.tsx";
import {
    NATIVE_OWNER_IDS,
    type ManifestProblem,
    type Problem,
} from "@opencop/contributions/validation";
import i18next from "i18next";
import {
    createHost,
    createInMemoryHostServices,
    createFeatureAvailability,
    createSelectionActs,
    createPanelSwitch,
    OWNER_COMPOSITION,
    PluginManager,
    type PluginRecord,
} from "@opencop/contributions/host";
import type { TranslationContribution } from "@opencop/contributions";
import type { PluginModule } from "@opencop/contributions/plugin";

/** Everything the host would refuse a plugin for: its manifest, and its contributions. */
export type PluginProblem = ManifestProblem | Problem;

export interface PluginCheckOptions {
    /**
     * The host's own bundles the plugin reads, beside the ones it contributes itself,
     * registered as the host's. A namespace the host already holds is refused.
     */
    readonly translations?: readonly TranslationContribution[];
}

export interface PluginTestHostOptions extends PluginCheckOptions {
    readonly plugin: PluginModule;
    /** Capability values for every render, over the test values. */
    readonly capabilities?: CapabilityOverrides;
}

/**
 * A test host with a plugin loaded by the host's own plugin manager. `problems` is
 * everything the host refused it for — so `expect(host.problems).toEqual([])` is the
 * plugin's whole self-check — and a refused plugin registers nothing, as on the host.
 */
export interface PluginTestHost extends Omit<TestHost, "problems"> {
    readonly problems: readonly PluginProblem[];
    /** The manager's record of the load: its status and, when it failed, why. */
    readonly record: PluginRecord;
}

/** A load the manager refused for no rule — an `install` that threw, a version mismatch. */
function refusedWithoutProblem(record: PluginRecord): boolean {
    return (
        record.status !== "active" &&
        !record.problems.some((problem) => problem.severity === "error")
    );
}

/**
 * Every problem the host would refuse `plugin` for, without rendering anything: the
 * plugin's own CI check, run by the host's plugin manager. A plugin with none is one
 * the host loads. Throws for a load refused for no rule (an `install` that threw), and
 * for an uninstall that threw — the plugin's `uninstall` or an undo.
 */
export function validatePlugin(
    plugin: PluginModule,
    { translations = [] }: PluginCheckOptions = {},
): PluginProblem[] {
    // A real host, as the test host builds, without rendering: what the host would refuse
    // includes what its registries refuse, not only what the manager's rules do.
    const i18n = i18next.createInstance();
    void i18n.init({ lng: "en", resources: {}, initAsync: false });
    const host = createHost({
        containment: { log: { error: noop, warn: noop } },
        i18n,
        translations,
        panelSwitch: createPanelSwitch(),
        features: createFeatureAvailability(),
        selectionActs: createSelectionActs(),
        queryClient: new QueryClient(),
        services: createInMemoryHostServices(),
        ...OWNER_COMPOSITION,
    });
    const manager = new PluginManager(host.pluginRegistrar({ reservedOwnerIds: NATIVE_OWNER_IDS }));
    const record = manager.load(plugin);
    const undone = manager.unload(plugin.manifest.id);
    if (refusedWithoutProblem(record)) throw new Error(`${plugin.manifest.id}: ${record.error}`);
    if (undone.length > 0)
        throw new AggregateError(undone, `${plugin.manifest.id}: uninstall threw`);
    return [...record.problems];
}

/**
 * Load `plugin` into a fresh test host through the host's own plugin manager: its
 * manifest and version checked, `install` recorded, every contribution checked as a set,
 * and — only if nothing was refused — registered by the host's registrars into the test
 * host's instances of the host's registries, and contained. Call it inside a test or a `beforeEach`.
 */
function createPluginTestHost(options: PluginTestHostOptions): PluginTestHost {
    const { plugin, capabilities, translations = [] } = options;
    const pluginId = plugin.manifest.id;
    let record!: PluginRecord;

    const core = createTestHostCore({
        id: pluginId,
        ownerKind: "plugin",
        translations,
        capabilities,
        attach: ({ host, fail }) => {
            const manager = new PluginManager(
                host.pluginRegistrar({ reservedOwnerIds: NATIVE_OWNER_IDS }),
            );
            record = manager.load(plugin);
            if (refusedWithoutProblem(record)) fail(`${pluginId}:load`, new Error(record.error));
            return { dispose: () => manager.unload(pluginId), problems: () => [] };
        },
    });

    return {
        get problems() {
            return [...record.problems, ...core.problems];
        },
        get record() {
            return record;
        },
        contributions: core.contributions,
        services: core.services,
        features: core.features,
        selectionActs: core.selectionActs,
        get capabilities() {
            return core.capabilities;
        },
        get failures() {
            return core.failures;
        },
        takeFailures: core.takeFailures,
        i18n: core.i18n,
        setLocale: core.setLocale,
        update: core.update,
        render: core.render,
        renderHook: core.renderHook,
        uninstall: core.uninstall,
    };
}

/**
 * A fresh test host, the host's own code on test instances: `{ plugin }` loads a plugin
 * through the host's plugin manager; `{ id, install }` installs a native subject through
 * the host's native installer. Call it inside a test or a `beforeEach`.
 */
export function createTestHost(options: PluginTestHostOptions): PluginTestHost;
export function createTestHost(options: TestHostOptions): TestHost;
export function createTestHost(
    options: PluginTestHostOptions | TestHostOptions,
): PluginTestHost | TestHost {
    return "plugin" in options ? createPluginTestHost(options) : createNativeTestHost(options);
}
