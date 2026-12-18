// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * The registry reads and writes app tests make, on the test's own host ({@link testHost}):
 * each call reaches the host built for the running test, so nothing carries over between
 * tests and nothing needs resetting. A registration made without an owner is the host's
 * own, as the app's host features register.
 */
import type { Element } from "@opencop/elements";
import type {
    ContextMenuItemContribution,
    DataSourceSectionContribution,
    DetailsCoordinateRowContribution,
    DetailsEditFormContribution,
    DetailsHeaderContribution,
    DetailsInfoSectionContribution,
    ElementMapper,
    ToolbarItemContribution,
} from "@opencop/contributions";
import type { ContributedFilterField } from "@opencop/contributions";
import {
    nativeOwner,
    type Containment,
    type ContributionOwner,
} from "@opencop/contributions/containment";
import {
    HOST_OWNER,
    type ContextMenuOpenedOn,
    type DetailsSnapshot,
} from "@opencop/contributions/host";
import type { ToolDescriptor } from "@opencop/tools";
import {
    coordinateRowsFor as coordinateRowsOn,
    getDetailsSurfaceCounts as detailsSurfaceCountsOn,
    getDetailsSurfaceEntries as detailsSurfaceEntriesOn,
    resolveDetailsEditForms as detailsEditFormsOn,
    resolveDetailsHeader as detailsHeaderOn,
    resolveDetailsInfoSections as detailsInfoSectionsOn,
} from "~/features/contributions/details-registry";
import {
    getElementMappers as elementMappersOn,
    getTextSettings as textSettingsOn,
    mapperFor as mapperOn,
    resolveElementPreview as elementPreviewOn,
} from "~/features/contributions/element-mapper-registry";
import {
    getContextMenuEntries as contextMenuEntriesOn,
    getContextMenuItemCount as contextMenuItemCountOn,
} from "~/features/contributions/context-menu-registry";
import { testHost } from "./host";

const HOST = nativeOwner(HOST_OWNER);

export const registries = () => testHost().registries;

export const registerTool = (tool: ToolDescriptor, owner: ContributionOwner = HOST) =>
    registries().tools.register(owner, tool);
export const getTool = (id: string) => registries().tools.get(id);
export const getAllTools = () => registries().tools.getAll();
export const toolForElementType = (type: string) => registries().tools.toolForElementType(type);

export const registerToolbarItem = (owner: ContributionOwner, item: ToolbarItemContribution) =>
    registries().toolbarItems.register(owner, item);

export const registerElementMapper = <E extends Element, S>(
    owner: ContributionOwner,
    mapper: ElementMapper<E, S>,
) => registries().elementMappers.register(owner, mapper);
export const getElementMapperEntries = () => registries().elementMappers.getEntries();
export const subscribeElementMappers = (listener: () => void) =>
    registries().elementMappers.subscribe(listener);
export const getElementMappers = () => elementMappersOn(testHost());
export const mapperFor = (type: string) => mapperOn(testHost(), type);
export const getTextSettings = () => textSettingsOn(testHost());
export const resolveElementPreview = (element: Element) => elementPreviewOn(testHost(), element);

export const registerDetailsHeader = (owner: ContributionOwner, c: DetailsHeaderContribution) =>
    registries().details.registerHeader(owner, c);
export const registerDetailsCoordinateRow = (
    owner: ContributionOwner,
    c: DetailsCoordinateRowContribution,
) => registries().details.registerCoordinateRow(owner, c);
export const registerDetailsEditForm = (owner: ContributionOwner, c: DetailsEditFormContribution) =>
    registries().details.registerEditForm(owner, c);
export const registerDetailsInfoSection = (
    owner: ContributionOwner,
    c: DetailsInfoSectionContribution,
) => registries().details.registerInfoSection(owner, c);
export const resolveDetailsHeader = (type: string, snapshot?: DetailsSnapshot) =>
    detailsHeaderOn(testHost(), type, snapshot);
export const resolveDetailsEditForms = (type: string, snapshot?: DetailsSnapshot) =>
    detailsEditFormsOn(testHost(), type, snapshot);
export const resolveDetailsInfoSections = (type: string, snapshot?: DetailsSnapshot) =>
    detailsInfoSectionsOn(testHost(), type, snapshot);
export const coordinateRowsFor = (element: Element, snapshot?: DetailsSnapshot) =>
    coordinateRowsOn(testHost(), element, snapshot);
export const getDetailsSurfaceEntries = () => detailsSurfaceEntriesOn(testHost());
export const getDetailsSurfaceCounts = () => detailsSurfaceCountsOn(testHost());

export const registerContextMenuItem = (
    owner: ContributionOwner,
    item: ContextMenuItemContribution,
) => registries().contextMenu.register(owner, item);
export const resolveContextMenuItems = (at: ContextMenuOpenedOn) =>
    registries().contextMenu.resolve(at);
export const getContextMenuEntries = () => contextMenuEntriesOn(testHost());
export const getContextMenuItemCount = () => contextMenuItemCountOn(testHost());

export const registerFilterField = (owner: ContributionOwner, field: ContributedFilterField) =>
    registries().filterFields.register(owner, field);
export const getRegisteredFilterFields = () =>
    registries()
        .filterFields.getEntries()
        .map((entry) => entry.field);

export const registerDataSourceSection = (
    owner: ContributionOwner,
    section: DataSourceSectionContribution,
) => registries().dataSourceSections.register(owner, section);
export const getDataSourceSectionEntries = () => registries().dataSourceSections.getEntries();

export const reportContributionFailure: Containment["reportContributionFailure"] = (
    origin,
    error,
) => registries().containment.reportContributionFailure(origin, error);
export const runContribution: Containment["runContribution"] = (origin, call, fallback) =>
    registries().containment.runContribution(origin, call, fallback);
export const rearmContributions = (contribution: string) =>
    registries().containment.rearmContributions(contribution);
