// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { ComponentType } from "react";
import type { DraftObject, Element } from "@opencop/elements";
import type { AngleOrientation, AngleUnit, MeasurementSystem } from "@opencop/utils";
import type { DrawGrammar } from "./draw-grammar";
import type { DrawHints } from "./draw-hints";
import type { EditModel } from "./edit-model";
import type { ProductTarget } from "./product-target";

/**
 * The tool contract: what a subject (native feature or plugin) declares to add a
 * tool, which a session runs whatever starts it (a toolbar item, a menu item, a
 * panel). A native subject and a plugin register the same `ToolDescriptor`
 * through their contribution context. There is one type, not a narrow plugin
 * variant widened by a host adapter.
 *
 * **Declarative and host-neutral.** Everything a tool declares is data or pure
 * functions over cursor + element + geometry — no `MapManager`, no store, no
 * pipeline. That includes the *interaction* half of the contract below (the
 * shortcut, the cursor, control-point editing, what completing the draft
 * means, what Escape means over the finished product): a tool says what its
 * geometry means and how its session looks, and the host's interaction
 * runtime decides who owns input and does the binding. That separation is
 * what lets the whole contract live in a leaf a plugin imports directly.
 */

/** Opaque, tool-owned parameters a params-derived tool builds its grammar from. */
export type ToolParams = Readonly<Record<string, unknown>>;

/** The conventions labels are written in. */
export interface LabelUnits {
    readonly angle: AngleUnit;
    readonly angleOrientation: AngleOrientation;
    readonly measurement: MeasurementSystem;
}

/**
 * Thrown by a params-derived grammar factory when no drawable tool exists for the given
 * params. The host catches it and refuses the activation (or leaves an armed
 * session with no draw bindings) rather than crashing the map. Part of the
 * contract, so a feature/plugin tool factory
 * can signal an unusable selection without the host knowing why it was unusable.
 */
export class ToolError extends Error {
    /**
     * Why no tool was resolved, in the subject's own vocabulary — this package
     * cannot enumerate the reasons without naming one subject's domain.
     */
    readonly reason: string;

    /** @param detail the offending input, if the subject has one worth naming. */
    constructor(reason: string, detail?: string) {
        super(detail ? `No draw tool for ${detail} (${reason})` : `No draw tool (${reason})`);
        this.name = "ToolError";
        this.reason = reason;
    }
}

// ─── Interaction semantics ────────────────────────────────────────────────

/**
 * The host capabilities a completion hook may use — spatial queries only, no
 * store handles.
 *
 * @remarks provisional — audited before SDK publication.
 */
export interface CompletionHost {
    /** Elements with at least one vertex inside the closed polygon. */
    pickInsidePolygon(lngLatVertices: readonly [number, number][]): Element[];
    /**
     * Hand a set of elements to the host as the operator's current selection,
     * with the boundary they were gathered from so the map can draw it.
     *
     * The host owns what a selection *is* — which panel lists it, how it is
     * exported, what happens to it when an element is deleted — so a tool that
     * gathers one hands it over and keeps nothing. Passing an empty array
     * clears the selection.
     *
     * The boundary is the region the tool selected from, in `[lng, lat]`, open
     * (no repeated closing vertex). It is presentation the host attaches to the
     * selection's lifetime, not geometry the tool retains.
     */
    selectElements(elements: readonly Element[], boundary: readonly [number, number][]): void;
}

// ─── The unified tool descriptor ──────────────────────────────────────────

/**
 * The draw half of a tool: how the pointer becomes geometry, how the finished
 * product is changed by drags, and what the operator is told meanwhile. A
 * subject reuses a built-in kit (`kits.polygon`, …) as-is, or spreads one and
 * replaces a part. How the product looks is never part of a kit — the renderer
 * for the tool's product type owns that, while drawing and after.
 */
export interface DrawKit {
    /**
     * The draw's grammar — a built-in one (`polygonGrammar`, or a factory such as
     * `createSequentialGrammar`), or one the tool implements. A function of params
     * for a tool whose draw is derived at activation time.
     */
    readonly grammar: DrawGrammar | ((params: ToolParams) => DrawGrammar);
    /**
     * Declarative control-point editing for the product. Omitted ⇒ the host's
     * generic vertex-drag model.
     */
    readonly editModel?: EditModel;
    /**
     * The instructions shown while drawing and while the product is edited.
     * Omitted ⇒ the grammar's defaults; a function receives those
     * defaults to extend or replace; `false` shows none.
     */
    readonly hints?: DrawHints;
}

/**
 * One tool: what a session of it does. The single shape both native features and plugins
 * register — the host's tool registry stores exactly this, with its id owner-scoped.
 *
 * A tool says nothing about how it is started or how the elements it makes are edited and
 * saved; each of those is its own contribution, naming the tool or its product's type:
 * - **launchers** start it by id — a toolbar item (`registerToolbarItem`, with its label,
 *   icon and shortcut), a context-menu action item, a panel that names it;
 * - **the element type** of its product (`registerElementType`) holds the formatting bar's
 *   inputs and the after-save hook, for whatever session draws or edits an element of it;
 * - **a pipeline** draws a product that is never saved: the tool produces into it.
 *
 * Activating a tool enters a session that runs its kit's grammar. **Every interaction field
 * is optional and defaulted**, so a plain shape tool declares none of them and still gets
 * today's behavior: a crosshair cursor while drawing, Escape aborting the draft then leaving
 * the tool, the draft completing into an edit session, and generic vertex-drag editing. Who
 * owns the pointer, what right-click means, when the map's pan and double-click zoom are held
 * off, whether the host holds the product in the element store while it is drawn and edited,
 * and where a tool may activate are not a tool's to declare — the host derives them from the
 * session's kind, the grammar and the store in `produces`.
 */
export interface ToolDescriptor {
    /**
     * Short, unique among its owner's tools; the host stores it as `<ownerId>:<id>`, the id a
     * launcher names. A stored id never changes once shipped.
     */
    readonly id: string;
    /**
     * Where this tool's product goes. Every tool declares it.
     *
     * - **The element store** (`{ store: ELEMENT_STORE_ID, type }`, `type` an element type
     *   named by the reference rule: short for the owner's own, a legacy name as it is): the
     *   product is a persisted element. From first placement to Save or Cancel the host holds
     *   it in the element store, locked against live updates, then commits it or rolls it
     *   back; and it may pick this tool for an element of that type edited later. The grammar
     *   must draft an `Element`; any other draft is reported as a tool defect and the draw
     *   refused.
     * - **A registered pipeline's id** (`{ store }`, written short, like every id): the
     *   product stays on the session, and the pipeline registered under that id draws it
     *   while the session holds it (`draftPipeline`, or a pipeline that reads
     *   `PipelineEnvironment.draft`). The tool's own flow saves the product, if anything does.
     */
    readonly produces: ProductTarget;
    /**
     * How this tool draws and how its product is edited — a {@link DrawKit}. A built-in kit
     * (`kits.polygon`, …) is used as-is or spread with one part replaced.
     */
    readonly draw: DrawKit;
    /** Editor mounted in the toolbar while this tool's session runs. */
    readonly editor?: ComponentType;

    // ─── Interaction ──────────────────────────────────────────────────────

    /**
     * CSS cursor the canvas shows while this tool's session is drawing
     * (waiting for the first click included). An edit session derives its
     * cursor from what is under the pointer instead. Default `"crosshair"`.
     */
    readonly cursor?: string;

    /**
     * What completing the draft means for a tool whose product is not
     * something to edit. Called synchronously inside the host's `complete`
     * command with the finished draft; the tool does its domain work and says
     * whether the session leaves (`"exit"`) or re-arms for another attempt
     * (`"re-arm"`). The draft is the tool's to read inside the hook and is
     * released when it returns. Omitted ⇒ the draft completes into an EDIT
     * session over the product — held in the element store when that is where
     * the product lives, on the session otherwise.
     *
     * @remarks provisional — audited before SDK publication.
     */
    readonly onComplete?: (product: DraftObject, host: CompletionHost) => "exit" | "re-arm";

    /**
     * What Escape does over this tool's finished product (its EDIT session).
     * `"cancel"` (default) cancels the edit: an element held in the element
     * store reverts or is discarded, a product on the session is dropped and
     * the tool left.
     * `"restart"` drops the product and re-arms the tool with the same params
     * (a re-take loop). Escape while drawing is not a tool's to
     * declare — the host aborts an in-flight draft and stays armed, or leaves
     * a tool that is only waiting.
     */
    readonly onEscapeInEdit?: "cancel" | "restart";
}

/** Resolve a descriptor's draw grammar, passing params for params-derived tools. */
export function resolveGrammar(descriptor: ToolDescriptor, params: ToolParams): DrawGrammar {
    const { grammar } = descriptor.draw;
    return typeof grammar === "function" ? grammar(params) : grammar;
}
