// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * `@opencop/contributions/host` — what a host runs to hold contributions and load
 * plugins: a registry factory per contribution type, the per-owner contribution context,
 * the native installer, the plugin manager and its registrars, and the registry and journal
 * primitives beneath them. None of it holds state outside an instance and none of it
 * imports a plugin, so every host — the app, a test host — builds the same code on its own
 * services.
 */
export { Registry } from "./registry.ts";
export { OWNER_COMPOSITION } from "./owner-composition.ts";
export { createSurfaceRegistry } from "./surface.ts";
export type { SurfaceDescriptor, SurfaceEntry, SurfaceRegistry } from "./surface.ts";
export * from "./surfaces.ts";
export { createJournal } from "./journal.ts";
export type { Journal } from "./journal.ts";
export { PluginManager, isRunning } from "./PluginManager.ts";
export type {
    PluginRegistrar,
    PluginRecord,
    PluginStatus,
    TrippedContribution,
} from "./PluginManager.ts";
export { createSinkRegistrar, type RegistrationSinks } from "./sink-registrar.ts";
export type { TranslationTarget } from "./translations.ts";
export { ContributionRefusal, refuseProblems } from "./refusal.ts";
export { createFilterFieldRegistry } from "./filter-fields.ts";
export type {
    FilterFieldEntry,
    FilterFieldRegistry,
    FilterFieldRegistryOptions,
} from "./filter-fields.ts";
export { createDataSourceSectionRegistry } from "./data-source-sections.ts";
export type {
    DataSourceSectionEntry,
    DataSourceSectionRegistry,
    DataSourceSectionRegistryOptions,
} from "./data-source-sections.ts";
export { createDetailsRegistry } from "./details.ts";
export type {
    DetailsEntry,
    DetailsRegistry,
    DetailsSnapshot,
    ResolvedDetailsHeader,
} from "./details.ts";
export { createNativeInstaller } from "./native-install.ts";
export type { NativeInstaller, NativeSubject, NativeSubjectRecord } from "./native-install.ts";
export { createToolRegistry } from "./tools.ts";
export {
    createToolbarItemRegistry,
    type ToolbarItemEntry,
    type ToolbarItemRegistry,
} from "./toolbar-items.ts";
export type { ToolRegistry } from "./tools.ts";
export { createElementMapperRegistry } from "./element-mappers.ts";
export {
    createElementTypeHostRegistry,
    storedElementType,
    type ElementTypeConcerns,
    type ElementTypeHostEntry,
    type ElementTypeHostRegistry,
} from "./element-types.ts";
export type { ElementMapperEntry, ElementMapperRegistry } from "./element-mappers.ts";
export { createPipelineRegistry } from "./pipelines.ts";
export { createBackgroundServiceRegistry } from "./background-services.ts";
export { createPanelRegistry, createPanelSwitch } from "./panels.ts";
export {
    createFeatureAvailability,
    whileAvailableOn,
    type InMemoryFeatureAvailability,
} from "./while-available.ts";
export { createSelectionActs, type InMemorySelectionActs } from "../selection-act.ts";
export { wrapRegistrations, type Registrations } from "./wrap-registrations.ts";
export type { PanelEntry, PanelRegistry } from "./panels.ts";
export type { BackgroundServiceEntry, BackgroundServiceRegistry } from "./background-services.ts";
export type { PipelineEntry, PipelineRegistry } from "./pipelines.ts";
export { createContextMenuRegistry } from "./context-menu.ts";
export type { ContextMenuEntry, ContextMenuOpenedOn, ContextMenuRegistry } from "./context-menu.ts";
export { createPickResponseRegistry, pickResponseSurface } from "./pick-responses.ts";
export type { TranslationRegistry } from "./translations.ts";
export type { PickResponseEntry, PickResponseRegistry } from "./pick-responses.ts";
export { contributionContextOn } from "./contribution-context.ts";
export type { HostRegistries } from "./contribution-context.ts";
export { createHost, HOST_OWNER } from "./host.ts";
export {
    contributionsIn,
    resolveLayout,
    type OwnerPrecedence,
    type PlacedContribution,
    type ResolvedEntry,
} from "./layout.ts";
export { createHostServiceBroker, ownerServices, type HostServiceBroker } from "./host-services.ts";
export {
    createInMemoryHostServices,
    type InMemoryHostServices,
} from "./in-memory-host-services.ts";
export type { Host, HostI18n, HostOptions, PluginRegistrarOptions } from "./host.ts";
export {
    attributeField,
    DISPLAY_NAME_FIELD,
    hostFilterFields,
    KIND_FIELD,
} from "./host-filter-fields.ts";
export type { HostFilterFieldSources } from "./host-filter-fields.ts";
