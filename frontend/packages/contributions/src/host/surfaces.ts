// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * Every contribution kind's surface descriptor factory, in one module: the conformance suite
 * runs one row for each export here, and fails for an export with no row.
 */
export { backgroundServiceSurface } from "./background-services.ts";
export { contextMenuSurface } from "./context-menu.ts";
export { dataSourceSectionSurface } from "./data-source-sections.ts";
export {
    detailsCoordinateRowSurface,
    detailsEditFormSurface,
    detailsHeaderSurface,
    detailsInfoSectionSurface,
} from "./details.ts";
export { elementMapperSurface } from "./element-mappers.ts";
export { elementTypeSurface } from "./element-types.ts";
export { filterFieldSurface } from "./filter-fields.ts";
export { panelSurface } from "./panels.ts";
export { pickResponseSurface } from "./pick-responses.ts";
export { pipelineSurface } from "./pipelines.ts";
export { toolbarItemSurface } from "./toolbar-items.ts";
export { toolSurface } from "./tools.ts";
