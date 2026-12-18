// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { LEGACY_TYPE_NAMES } from "@opencop/elements";
import { uiTranslations } from "@opencop/ui";
import type { ContributionContext } from "../contribution-context.ts";
import {
    createContainment,
    pluginOwner,
    type ContainmentOptions,
    type ContributionOwner,
} from "../containment/index.ts";
import { createContextMenuRegistry } from "./context-menu.ts";
import { createBackgroundServiceRegistry } from "./background-services.ts";
import { createPanelRegistry } from "./panels.ts";
import type { PanelSwitch } from "../panel.ts";
import type { FeatureAvailability } from "../feature.ts";
import type { QueryClient } from "@tanstack/react-query";
import type { SelectionActs } from "../selection-act.ts";
import { whileAvailableOn } from "./while-available.ts";
import { contributionContextOn, type HostRegistries } from "./contribution-context.ts";
import type { TranslationTarget } from "./translations.ts";
import { createDataSourceSectionRegistry } from "./data-source-sections.ts";
import { createDetailsRegistry } from "./details.ts";
import { createElementMapperRegistry } from "./element-mappers.ts";
import { createFilterFieldRegistry } from "./filter-fields.ts";
import { createNativeInstaller, type NativeInstaller } from "./native-install.ts";
import { createPipelineRegistry } from "./pipelines.ts";
import { createPickResponseRegistry } from "./pick-responses.ts";
import type { PluginRegistrar, PluginRecord } from "./PluginManager.ts";
import { createToolRegistry } from "./tools.ts";
import { createHostServiceBroker } from "./host-services.ts";
import type { HostServiceSource } from "../host-services.ts";
import { createTranslationRegistry } from "./translations.ts";
import { contributionsTranslations } from "./contributions-translations.ts";
import type { TranslationContribution } from "../translation.ts";
import {
    HOST_OWNER,
    namesAString,
    scopedId,
    type TranslationLookup,
    type ValidationEnvironment,
} from "../validation/index.ts";
import type { OwnerPrecedence } from "./layout.ts";
import { createElementTypeHostRegistry } from "./element-types.ts";
import { createToolbarItemRegistry } from "./toolbar-items.ts";
export { HOST_OWNER };

/** The owners `createHost` registers the shared packages' namespaces under. */
const UI_OWNER = "@opencop/ui";
const CONTRIBUTIONS_OWNER = "@opencop/contributions";

/** The i18n instance a host checks keys against and registers every owner's bundles into. */
export interface HostI18n extends TranslationTarget, TranslationLookup {
    /** The language the instance was asked for, which {@link changeLanguage} applies again. */
    readonly language: string;
    changeLanguage(language: string): unknown;
}

/** What differs between one host and another; everything else is the same code. */
export interface HostOptions {
    /** Containment's log and failure callback, which the native installer logs to too. */
    readonly containment: ContainmentOptions;
    /**
     * The host's i18n instance. A contribution's keys are checked against it and every
     * owner's bundles registered into it, so the two can never be different instances.
     * The host registers `@opencop/ui`'s namespaces and this package's own, then
     * {@link HostOptions.translations}; a native's and a plugin's go through their install.
     */
    readonly i18n: HostI18n;
    /**
     * The host's own namespaces, and the vocabulary of packages this package may not import
     * (a family's shared strings), registered as the host's right after `@opencop/ui`'s and
     * this package's own, before anything that could name their keys. A namespace another
     * registration holds is refused, as for any owner.
     */
    readonly translations?: readonly TranslationContribution[];
    /**
     * Which mapbar panel is open, which the host does not own (the app's mapbar does).
     * Required: a host that built its own would open panels nothing shows. A host with no
     * mapbar passes `createPanelSwitch()`.
     */
    readonly panelSwitch: PanelSwitch;
    /**
     * Which runtime features are available to this caller, which the host does not know (the
     * app reads them from its metadata). Required: a host that guessed would gate
     * contributions on nothing. A test host passes `createFeatureAvailability()`.
     */
    readonly features: FeatureAvailability;
    /**
     * The map's selection acts, which the host does not own (the app's map does). Required:
     * a host that made its own would emit acts nothing performs. A test host passes
     * `createSelectionActs()`.
     */
    readonly selectionActs: SelectionActs;
    /** The query client the host's React tree uses, handed to subjects as `ctx.queryClient`. */
    readonly queryClient: QueryClient;
    /**
     * The host state and actions natives and plugins may use, which the host does not own (the app's
     * auth, map and realtime client do). The host builds each owner's `ctx.host` over it.
     * A test host passes `createInMemoryHostServices()`.
     */
    readonly services: HostServiceSource;
    /**
     * Which owner registers each legacy element type name (`LEGACY_TYPE_NAMES` in
     * `@opencop/elements`): `OWNER_COMPOSITION`'s for a host that installs today's owners.
     * Omitted, no owner may register one.
     */
    readonly legacyTypeOwners?: Readonly<Record<string, string>>;
    /**
     * The order of owners wherever two owners' contributions meet (see {@link OwnerPrecedence}):
     * native subjects in the composition root's order, then plugins (by id, unless the
     * deployment orders them). An owner it does not list sorts after every listed one, by id.
     * Omitted, every owner ranks by id. Never the order owners registered in.
     */
    readonly ownerPrecedence?: OwnerPrecedence;
    /**
     * Wraps the context one owner registers through, after the host's own. A test host
     * contains a toolbar item's icon here, at registration, because a test renders it
     * directly rather than through the host's toolbar. It can rewrite any registration,
     * so a host uses it only to make up for a render site it does not have.
     */
    readonly decorateContext?: (
        owner: ContributionOwner,
        context: ContributionContext,
    ) => ContributionContext;
}

/** What a host supplies a plugin manager on top of the host itself. */
export interface PluginRegistrarOptions {
    readonly reservedOwnerIds: readonly string[];
    readonly onRecordsChange?: (records: readonly PluginRecord[]) => void;
}

/** One host: its containment and registries, and the paths natives and plugins register by. */
export interface Host {
    readonly registries: HostRegistries;
    readonly natives: NativeInstaller;
    /** The context `owner` registers through, on this host's registries. */
    contextFor(owner: ContributionOwner): ContributionContext;
    /** The services a {@link PluginManager} on this host is built with. */
    pluginRegistrar(options: PluginRegistrarOptions): PluginRegistrar;
}

/** Build a host. The app builds one at module scope; a test host builds one per test. */
export function createHost(options: HostOptions): Host {
    const { i18n, decorateContext } = options;
    const translations = createTranslationRegistry({ i18n });
    // One meaning of "resolves" for every owner: the key names a string.
    const translationExists = (key: string) => namesAString(i18n, key);
    const { legacyTypeOwners = {} } = options;
    for (const type of Object.keys(legacyTypeOwners))
        if (!LEGACY_TYPE_NAMES.has(type))
            throw new Error(`[host]: "${type}" in legacyTypeOwners is not a legacy type name.`);
    // A plugin's claims (its manifest's `legacyTypes`), held while it is loaded.
    const legacyClaims = new Map<string, string>();
    const legacyTypeOwner = (type: string) =>
        Object.hasOwn(legacyTypeOwners, type) ? legacyTypeOwners[type] : legacyClaims.get(type);
    const claimLegacyType = (type: string, ownerId: string): (() => void) => {
        if (!LEGACY_TYPE_NAMES.has(type))
            throw new Error(`[host]: "${type}" is not a legacy type name.`);
        const holder = legacyTypeOwner(type);
        if (holder !== undefined && holder !== ownerId)
            throw new Error(`[host]: legacy type "${type}" is held by "${holder}".`);
        if (holder === ownerId) return () => undefined;
        legacyClaims.set(type, ownerId);
        return () => {
            if (legacyClaims.get(type) === ownerId) legacyClaims.delete(type);
        };
    };
    const environment: ValidationEnvironment = {
        translationExists,
        namespaceHolder: translations.holderOf,
        legacyTypeOwner,
    };
    const tripListeners = new Set<() => void>();
    const containment = createContainment({
        ...options.containment,
        onTripChange: () => {
            options.containment.onTripChange?.();
            for (const listener of [...tripListeners]) listener();
        },
    });
    const ownerPrecedence: OwnerPrecedence = options.ownerPrecedence ?? (() => []);
    const tools = createToolRegistry({
        containment,
        typeOwner: (type) => elementTypes.ownerOf(type),
        ownerPrecedence,
    });
    // Only a type's owner draws it: a mapper checks the type's owner, and a type registering
    // turns off another owner's mapper registered before it.
    const elementTypes = createElementTypeHostRegistry({
        containment,
        environment,
        onRegistered: (type, ownerId) => elementMappers.retireForeignMappers(type, ownerId),
    });
    const elementMappers = createElementMapperRegistry({
        containment,
        environment,
        typeOwner: elementTypes.ownerOf,
    });
    const registries: HostRegistries = {
        ownerPrecedence,
        containment,
        tools,
        toolbarItems: createToolbarItemRegistry({
            containment,
            environment,
            toolExists: (id) => tools.get(id) !== undefined,
            ownerPrecedence,
        }),
        elementTypes,
        elementMappers,
        pickResponses: createPickResponseRegistry({ containment }),
        pipelines: createPipelineRegistry({ containment }),
        details: createDetailsRegistry({
            containment,
            ownerPrecedence,
            drawerOf: (type) =>
                elementMappers.getEntries().find(({ mapper }) => mapper.type === type)?.ownerId,
        }),
        filterFields: createFilterFieldRegistry({ containment, environment }),
        dataSourceSections: createDataSourceSectionRegistry({
            containment,
            environment,
            ownerPrecedence,
        }),
        contextMenu: createContextMenuRegistry({ containment, ownerPrecedence }),
        backgroundServices: createBackgroundServiceRegistry({ containment }),
        panels: createPanelRegistry({ containment, environment }),
        panelSwitch: options.panelSwitch,
        features: options.features,
        selectionActs: options.selectionActs,
        queryClient: options.queryClient,
        translations,
        services: createHostServiceBroker(options.services, containment),
    };
    for (const contribution of uiTranslations)
        registries.translations.register(contribution, UI_OWNER);
    registries.translations.register(contributionsTranslations, CONTRIBUTIONS_OWNER);
    for (const contribution of options.translations ?? [])
        registries.translations.register(contribution, HOST_OWNER);
    // i18next resolves the language against the bundles present when it is applied, and the
    // instance may have started empty; without this `resolvedLanguage` stays unset until the
    // next switch. `@opencop/ui`'s bundles are in every language, so they settle it.
    void i18n.changeLanguage(i18n.language);

    const contextFor = (owner: ContributionOwner): ContributionContext => {
        const context = contributionContextOn(registries, owner);
        if (!decorateContext) return context;
        // The gate wraps the decorated context, so what it registers is decorated too.
        const decorated = decorateContext(owner, context);
        return {
            ...decorated,
            whileAvailable: whileAvailableOn(decorated, registries.features, containment, owner),
        };
    };

    /** What `ownerId` holds of its own, for a gate's references to its install's. */
    const heldBy = (ownerId: string) => (kind: "tools" | "pipelines", id: string) => {
        const stored = scopedId(ownerId, id);
        return kind === "tools"
            ? registries.tools.ownerOf(stored)?.ownerId === ownerId
            : registries.pipelines
                  .getEntries()
                  .some((entry) => entry.ownerId === ownerId && entry.pipeline.id === stored);
    };

    return {
        registries,
        natives: createNativeInstaller({
            log: options.containment.log,
            environment,
            heldBy,
        }),
        contextFor,
        pluginRegistrar: ({ reservedOwnerIds, onRecordsChange }) => ({
            reservedOwnerIds,
            translationExists,
            namespaceHolder: registries.translations.holderOf,
            onRecordsChange,
            // A plugin registers by the same context a native does, under its plugin owner.
            contextFor: (pluginId) => contextFor(pluginOwner(pluginId)),
            legacyTypeOwner,
            claimLegacyType,
            heldBy,
            releaseOwner: (pluginId) => registries.services.releaseOwner(pluginOwner(pluginId)),
            trips: {
                tripped: containment.tripped,
                rearm: (pluginId) => containment.rearmOwner(pluginOwner(pluginId)),
                subscribe: (listener) => {
                    tripListeners.add(listener);
                    return () => void tripListeners.delete(listener);
                },
            },
            // A registration after `install` returned is the plugin's fault, reported
            // through containment like any other: logged once, and a test host fails on it.
            onLateRegistration: (pluginId, method) =>
                containment.reportContributionFailure(
                    { owner: pluginOwner(pluginId), contribution: "install/late", phase: method },
                    new Error(
                        `${method} was called after install returned; nothing was registered`,
                    ),
                ),
        }),
    };
}
