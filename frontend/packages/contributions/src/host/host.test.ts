// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { noop } from "lodash";
import type { ContributedFilterField } from "../filter-field.ts";
import { nativeOwner, pluginOwner, type ContributionOwner } from "../containment/index.ts";
import i18next from "i18next";
import { LEGACY_TYPE_NAMES } from "@opencop/elements";
import { createHost, type HostOptions } from "./host.ts";
import { OWNER_COMPOSITION } from "./owner-composition.ts";
import { NATIVE_OWNER_IDS } from "../validation/index.ts";
import { DISPLAY_NAME_FIELD, hostFilterFields, KIND_FIELD } from "./host-filter-fields.ts";
import { contributionsTranslations } from "./contributions-translations.ts";
import { createPanelSwitch } from "./panels.ts";
import { createFeatureAvailability } from "./while-available.ts";
import { createSelectionActs } from "../selection-act.ts";
import { createInMemoryHostServices } from "./in-memory-host-services.ts";
import { ContributionRefusal } from "./refusal.ts";
import { PluginManager } from "./PluginManager.ts";
import { definePlugin } from "../plugin/index.ts";
import type { TranslationContribution } from "../translation.ts";
import { CONTRIBUTION_FIXTURES, VALID_CONTRIBUTIONS } from "../validation/index.ts";

// The rules the translation registry applies to every owner, natives included.
const REGISTRY_TRANSLATION_RULES: readonly string[] = [
    "translations.namespace-held",
    "translations.namespace-invalid",
    "translations.language-invalid",
    "translations.primary-language-missing",
];

const QUIET = { log: { error: noop, warn: noop } };

const I18N = {
    addResourceBundle: noop,
    removeResourceBundle: noop,
    language: "en",
    changeLanguage: noop,
    getResource: () => "Resolves",
};

const hostWith = (options: Partial<HostOptions> = {}) =>
    createHost({
        containment: QUIET,
        i18n: I18N,
        panelSwitch: createPanelSwitch(),
        features: createFeatureAvailability(),
        selectionActs: createSelectionActs(),
        queryClient: new QueryClient(),
        services: createInMemoryHostServices(),
        ...options,
    });

const sector = (id = "sector"): ContributedFilterField => ({
    id,
    labelKey: "acme.sector",
    path: "properties.opencop.element.symbol",
});

const registrar = (host: ReturnType<typeof createHost>) =>
    host.pluginRegistrar({ reservedOwnerIds: [] });

const owners = (host: ReturnType<typeof createHost>) =>
    host.registries.filterFields
        .getEntries()
        .map(({ ownerId, ownerKind, field }) => ({ ownerId, ownerKind, id: field.id }));

describe("createHost", () => {
    it("registers the host's own translations after @opencop/ui's, before any owner can register", () => {
        const host = hostWith({
            translations: [{ namespace: "family", resources: { en: { word: "Word" } } }],
        });
        const { translations } = host.registries;

        expect(translations.holderOf("family")).toBe("host");
        expect(translations.holderOf("common")).toBe("@opencop/ui");
        expect(() =>
            host
                .contextFor(nativeOwner("opencop.a"))
                .registerTranslations({ namespace: "family", resources: { en: {} } }),
        ).toThrow(ContributionRefusal);
    });

    it("refuses host translations that claim a namespace @opencop/ui holds", () => {
        expect(() =>
            hostWith({ translations: [{ namespace: "common", resources: { en: {} } }] }),
        ).toThrow(ContributionRefusal);
    });

    it("registers an owner's contribution into its own registries, attributed to that owner", () => {
        const host = hostWith();

        const dispose = host.contextFor(nativeOwner("opencop.a")).registerFilterField(sector());

        expect(owners(host)).toEqual([
            { ownerId: "opencop.a", ownerKind: "native", id: "opencop.a:sector" },
        ]);
        dispose();
        expect(owners(host)).toEqual([]);
    });

    it("holds a native's background service, refuses a second under its id, and removes it", () => {
        const host = hostWith();
        const service = { id: "alerts", Component: () => null };
        const services = () =>
            host.registries.backgroundServices
                .getEntries()
                .map(({ ownerId, service: { id } }) => [ownerId, id]);

        const dispose = host
            .contextFor(nativeOwner("opencop.a"))
            .registerBackgroundService(service);
        expect(services()).toEqual([["opencop.a", "opencop.a:alerts"]]);
        expect(() =>
            host.contextFor(nativeOwner("opencop.a")).registerBackgroundService(service),
        ).toThrow(/"opencop.a:alerts" is already held by "opencop.a"/);

        dispose();
        expect(services()).toEqual([]);
    });

    it("registers a plugin's contribution through the context a native registers by, under its plugin owner", () => {
        const decorated: ContributionOwner[] = [];
        const host = hostWith({
            decorateContext: (owner, context) => (decorated.push(owner), context),
        });

        registrar(host).contextFor("acme").registerFilterField(sector());

        expect(owners(host)).toEqual([{ ownerId: "acme", ownerKind: "plugin", id: "acme:sector" }]);
        expect(decorated).toEqual([pluginOwner("acme")]);
    });

    it("refuses a plugin's malformed contribution by the rule a native's is refused by", () => {
        const host = hostWith();
        const malformed = { ...sector(), path: "properties.opencop.location" };

        const refusal = (register: () => unknown) => {
            try {
                register();
            } catch (error) {
                return error instanceof ContributionRefusal
                    ? error.problems.map((problem) => problem.rule)
                    : error;
            }
        };

        expect(
            refusal(() => host.contextFor(nativeOwner("opencop.a")).registerFilterField(malformed)),
        ).toEqual(["filterFields.path-not-filterable"]);
        expect(
            refusal(() => registrar(host).contextFor("acme").registerFilterField(malformed)),
        ).toEqual(["filterFields.path-not-filterable"]);
    });

    it("contains what a contribution throws on its own containment", () => {
        const onFailure = vi.fn();
        const host = hostWith({ containment: { ...QUIET, onFailure } });
        host.contextFor(nativeOwner("opencop.a")).registerFilterField({
            ...sector(),
            formatValue: () => {
                throw new Error("formatValue broke");
            },
        });
        const [{ field }] = host.registries.filterFields.getEntries();

        expect(field.formatValue?.({} as never, ((key: string) => key) as never)).toBeUndefined();
        expect(onFailure).toHaveBeenCalledOnce();
    });

    it("hands an owner the selection acts it is given, its listener contained and reported for the owner", () => {
        const selectionActs = createSelectionActs();
        const error = vi.fn();
        const host = hostWith({ selectionActs, containment: { log: { error, warn: noop } } });
        const heard = vi.fn();
        const ctx = host.contextFor(nativeOwner("opencop.a"));
        ctx.onSelectionAct(() => {
            throw new Error("broke");
        });
        const stop = ctx.onSelectionAct(heard);

        expect(() => selectionActs.emit({ kind: "dismissed" })).not.toThrow();
        expect(heard).toHaveBeenCalledWith({ kind: "dismissed" });
        expect(String(error.mock.calls[0]?.[0])).toContain("opencop.a");

        stop();
        selectionActs.emit({ kind: "selected" });
        expect(heard).toHaveBeenCalledOnce();
    });

    it("checks a plugin's keys against the i18n instance it registers the plugin's bundles into", () => {
        const addResourceBundle = vi.fn();
        const i18n = {
            ...I18N,
            addResourceBundle,
            getResource: (_language: string, namespace: string, key: string) =>
                namespace === "translation" && key === "acme.known" ? "Known" : undefined,
        };
        const pluginRegistrar = registrar(hostWith({ i18n }));

        pluginRegistrar.contextFor("acme").registerTranslations({
            namespace: "acme",
            resources: { en: { known: "Known" } },
        });

        expect(addResourceBundle).toHaveBeenCalledWith(
            "en",
            "acme",
            { known: "Known" },
            false,
            false,
        );
        expect(pluginRegistrar.translationExists("acme.known")).toBe(true);
        expect(pluginRegistrar.translationExists("acme.unknown")).toBe(false);
    });

    it("registers @opencop/ui's namespaces and its own in every language each ships", () => {
        const addResourceBundle = vi.fn();
        hostWith({ i18n: { ...I18N, addResourceBundle } });

        const registered = addResourceBundle.mock.calls.map(
            ([language, namespace]) => `${language}/${namespace}`,
        );
        expect(registered.sort()).toEqual([
            "en/common",
            "en/contributions",
            "en/ui",
            "fr/common",
            "fr/contributions",
            "fr/ui",
            "tw/common",
            "tw/contributions",
            "tw/ui",
        ]);
    });

    // The checker reads only `t()` calls, and these labels are keys held as data.
    it.each(Object.keys(contributionsTranslations.resources))(
        "labels its own filter fields in %s",
        async (language) => {
            const i18n = i18next.createInstance();
            await i18n.init({ lng: language, resources: {} });
            hostWith({ i18n });

            const resolves = [KIND_FIELD, DISPLAY_NAME_FIELD].map(
                ({ labelKey }) =>
                    labelKey !== undefined &&
                    i18n.exists(labelKey, { lng: language, fallbackLng: false }),
            );
            expect(resolves).toEqual([true, true]);
        },
    );

    describe("with a real i18n instance", () => {
        const realHost = async () => {
            const i18n = i18next.createInstance();
            await i18n.init({ lng: "en", resources: {} });
            return { i18n, host: hostWith({ i18n }) };
        };

        it("resolves a key only when it names a string, not a subtree", async () => {
            const { host } = await realHost();
            const { translationExists } = registrar(host);

            expect(translationExists("ui:filter.negate")).toBe(true);
            expect(translationExists("ui:filter")).toBe(false);
        });

        it("refuses a namespace another owner holds, and keeps the holder's strings", async () => {
            const { i18n, host } = await realHost();
            const claim = { namespace: "common", resources: { en: { save: "Mine" } } };

            expect(() => registrar(host).contextFor("acme").registerTranslations(claim)).toThrow(
                expect.objectContaining({
                    problems: [expect.objectContaining({ rule: "translations.namespace-held" })],
                }),
            );
            expect(i18n.t("common:save")).toBe("Save");
            expect(host.registries.translations.holderOf("common")).toBe("@opencop/ui");
        });

        // i18next reads a dotted language as a path, so this one would land in `common`.
        it("refuses a dotted language before it writes into another owner's namespace", async () => {
            const { i18n, host } = await realHost();
            const claim = {
                namespace: "acme",
                resources: { en: {}, "en.common": { save: "Mine" } },
            };

            expect(() => registrar(host).contextFor("acme").registerTranslations(claim)).toThrow(
                expect.objectContaining({
                    problems: [expect.objectContaining({ rule: "translations.language-invalid" })],
                }),
            );
            expect(i18n.getResourceBundle("en", "common")).not.toHaveProperty("0");
            expect(i18n.t("common:save")).toBe("Save");
            expect(host.registries.translations.holderOf("acme")).toBeUndefined();
        });

        it("refuses a namespace i18next would store under another owner's", async () => {
            const { i18n, host } = await realHost();
            const { translations } = host.registries;
            translations.register(
                { namespace: "acme.fixture", resources: { en: { label: "Victim" } } },
                "opencop.a",
            );

            expect(() =>
                translations.register(
                    { namespace: "acme###fixture", resources: { en: { label: "Mine" } } },
                    "opencop.b",
                ),
            ).toThrow(
                expect.objectContaining({
                    problems: [expect.objectContaining({ rule: "translations.namespace-invalid" })],
                }),
            );
            expect(i18n.getResource("en", "acme.fixture", "label")).toBe("Victim");
        });

        it.each(
            CONTRIBUTION_FIXTURES.filter(({ rule }) => REGISTRY_TRANSLATION_RULES.includes(rule)),
        )("refuses a native's bundle that breaks $rule", async ({ rule, items: [bundle] }) => {
            const { host } = await realHost();
            const { namespace } = bundle as TranslationContribution;
            const holder = host.registries.translations.holderOf(namespace);

            expect(() =>
                host.registries.translations.register(
                    bundle as TranslationContribution,
                    "opencop.a",
                ),
            ).toThrow(expect.objectContaining({ problems: [expect.objectContaining({ rule })] }));
            expect(host.registries.translations.holderOf(namespace)).toBe(holder);
        });

        it("releases a namespace when its registration is removed", async () => {
            const { host } = await realHost();
            const bundle = { namespace: "acme", resources: { en: { title: "Title" } } };
            const remove = registrar(host).contextFor("acme").registerTranslations(bundle);

            remove();

            expect(host.registries.translations.holderOf("acme")).toBeUndefined();
            expect(() =>
                registrar(host).contextFor("other").registerTranslations(bundle),
            ).not.toThrow();
        });

        it("lets a stale disposer do nothing once another owner holds the namespace", async () => {
            const { i18n, host } = await realHost();
            const bundle = { namespace: "acme", resources: { en: { title: "Title" } } };
            const remove = registrar(host).contextFor("acme").registerTranslations(bundle);
            remove();
            registrar(host).contextFor("other").registerTranslations(bundle);

            remove();

            expect(i18n.getResource("en", "acme", "title")).toBe("Title");
            expect(host.registries.translations.holderOf("acme")).toBe("other");
        });

        it("holds nothing and keeps no strings when adding a bundle throws part-way", async () => {
            const { i18n, host } = await realHost();
            const add = i18n.addResourceBundle.bind(i18n);
            // Throws on the second language, after the first is in.
            const failing = vi
                .spyOn(i18n, "addResourceBundle")
                .mockImplementation((language, ...rest) => {
                    if (language === "fr") throw new Error("store full");
                    return add(language, ...rest);
                });
            const bundle = {
                namespace: "acme",
                resources: { en: { title: "Title" }, fr: { title: "Titre" } },
            };

            expect(() => registrar(host).contextFor("acme").registerTranslations(bundle)).toThrow(
                "store full",
            );
            expect(host.registries.translations.holderOf("acme")).toBeUndefined();
            expect(i18n.getResource("en", "acme", "title")).toBeUndefined();

            failing.mockRestore();
            expect(() =>
                registrar(host).contextFor("acme").registerTranslations(bundle),
            ).not.toThrow();
            expect(i18n.getResource("fr", "acme", "title")).toBe("Titre");
        });

        it("refuses the same owner registering a namespace it already holds", async () => {
            const { i18n, host } = await realHost();
            const bundle = { namespace: "acme", resources: { en: { title: "Title" } } };
            registrar(host).contextFor("acme.p").registerTranslations(bundle);

            expect(() => registrar(host).contextFor("acme.p").registerTranslations(bundle)).toThrow(
                ContributionRefusal,
            );
            expect(i18n.getResource("en", "acme", "title")).toBe("Title");
            expect(host.registries.translations.holderOf("acme")).toBe("acme.p");
        });

        it("refuses a replacement naming a key only the instance it replaces ships, and keeps that one", async () => {
            const { host } = await realHost();
            const manager = new PluginManager(registrar(host));
            const manifest = {
                id: "acme.p",
                name: "P",
                version: "1.0.0",
            };
            const tool = VALID_CONTRIBUTIONS.tools as never;
            const labelled = { ...VALID_CONTRIBUTIONS.toolbarItems, labelKey: "acme.p:label" };
            manager.load(
                definePlugin({
                    manifest,
                    install: (ctx) => {
                        ctx.registerTranslations({
                            namespace: "acme.p",
                            resources: { en: { label: "Label" } },
                        });
                        ctx.registerTool(tool);
                        ctx.registerToolbarItem(labelled);
                    },
                }),
            );

            const replacement = manager.load(
                definePlugin({
                    manifest,
                    install: (ctx) => {
                        ctx.registerTool(tool);
                        ctx.registerToolbarItem(labelled);
                    },
                }),
            );

            expect(replacement.problems.map(({ rule }) => rule)).toContain(
                "toolbarItems.label-key-unresolved",
            );
            expect(manager.list().map(({ status }) => status)).toEqual(["active"]);
        });

        it("refuses a native's toolbar item whose label key does not resolve", async () => {
            const { host } = await realHost();
            const context = host.contextFor(nativeOwner("opencop.a"));
            context.registerTool(VALID_CONTRIBUTIONS.tools as never);
            const item = { ...VALID_CONTRIBUTIONS.toolbarItems, labelKey: "opencop.a:nowhere" };

            expect(() => context.registerToolbarItem(item)).toThrow(
                expect.objectContaining({
                    problems: [
                        expect.objectContaining({ rule: "toolbarItems.label-key-unresolved" }),
                    ],
                }),
            );
        });
    });

    it("orders owners by id when given no precedence, never by the order they registered in", () => {
        const host = hostWith();
        host.contextFor(pluginOwner("acme.zeta")).registerFilterField(sector());
        host.contextFor(pluginOwner("acme.alpha")).registerFilterField(sector());

        const contributed = hostFilterFields({
            registered: host.registries.filterFields.getEntries(),
            precedence: host.registries.ownerPrecedence,
            attributeNames: [],
            addAttribute: noop,
            removeAttribute: noop,
        }).fields.filter((field) => field.id.endsWith(":sector"));

        expect(contributed.map((field) => field.id)).toEqual([
            "acme.alpha:sector",
            "acme.zeta:sector",
        ]);
    });

    it("gives each host its own registries: two share nothing", () => {
        const a = hostWith();
        const b = hostWith();

        a.contextFor(nativeOwner("opencop.a")).registerFilterField(sector());

        expect(owners(b)).toEqual([]);
        expect(() =>
            b.contextFor(nativeOwner("opencop.b")).registerFilterField(sector()),
        ).not.toThrow();
    });
});

describe("only a type's owner draws it", () => {
    const decoders = (type: string) => ({
        type,
        fromMessage: () => undefined,
        fromFeature: () => undefined,
    });
    const mapper = (type: string) => ({ type, map: () => [] });
    const mapperOwners = (host: ReturnType<typeof createHost>) =>
        host.registries.elementMappers
            .getEntries()
            .map(({ ownerId, mapper: m }) => [ownerId, m.type]);

    it("refuses another owner's mapper for a registered type", () => {
        const host = hostWith();
        host.contextFor(pluginOwner("acme.sensors")).registerElementType(decoders("reading"));

        expect(() =>
            host
                .contextFor(pluginOwner("acme.other"))
                .registerElementMapper(mapper("acme.sensors:reading")),
        ).toThrow(/is an element type of "acme.sensors"; only its owner draws it/);
        host.contextFor(pluginOwner("acme.sensors")).registerElementMapper(
            mapper("acme.sensors:reading"),
        );
        expect(mapperOwners(host)).toEqual([["acme.sensors", "acme.sensors:reading"]]);
    });

    it("turns off another owner's mapper that loaded first, and reports it, when the type registers", () => {
        const onFailure = vi.fn();
        const host = hostWith({ containment: { ...QUIET, onFailure } });
        const disposeForeign = host
            .contextFor(pluginOwner("acme.other"))
            .registerElementMapper(mapper("acme.sensors:reading"));
        expect(mapperOwners(host)).toEqual([["acme.other", "acme.sensors:reading"]]);

        host.contextFor(pluginOwner("acme.sensors")).registerElementType(decoders("reading"));

        expect(mapperOwners(host)).toEqual([]);
        expect(onFailure).toHaveBeenCalledWith(
            expect.objectContaining({
                owner: expect.objectContaining({ ownerId: "acme.other" }),
                contribution: "element-mapper/acme.sensors:reading",
                phase: "type-owner",
            }),
            expect.any(Error),
        );
        expect(() => disposeForeign()).not.toThrow();
    });

    it("resolves a short element type to the owner's own, on every surface that names one", () => {
        const host = hostWith();
        const sensors = host.contextFor(pluginOwner("acme.sensors"));
        sensors.registerElementType(decoders("reading"));
        sensors.registerElementMapper(mapper("reading"));
        sensors.registerTool({
            id: "readingTool",
            produces: { store: "elements", type: "reading" },
            draw: { grammar: { bind: () => [], hints: () => [], create: () => ({}) as never } },
        });
        sensors.registerDetailsHeader({ type: "reading" });
        sensors.registerContextMenuItem({
            id: "inspect",
            target: { kind: "object", type: "reading" },
            labelKey: "acme.inspect",
            activate: { toolId: "readingTool" },
        });
        // A legacy name is reserved: never prefixed.
        sensors.registerDetailsHeader({ type: "polygon" });

        const { elementMappers, tools, details, contextMenu } = host.registries;
        expect(mapperOwners(host)).toEqual([["acme.sensors", "acme.sensors:reading"]]);
        expect(tools.get("acme.sensors:readingTool")?.produces).toEqual({
            store: "elements",
            type: "acme.sensors:reading",
        });
        expect(details.getSnapshot().headers.map((entry) => entry.contribution.type)).toEqual([
            "acme.sensors:reading",
            "polygon",
        ]);
        expect(contextMenu.getEntries()[0]?.item.target).toEqual({
            kind: "object",
            type: "acme.sensors:reading",
        });
        expect(elementMappers.getEntries()).toHaveLength(1);
    });

    it("reads a short type as the registering owner's own, never another owner's", () => {
        const host = hostWith();
        host.contextFor(pluginOwner("acme.sensors")).registerElementType(decoders("reading"));

        // "reading" is acme.other's own type, which nothing registered; not acme.sensors'.
        host.contextFor(pluginOwner("acme.other")).registerElementMapper(mapper("reading"));

        expect(mapperOwners(host)).toEqual([["acme.other", "acme.other:reading"]]);
    });
});

describe("OWNER_COMPOSITION", () => {
    it("assigns legacy type names only, each to a native subject; plugins claim their own", () => {
        for (const [type, ownerId] of Object.entries(OWNER_COMPOSITION.legacyTypeOwners)) {
            expect(LEGACY_TYPE_NAMES.has(type)).toBe(true);
            expect(NATIVE_OWNER_IDS).toContain(ownerId);
        }
    });
});

describe("legacy type claims", () => {
    const claimant = (id: string, legacyTypes: readonly string[]) =>
        definePlugin({
            manifest: { id, name: id, version: "1.0.0", legacyTypes },
            install: (ctx) =>
                legacyTypes.forEach((type) =>
                    ctx.registerElementType({
                        type,
                        fromMessage: () => undefined,
                        fromFeature: () => undefined,
                    }),
                ),
        });
    const managerOn = (host: ReturnType<typeof hostWith>) =>
        new PluginManager(host.pluginRegistrar({ reservedOwnerIds: NATIVE_OWNER_IDS }));

    it("gives a claimed legacy name to the plugin, unprefixed, until it unloads", () => {
        const host = hostWith();
        const manager = managerOn(host);

        expect(manager.load(claimant("acme.graphics", ["graphic"])).status).toBe("active");
        expect(host.registries.elementTypes.ownerOf("graphic")).toBe("acme.graphics");
        manager.unload("acme.graphics");
        expect(host.registries.elementTypes.ownerOf("graphic")).toBeUndefined();
        expect(manager.load(claimant("acme.other", ["graphic"])).status).toBe("active");
        manager.unload("acme.other");
    });

    it("refuses a claim on a native subject's legacy name", () => {
        const record = managerOn(hostWith(OWNER_COMPOSITION)).load(
            claimant("acme.points", ["point"]),
        );

        expect(record.status).toBe("failed");
        expect(record.problems.map(({ rule }) => rule)).toContain("manifest.legacy-type-held");
    });

    it("lets no other owner register a claimed name while it is held", () => {
        const host = hostWith();
        const manager = managerOn(host);
        manager.load(claimant("acme.graphics", ["graphic"]));

        expect(() =>
            host.contextFor(nativeOwner("opencop.shapes")).registerElementType({
                type: "graphic",
                fromMessage: () => undefined,
                fromFeature: () => undefined,
            }),
        ).toThrow(ContributionRefusal);
        manager.unload("acme.graphics");
    });
});
