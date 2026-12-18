// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { noop } from "lodash";
import type { ContributionContext } from "../contribution-context.ts";
import type { Containment, ContributionOwner } from "../containment/index.ts";
import type { ContextMenuRegistry } from "./context-menu.ts";
import type { DataSourceSectionRegistry } from "./data-source-sections.ts";
import type { DetailsRegistry } from "./details.ts";
import type { ElementMapperRegistry } from "./element-mappers.ts";
import type { ElementTypeHostRegistry } from "./element-types.ts";
import type { ElementTypeRegistration } from "../element-type.ts";
import type { FilterFieldRegistry } from "./filter-fields.ts";
import type { PickResponseRegistry } from "./pick-responses.ts";
import type { PipelineRegistry } from "./pipelines.ts";
import type { BackgroundServiceRegistry } from "./background-services.ts";
import type { PanelRegistry } from "./panels.ts";
import type { PanelSwitch } from "../panel.ts";
import type { FeatureAvailability } from "../feature.ts";
import type { QueryClient } from "@tanstack/react-query";
import type { SelectionActs } from "../selection-act.ts";
import { whileAvailableOn } from "./while-available.ts";
import type { OwnerPrecedence } from "./layout.ts";
import type { Registrations } from "./wrap-registrations.ts";
import type { ToolRegistry } from "./tools.ts";
import type { ToolbarItemRegistry } from "./toolbar-items.ts";
import type { TranslationRegistry } from "./translations.ts";
import type { HostServiceBroker } from "./host-services.ts";

/** One host's registries, and the containment they report into. */
export interface HostRegistries {
    readonly containment: Containment;
    /** The order of owners at one landmark of an ordered list; every ordered reader uses it. */
    readonly ownerPrecedence: OwnerPrecedence;
    readonly tools: ToolRegistry;
    readonly toolbarItems: ToolbarItemRegistry;
    readonly elementTypes: ElementTypeHostRegistry;
    readonly elementMappers: ElementMapperRegistry;
    readonly pickResponses: PickResponseRegistry;
    readonly pipelines: PipelineRegistry;
    readonly details: DetailsRegistry;
    readonly filterFields: FilterFieldRegistry;
    readonly dataSourceSections: DataSourceSectionRegistry;
    readonly contextMenu: ContextMenuRegistry;
    readonly backgroundServices: BackgroundServiceRegistry;
    readonly panels: PanelRegistry;
    /** Which mapbar panel is open: the host's own, handed to `createHost`. */
    readonly panelSwitch: PanelSwitch;
    /** Which runtime features are available to this caller: the host's own, handed to `createHost`. */
    readonly features: FeatureAvailability;
    /** The map's selection acts: the host's own, handed to `createHost`. */
    readonly selectionActs: SelectionActs;
    /** The host's query client: the host's own, handed to `createHost`. */
    readonly queryClient: QueryClient;
    readonly translations: TranslationRegistry;
    /** Each owner's host services. */
    readonly services: HostServiceBroker;
}

/**
 * The context one owner, native or plugin, registers through, writing straight into
 * `registries` and recording every registration as owned by `owner`.
 */
export function contributionContextOn(
    registries: HostRegistries,
    owner: ContributionOwner,
): ContributionContext {
    const {
        containment,
        tools,
        toolbarItems,
        elementTypes,
        elementMappers,
        pickResponses,
        pipelines,
        details,
        filterFields,
        dataSourceSections,
        contextMenu,
        backgroundServices,
        panels,
        panelSwitch,
        features,
        selectionActs,
        queryClient,
        translations,
        services,
    } = registries;
    const registrations: Registrations = {
        registerTool: (tool) => tools.register(owner, tool),
        registerToolbarItem: (item) => toolbarItems.register(owner, item),
        registerElementType: (registration) =>
            elementTypes.register(owner, registration as ElementTypeRegistration),
        registerElementMapper: (mapper) => elementMappers.register(owner, mapper),
        registerPickResponse: (id, response) => pickResponses.register(owner, { id, response }),
        registerPipeline: (pipeline) => pipelines.register(owner, pipeline),
        registerDetailsHeader: (contribution) => details.registerHeader(owner, contribution),
        registerDetailsCoordinateRow: (contribution) =>
            details.registerCoordinateRow(owner, contribution),
        registerDetailsEditForm: (contribution) => details.registerEditForm(owner, contribution),
        registerDetailsInfoSection: (contribution) =>
            details.registerInfoSection(owner, contribution),
        registerFilterField: (field) => filterFields.register(owner, field),
        registerDataSourceSection: (section) => dataSourceSections.register(owner, section),
        registerContextMenuItem: (item) => contextMenu.register(owner, item),
        registerBackgroundService: (service) => backgroundServices.register(owner, service),
        registerPanel: (panel) => panels.register(owner, panel),
        panels: panels.controlFor(owner, panelSwitch),
        queryClient,
        host: services.servicesFor(owner),
        onSelectionAct: (listener) =>
            selectionActs.subscribe(
                containment.guard(
                    { owner, contribution: "selection-act", phase: "onSelectionAct" },
                    listener,
                    noop,
                ),
            ),
        registerTranslations: (bundle) => translations.register(bundle, owner.ownerId),
    };
    return {
        ...registrations,
        whileAvailable: whileAvailableOn(registrations, features, containment, owner),
    };
}
