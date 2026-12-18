// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { afterAll, afterEach, beforeAll, beforeEach } from "vitest";
import { PluginManager, type Host, type NativeSubject } from "@opencop/contributions/host";
import type { PluginModule } from "@opencop/contributions/plugin";
import type { TranslationContribution } from "@opencop/contributions";
import { nativeOwner } from "@opencop/contributions/containment";
import { nativeSubject } from "~/features/contributions/install-built-in-subjects";

import { getDetailsSurfaceEntries } from "~/features/contributions/details-registry";
import { getContextMenuEntries } from "~/features/contributions/context-menu-registry";
import { createPluginRegistrar } from "~/features/plugin-manager/plugin-registrar";
import { setDefaultRenderOwner } from "./index";
import { testHost } from "./host";

/**
 * The plugins an app test may install, by manifest id: every folder under `plugins/` this tree
 * has, found by its entry module, so no host file names a plugin and a tree without a
 * plugin's folder (the public tree) simply cannot install it. The one place app tests reach a
 * plugin: the app may not import one anywhere else, tests included.
 */
const STANDARD_PLUGINS: Readonly<Record<string, PluginModule>> = Object.fromEntries(
    Object.values(
        // eslint-disable-next-line opencop/no-plugin-source-reach -- the test harness installs whatever plugins the tree has
        import.meta.glob<PluginModule>("../../../../plugins/*/src/index.ts", {
            eager: true,
            import: "default",
        }),
    ).map((plugin) => [plugin.manifest.id, plugin]),
);

/** The id of every plugin this tree has, for a test that installs them all. */
export const STANDARD_PLUGIN_IDS: readonly string[] = Object.keys(STANDARD_PLUGINS);

/** The registries a plugin's install adds to on `host`, read as the host's readers read them. */
function registered(host: Host): readonly unknown[] {
    const { tools, elementMappers, filterFields, dataSourceSections } = host.registries;
    return [
        ...tools.getAll(),
        ...elementMappers.getEntries(),
        ...filterFields.getEntries().map((entry) => entry.field),
        ...getDetailsSurfaceEntries(host),
        ...getContextMenuEntries(host),
        ...dataSourceSections.getEntries(),
    ];
}

/**
 * Install plugins the way app start does: a native, by owner id, from the composition
 * root's own list through the native installer; a standard plugin, by manifest id, or a
 * test's own fixture plugin module through a real {@link PluginManager} with the real host
 * services. For an app test whose feature needs a plugin present; a plugin's own tests use
 * its test host instead. A host feature that any plugin may extend is tested with a fixture
 * plugin, so the test runs in a tree that lacks the plugin that extends it in the product.
 *
 * Fails loudly: an unknown id, a native the installer marked failed, or a plugin the
 * manager did not load throws, with every reason. Returns the uninstall, which throws if
 * a disposer threw, anything this install added is still registered after it, or a
 * translation namespace is held after it that was not held before the install. Pick
 * responses have no reader, so a leaked one goes unseen.
 */
export function installPlugins(
    plugins: readonly (string | PluginModule)[],
    host: Host = testHost(),
): () => void {
    const ids = plugins.filter((plugin): plugin is string => typeof plugin === "string");
    const fixtures = plugins.filter((plugin): plugin is PluginModule => typeof plugin !== "string");
    const names = plugins
        .map((plugin) => (typeof plugin === "string" ? plugin : plugin.manifest.id))
        .join(", ");
    const unknown = ids.filter((id) => !nativeSubject(id) && !(id in STANDARD_PLUGINS));
    if (unknown.length > 0)
        throw new Error(
            `installPlugins: no native or standard plugin ${unknown.map((id) => `"${id}"`).join(", ")}`,
        );

    const before = new Set(registered(host));
    const namespacesBefore = new Set(host.registries.translations.held());
    const natives = ids.map(nativeSubject).filter((subject): subject is NativeSubject => !!subject);
    const disposeNatives = host.natives.install(natives, (id) => host.contextFor(nativeOwner(id)));
    // The native installer records a failure rather than throwing, so the app keeps running.
    const failed = host.natives.getRecords().filter((record) => record.status === "failed");
    if (failed.length > 0)
        throw withUndone(
            new Error(
                `installPlugins: ${failed.map((record) => `${record.id} failed: ${record.error}`).join("; ")}`,
            ),
            disposeNatives(),
        );

    const manager = new PluginManager(createPluginRegistrar(host));
    const loaded: string[] = [];
    const modules = [
        ...ids
            .filter((candidate) => candidate in STANDARD_PLUGINS)
            .map((id) => STANDARD_PLUGINS[id]),
        ...fixtures,
    ];
    for (const plugin of modules) {
        const { id } = plugin.manifest;
        const record = manager.load(plugin);
        if (record.status !== "active") {
            const undone = [...loaded].reverse().flatMap((done) => manager.unload(done));
            // The failed record is the manager's too; it holds nothing, but it is listed.
            undone.push(...manager.unload(id), ...disposeNatives());
            throw withUndone(
                new Error(`installPlugins: ${id} ${record.status}: ${String(record.error)}`),
                undone,
            );
        }
        loaded.push(id);
    }
    // What this install added, by identity — so a fake the test registers later is never blamed here.
    const added = registered(host).filter((entry) => !before.has(entry));

    return () => {
        const errors = [...loaded].reverse().flatMap((id) => manager.unload(id));
        errors.push(...disposeNatives());
        const now = new Set(registered(host));
        const left = added.filter((entry) => now.has(entry));
        if (left.length > 0)
            errors.push(
                new Error(
                    `installPlugins: ${names} left ${left.length === 1 ? "an entry" : "entries"} registered after uninstall`,
                ),
            );
        const namespaces = host.registries.translations
            .held()
            .filter((namespace) => !namespacesBefore.has(namespace));
        if (namespaces.length > 0)
            errors.push(
                new Error(
                    `installPlugins: ${names} left translations held after uninstall: ${namespaces.join(", ")}`,
                ),
            );
        if (errors.length === 1) throw errors[0];
        if (errors.length > 1)
            throw new AggregateError(errors, `installPlugins: ${names} did not uninstall cleanly`);
    };
}

/** `error`, or — when undoing a refused install threw too — both, so neither is lost. */
function withUndone(error: Error, undone: readonly unknown[]): Error {
    return undone.length === 0 ? error : new AggregateError([error, ...undone], error.message);
}

/** Install `plugins` before each test of the enclosing `describe`, and uninstall after it. */
export function withPlugins(plugins: readonly (string | PluginModule)[]): void {
    let uninstall: (() => void) | undefined;
    beforeEach(() => {
        uninstall = installPlugins(plugins);
    });
    afterEach(() => {
        uninstall?.();
        uninstall = undefined;
    });
}

/**
 * Render the enclosing file's harness renders as native subject `owner`, as the host does
 * for a component it contains, so `useHost()` resolves that subject's services. For a test
 * that renders a subject's components directly rather than through its registration.
 */
export function withOwner(owner: string): void {
    beforeAll(() => setDefaultRenderOwner(owner));
    afterAll(() => setDefaultRenderOwner(undefined));
}

/**
 * Register a native subject's bundle on each test's host around the tests of the enclosing
 * `describe` (or the file), as the subject's install does at app start, for a test that
 * renders the subject's UI without installing it. A file that also installs that subject
 * needs neither: the install registers the bundle, and registering it twice is refused.
 */
export function withTranslations(bundle: TranslationContribution, owner: string): void {
    let remove: (() => void) | undefined;
    beforeEach(() => {
        remove = testHost().registries.translations.register(bundle, owner);
    });
    afterEach(() => {
        remove?.();
        remove = undefined;
    });
}
