// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { ToolbarItemContribution } from "./toolbar-item.ts";
import type { ElementTypeRegistration } from "./element-type.ts";
import type { Element } from "@opencop/elements";
import type { ToolDescriptor } from "@opencop/tools";
import type { ContributedFilterField } from "./filter-field.ts";
import type { PickResponse } from "./pick-response.ts";
import type { ElementMapper } from "./element-mapper.ts";
import type { PipelineContribution } from "./pipeline.ts";
import type { BackgroundServiceContribution } from "./background-service.ts";
import type { PanelContribution, PanelControl } from "./panel.ts";
import type { QueryClient } from "@tanstack/react-query";
import type { SelectionAct } from "./selection-act.ts";
import type { TranslationContribution } from "./translation.ts";
import type { ContextMenuItemContribution } from "./context-menu.ts";
import type { HostServices } from "./host-services.ts";
import type { DataSourceSectionContribution } from "./data-source-section.ts";
import type {
    DetailsEditFormContribution,
    DetailsHeaderContribution,
    DetailsInfoSectionContribution,
    DetailsCoordinateRowContribution,
} from "./details.ts";

/**
 * The context an owner's `install` registers through: a native subject's and a plugin's
 * ({@link PluginContributionContext}) alike. One type, so each member has one signature and a
 * contribution is declared the same way in-tree or as a plugin.
 *
 * Registrations made during `install` are **recorded**, then validated as a set — its rules,
 * and the references among the owner's own contributions — and only then committed, so an
 * install that throws, or contributes one bad item, registers nothing. Each register method
 * returns the registration's disposer; the host also removes everything an owner registered
 * when the owner goes. A register call made after `install` returned is refused and reported.
 *
 * Every id a contribution declares is short (`sidc`): the host stores it as
 * `"<ownerId>:<id>"`. A short id may not contain `:`.
 *
 * Every member is plugin-facing. A member that a named problem must keep from plugins needs a
 * list of held-back members again: a type the plugin context omits, and the same list as a value
 * the recorder leaves off a plugin's context and a plugin's gate.
 *
 * What is deliberately NOT here: claiming Escape. Claiming makes its caller
 * name a slot in the runtime's closed order — knowledge a contributor should
 * not need and a plugin could never supply — so the native features that claim
 * the key do so from host code.
 */
export interface ContributionContext {
    /**
     * Contribute a tool: what a session runs, whatever starts it (a toolbar item, a menu
     * item, a panel). A draw tool's kit carries its own grammar — a built-in one from
     * `@opencop/tools`, one built with a factory there, or one the owner implements. The
     * host contains the editor, the grammar's `bind`, the listeners it binds and its `hints`,
     * and the edit model: a throw costs the tool's draw, never the map.
     */
    registerTool(tool: ToolDescriptor): () => void;
    /**
     * Contribute a toolbar button that starts a tool. Its `toolId` without `:` is the owner's
     * own tool, which its install registers too (in any order); with `:` it names another
     * owner's tool. The button and its shortcut exist only while that tool is registered.
     */
    registerToolbarItem(item: ToolbarItemContribution): () => void;
    /**
     * Contribute an element type: its decoders (from the wire and from a persisted row) and
     * how its elements are edited. `type` is short, or one of the legacy names its owner holds;
     * the host stores it as `<ownerId>:<type>`. One registration per type; a second is refused.
     */
    registerElementType<M = unknown>(registration: ElementTypeRegistration<M>): () => void;
    /**
     * Contribute how one element type is drawn in the scene. One mapper per type, and only
     * from the type's owner: a type another owner draws or registered is refused. The host
     * contains every member — a throw draws, previews or selects nothing — and hands the
     * selector only {@link MapperState}, never the rest of its state.
     */
    registerElementMapper<E extends Element = Element, S = undefined>(
        mapper: ElementMapper<E, S>,
    ): () => void;
    /**
     * Contribute what a primary click does on the objects of a store this
     * owner draws, keyed by the store's short id — behaviour only, no hit
     * test and no rank. The id names a pipeline the owner registers. The runtime
     * offers it a click only while nothing owns the pointer and no element sits
     * under it.
     */
    registerPickResponse(id: string, response: PickResponse): () => void;
    /**
     * Contribute how the objects of a store this owner owns are drawn. Its id is short; the
     * host stores it as `"<ownerId>:<id>"` and hands that full id to `create`, as the `type`
     * the store's refs carry. The host creates and initializes it while the map's scene
     * exists and hands it the scene limited to its own primitives; live or History is the
     * pipeline's own concern, read from its sink. Whatever it leaves in the scene is removed
     * when the registration goes, and a session drawing into it ends first. The host
     * contains `create`, `initialize` and `dispose`. See {@link PipelineContribution}.
     */
    registerPipeline(pipeline: PipelineContribution): () => void;
    /**
     * Contribute how the details panel's header presents some kinds of element, any owner's:
     * the glyph shown when the element has no thumbnail, and the icon box's frame. Once per
     * owner and type; the panel uses the registration of the owner whose mapper draws the
     * type, else the first by owner precedence. The glyph is contained.
     */
    registerDetailsHeader(contribution: DetailsHeaderContribution): () => void;
    /** Contribute a row to the details panel's Coordinates section for some kinds of element, any owner's. */
    registerDetailsCoordinateRow(contribution: DetailsCoordinateRowContribution): () => void;
    /** Contribute inputs to the details panel's edit form for some kinds of element. */
    registerDetailsEditForm(contribution: DetailsEditFormContribution): () => void;
    /** Contribute a section to the details panel's Information tab for some kinds of element. */
    registerDetailsInfoSection(contribution: DetailsInfoSectionContribution): () => void;
    /**
     * Contribute a field filter rules can be about — what a filter row may address, how its
     * value is edited, how it reads in a summary, and how it is saved. The id is short; the
     * host stores it as `"<ownerId>:<id>"`, the id a row of the field names and the one
     * `newDraft` is handed. The label and notice keys must resolve (register this
     * owner's translations in the same install). The path must be one the filter evaluators
     * accept; a field encodes onto the generic predicates, it never adds an evaluator. The
     * host contains each member: see `FilterField` for what a throw from each costs.
     */
    registerFilterField(field: ContributedFilterField): () => void;
    /**
     * Contribute a section to the drawer of one integration's data sources, shown while the
     * connection offers the section's extension. The id is short; the host stores it as
     * `"<ownerId>:<id>"`, unique across every owner; the label key must resolve. The icon and
     * component are contained: one that throws renders nothing in its place.
     */
    registerDataSourceSection(section: DataSourceSectionContribution): () => void;
    /** Contribute an item to the map's right-click menu. */
    registerContextMenuItem(item: ContextMenuItemContribution): () => void;
    /**
     * Contribute a component the host keeps mounted while the map is shown and the
     * registration lives. Refused when another owner holds its id. See
     * {@link BackgroundServiceContribution}.
     */
    registerBackgroundService(service: BackgroundServiceContribution): () => void;
    /**
     * Contribute a mapbar panel. Refused when another owner holds its id, or its label key
     * does not resolve (register this owner's translations first).
     */
    registerPanel(panel: PanelContribution): () => void;
    /** Open the panels this owner registered. */
    readonly panels: PanelControl;
    /**
     * Hear every act of the map's selection — see {@link SelectionAct}. The listener is
     * contained: a throw is reported for this owner. Returns the unsubscribe.
     */
    onSelectionAct(listener: (act: SelectionAct) => void): () => void;
    /**
     * The host's query client, for a subject's non-React code that follows or writes a
     * query (a store fed by a list query). React code reads it with `useQueryClient()`.
     */
    readonly queryClient: QueryClient;
    /**
     * The host state and actions this owner may use, built for this owner: the same
     * object `useHost()` returns in this owner's contributed components. See
     * {@link HostServices}.
     */
    readonly host: HostServices;
    /**
     * Contribute an i18next namespace the owner holds. The host commits an owner's bundles
     * before its other contributions, so the keys they name resolve. A namespace another
     * owner holds is refused.
     */
    registerTranslations(translations: TranslationContribution): () => void;
    /**
     * Register what `install` registers on the `gated` context exactly while the host
     * reports the runtime feature `feature` (a backend feature or a frontend flag) available
     * to this caller: on a turn on, `install` runs; on a turn
     * off, or when the returned disposer runs, everything it registered goes, newest first.
     * Each turn on records the gated set and validates it, with references to what the
     * owner's own install registered, before any of it commits. The feature must be one the host
     * declares; the type cannot check that, so a host may refuse an undeclared one when
     * `whileAvailable` is called, and the subject's install then fails. A gate inside a gate is refused, and so
     * is a registration on a gated context after its feature turned off.
     */
    whileAvailable(feature: string, install: (gated: ContributionContext) => void): () => void;
}

/**
 * The context a **runtime plugin**'s `install` receives: {@link ContributionContext} itself.
 * The plugin protocol (`/plugin`) hands it to `install` as `PluginInstallContext`. A native
 * subject and a plugin get the same members with the same signatures, so a native subject
 * moving to a plugin changes only how it is delivered.
 */
export type PluginContributionContext = ContributionContext;
