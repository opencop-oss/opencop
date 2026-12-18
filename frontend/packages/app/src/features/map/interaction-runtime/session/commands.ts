// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * Named commands — the ONLY domain-lifecycle writers for the interaction
 * session. Callable from anywhere (React handlers, the runner's map handlers,
 * the keyboard router, vanilla code); every command runs synchronously and
 * leaves the store and the element's custody consistent.
 *
 * Commands return `{ ok: true } | { ok: false, reason }` — refusal is neither
 * success nor exception.
 *
 * Commands own the session and its custody. Nothing else: what the rest of
 * the app does about a session — select its product, open an editing overlay,
 * show a panel, close the map surface a session starts beneath — is a
 * reaction, heard through the synchronous session-lifecycle notification
 * (`session-lifecycle.ts`) that every lifecycle command emits. No UI call
 * lives here.
 */
import Logger from "js-logger";
import { Element, toElementRef, type DraftObject } from "@opencop/elements";
import {
    producedElementType,
    type CompletionHost,
    type ToolDescriptor,
    type ToolParams,
} from "@opencop/tools";
import {
    IDLE,
    emptySub,
    nextEpoch,
    bumpRev,
    getInteractionState,
    setSession,
    type DrawSession,
    type EditSession,
    type EditSub,
} from "./interaction.store";
import { abortCustody, beginCustody, commitCustody, hasCustody } from "./custody";
import type { InteractionHost } from "../contract";
import { getHost } from "../host";
import { emitSessionLifecycle, type SessionEnd } from "./session-lifecycle";
import { descriptorOf, sessionGrammar } from "./grammar-resolution";
import { canChangeTool } from "./derive/tool-change";
import type { RuntimeState } from "../state";

const logger = Logger.get("interaction");

export type CommandResult = { ok: true } | { ok: false; reason: string };

const OK: CommandResult = { ok: true };
function refuse(reason: string): CommandResult {
    if (import.meta.env.DEV) logger.debug(`command refused: ${reason}`);
    return { ok: false, reason };
}

/**
 * The host for a release path that only runs under a live session. Those
 * cannot see `null` — detaching ends the session before it clears the slot
 * (see `host.ts`) — so a miss here is a broken host ordering, not a state to
 * handle: it is logged rather than skipped silently, because skipping means
 * an element left locked in the pipeline with no session to free it.
 */
function hostForRelease(rt: RuntimeState, where: string): InteractionHost | null {
    const host = getHost(rt);
    if (!host) logger.error(`${where}: no host under a live session — custody not released`);
    return host;
}

// ---------------------------------------------------------------------------
// Session companions (owned by commands, never by React)
// ---------------------------------------------------------------------------

/** Follow the current session draft's geometry (bumps `rev`); its unsubscribe is on `rt`. */

function watchGeometry(rt: RuntimeState, draft: DraftObject | null): void {
    rt.geometryUnsubscribe?.();
    rt.geometryUnsubscribe = null;
    if (!draft) return;
    rt.geometryUnsubscribe = draft.geometry.listen(() => {
        bumpRev(rt);
    });
}

// ---------------------------------------------------------------------------
// Internal transitions
// ---------------------------------------------------------------------------

/**
 * Release a placed draft: under custody it is in the store and locked, so it
 * is unwound; a preview-only draft, or a custody-less one, is session-local
 * and simply dropped with the session.
 */
function dropDraft(rt: RuntimeState, session: DrawSession): void {
    if (!session.custody || !session.draft?.placed) return;
    const host = hostForRelease(rt, "dropDraft");
    if (!host) return;
    abortCustody(host);
}

/**
 * The draft a custody session takes into the element store, or `null` after
 * reporting the tool's defect. A tool that produces into the element store must
 * draft an `Element` of the type it produces: no other object may enter the
 * store, and every lookup of the element keys by its type.
 */
function custodyElement(
    rt: RuntimeState,
    draft: DraftObject,
    descriptorId: string,
): Element | null {
    const type = producedElementType(descriptorOf(rt, descriptorId)?.produces);
    if (draft instanceof Element && draft.type === type) return draft;
    getHost(rt)?.environment.reportToolDefect(
        descriptorId,
        new Error(
            draft instanceof Element
                ? `"${descriptorId}" produces "${type}" but drafted a "${draft.type}"`
                : `"${descriptorId}" produces into the element store but drafted a non-element`,
        ),
    );
    return null;
}

/**
 * Release an edit's element without saving: drop the draft. Without custody
 * the product is session-local and there is nothing to unwind.
 */
function releaseEditCustody(rt: RuntimeState, session: EditSession): void {
    if (!session.custody) return;
    const host = hostForRelease(rt, "releaseEditCustody");
    if (!host) return;
    abortCustody(host);
}

/**
 * The session is over: stop watching its geometry, write idle, then tell the
 * subscribers which session ended and why. The store is idle before anyone
 * hears about it.
 */
function endSession(rt: RuntimeState, session: DrawSession | EditSession, how: SessionEnd): void {
    watchGeometry(rt, null);
    setSession(rt, IDLE);
    emitSessionLifecycle(rt, { type: "ended", session, how });
}

/** Abort whatever is in flight and return to a clean slate. */
function abortSession(rt: RuntimeState): void {
    const { session } = getInteractionState(rt);
    switch (session.kind) {
        case "draw":
            dropDraft(rt, session);
            break;
        case "edit":
            releaseEditCustody(rt, session);
            break;
        case "idle":
            return;
    }
    endSession(rt, session, "exited");
}

/**
 * A fresh draw session for a descriptor — activation, a params restart and a
 * re-arm all land here: nothing on the map, nothing locked, a new epoch so the
 * runner rebinds.
 */
function arm(rt: RuntimeState, descriptorId: string, params: ToolParams, custody: boolean): void {
    watchGeometry(rt, null);
    const base = { kind: "draw", descriptorId, epoch: nextEpoch(rt), params, locked: 0 } as const;
    setSession(
        rt,
        custody
            ? { ...base, custody: true, draft: null }
            : { ...base, custody: false, draft: null },
    );
}

/** What an edit session holds: an element under custody, or any draft without it. */
type Held =
    | { readonly custody: true; readonly product: Element }
    | { readonly custody: false; readonly product: DraftObject };

/** A draw session's draft as an edit session's product, with the session's custody. */
function heldDraft(session: DrawSession): Held | null {
    if (session.custody) return session.draft && { custody: true, product: session.draft.object };
    return session.draft && { custody: false, product: session.draft.object };
}

/**
 * Draw → EDIT over the finished draft. With custody the element is already in
 * the store and locked (custody began at first placement). Without custody (a finished measurement, a watchbox
 * polygon) the product is session-local: same session kind, no store, no
 * lock — leaving drops it. Whether anything selects the product or opens an
 * overlay for it is the subscribers' business; they hear `edit-started` once
 * the session is in the store.
 */
function completeToEdit(
    rt: RuntimeState,
    held: Held,
    descriptorId: string,
    params: ToolParams,
): void {
    enterEditSession(rt, { ...held, descriptorId, params, isNew: true });
}

/**
 * Write an EDIT session over a product, keep watching its geometry (handle
 * drags mutate it), and announce it.
 */
function enterEditSession(
    rt: RuntimeState,
    init: Held & { descriptorId: string | null; params: ToolParams; isNew: boolean },
): void {
    const base = {
        kind: "edit",
        descriptorId: init.descriptorId,
        epoch: nextEpoch(rt),
        params: init.params,
        isNew: init.isNew,
        sub: emptySub(),
    } as const;
    const session: EditSession = init.custody
        ? { ...base, custody: true, product: init.product, ref: toElementRef(init.product) }
        : { ...base, custody: false, product: init.product };
    setSession(rt, session);
    watchGeometry(rt, init.product);
    // Announced after the session is written. The map surface a session starts
    // beneath is closed by a subscriber, one step later in this same tick.
    emitSessionLifecycle(rt, { type: "edit-started", session });
}

// ---------------------------------------------------------------------------
// Activation
// ---------------------------------------------------------------------------

export interface ActivateOptions {
    /** Immediate placement (context-menu drop point): place + complete synchronously. */
    readonly placeAt?: readonly [number, number];
    readonly params?: ToolParams;
}

/**
 * Whether `activate(rt, id)` would be allowed right now: the descriptor must be
 * registered, and the session must allow a tool change at all.
 *
 * The session half is `canChangeTool` — the same derivation the toolbar reads
 * to decide whether its buttons are enabled, so the rule cannot drift between
 * the gate and the chrome that offers it. This function is the *imperative*
 * caller (a command, at click/keypress time); render-time callers subscribe to
 * the session and call the derivation directly.
 */
export function canActivate(rt: RuntimeState, id: string): boolean {
    const host = getHost(rt);
    if (!host) return false;
    const descriptor = descriptorOf(rt, id);
    if (!descriptor) return false;
    const { session } = getInteractionState(rt);
    return canChangeTool(session, { isHistorical: host.environment.isHistorical() });
}

/** Enter a session for the given descriptor id. */
export function activate(rt: RuntimeState, id: string, opts: ActivateOptions = {}): CommandResult {
    const descriptor = descriptorOf(rt, id);
    if (!descriptor) return refuse(`unknown descriptor "${id}"`);
    if (!canActivate(rt, id)) return refuse(`cannot activate "${id}" now`);
    const host = getHost(rt);
    if (!host) return refuse("runtime not attached");

    abortSession(rt);

    // The custody rule, applied once per session: a descriptor producing into
    // the element store draws a persisted element; anything else draws a
    // product the element store never sees.
    const custody = hasCustody(descriptor);
    const params = opts.params ?? {};

    // A throwing grammar factory refuses the activation; the toolbar stays usable.
    const resolved = sessionGrammar(rt, descriptor, params);
    if (resolved.kind === "refused") return refuse(resolved.message);
    if (resolved.kind === "defect") return refuse(`"${id}" grammar threw`);
    const { grammar } = resolved;

    // Announced before the session is written (see `session-lifecycle.ts`):
    // the previous session has ended and this one is about to begin, in
    // whichever kind it lands — a subscriber that must clear state the
    // session's completion will replace (a custody draw's completion selects
    // its product) does so here, before an immediate placement completes. So
    // does the one that closes the map surface a session starts beneath: a
    // surface anchored to the click before this one cannot stay meaningful
    // now that the operator has started drawing, and left open its actions
    // would target an element while the session runs.
    emitSessionLifecycle(rt, { type: "activated", descriptorId: id, custody });

    // Immediate placement: place + complete synchronously INSIDE the command —
    // no microtask, no effect-ordering hazard.
    if (opts.placeAt) {
        const draft = grammar.create([opts.placeAt[0], opts.placeAt[1]]);
        if (!custody) {
            completeToEdit(rt, { custody: false, product: draft }, id, params);
            return OK;
        }
        const element = custodyElement(rt, draft, id);
        if (!element) return refuse(`"${id}" drafted what the element store refuses`);
        beginCustody(host, element);
        completeToEdit(rt, { custody: true, product: element }, id, params);
        return OK;
    }

    arm(rt, id, params, custody);
    return OK;
}

/**
 * Replace the active session's params — destroy-and-restart, one atomic
 * command: release the draft, re-arm the same descriptor, epoch++. Desync is
 * impossible because no effect-dependency teardown exists anywhere. Legal
 * from a draw or a custody-less edit (measure's shape toggle over a finished
 * measurement re-arms with the new shape); a custody edit has nothing to
 * re-arm into.
 */
export function setParams(rt: RuntimeState, params: ToolParams): CommandResult {
    return rearm(rt, params, "no active session for params");
}

/**
 * Drop whatever the current session holds and arm its descriptor again with
 * `params` — the body `setParams` and `restart` share. A draw releases its
 * draft; a custody-less edit drops its product. A custody edit has nothing to
 * re-arm into (Save / Cancel resolve it), and idle has no descriptor.
 */
function rearm(rt: RuntimeState, params: ToolParams | null, refusal: string): CommandResult {
    const { session } = getInteractionState(rt);
    if (session.kind === "draw") {
        dropDraft(rt, session);
        arm(rt, session.descriptorId, params ?? session.params, session.custody);
        return OK;
    }
    if (session.kind === "edit" && !session.custody && session.descriptorId !== null) {
        arm(rt, session.descriptorId, params ?? session.params, false);
        return OK;
    }
    return refuse(refusal);
}

// ---------------------------------------------------------------------------
// Draw-session internals (called through the runner's store-backed DraftRefs)
//
// Each takes the epoch of the session its caller was bound for and refuses a
// write from any other. The epoch's load-bearing job is `bindingKey`: the
// runner rebinds on it, and `MapManager.onMap` goes inert on unsubscribe, so
// no retired handler can reach these. The check here is a second line of
// defence — it would catch a setup that wrote after its own command had
// replaced the session — not what keeps stale handlers out.
// ---------------------------------------------------------------------------

/** The mousemove preview created the in-flight draft (not yet placed). */
export function draftCreated(rt: RuntimeState, draft: DraftObject, epoch: number): CommandResult {
    const { session } = getInteractionState(rt);
    if (session.kind !== "draw" || session.epoch !== epoch) return refuse("stale draft");
    if (session.custody) {
        const element = custodyElement(rt, draft, session.descriptorId);
        if (!element) return refuseDefect(rt, session);
        setSession(rt, { ...session, draft: { object: element, placed: false } });
    } else {
        setSession(rt, { ...session, draft: { object: draft, placed: false } });
    }
    watchGeometry(rt, draft);
    return OK;
}

/** First confirmed click: place the draft, taking custody of it if the session does. */
export function beginDraft(rt: RuntimeState, draft: DraftObject, epoch: number): CommandResult {
    const { session } = getInteractionState(rt);
    if (session.kind !== "draw" || session.epoch !== epoch) return refuse("stale placement");
    if (!session.custody) {
        setSession(rt, { ...session, draft: { object: draft, placed: true } });
        return OK;
    }
    const element = custodyElement(rt, draft, session.descriptorId);
    if (!element) return refuseDefect(rt, session);
    const host = getHost(rt);
    if (!host) return refuse("runtime not attached");
    beginCustody(host, element);
    setSession(rt, { ...session, draft: { object: element, placed: true } });
    return OK;
}

/** End a draw whose tool broke the custody rule; the defect is already reported. */
function refuseDefect(rt: RuntimeState, session: DrawSession): CommandResult {
    abortSession(rt);
    return refuse(`"${session.descriptorId}" drafted what the element store refuses`);
}

export function isDraftPlaced(rt: RuntimeState): boolean {
    const { session } = getInteractionState(rt);
    return session.kind === "draw" && (session.draft?.placed ?? false);
}

/** Vertex/phase confirmed — substate only, never rebinds. */
export function setLocked(rt: RuntimeState, locked: number, epoch: number): void {
    const { session } = getInteractionState(rt);
    if (session.kind === "draw" && session.epoch === epoch) {
        setSession(rt, { ...session, locked });
    }
}

/**
 * The session's draft changed in a way its geometry signal does not carry — an
 * editor mutated something else it draws from — so everything drawn from the
 * draft redraws.
 */
export function draftChanged(rt: RuntimeState): void {
    bumpRev(rt);
}

/** Edit hover/drag substate (cursor derivation input; never rebinds). */
export function setEditSub(rt: RuntimeState, sub: EditSub): void {
    const { session } = getInteractionState(rt);
    if (session.kind !== "edit") return;
    // Hovering calls this on every mouse move; an unchanged sub keeps the session
    // object, so readers of the whole session do not re-render or rebuild layers.
    if (session.sub.hotspot === sub.hotspot && session.sub.dragging === sub.dragging) return;
    setSession(rt, { ...session, sub });
}

// ---------------------------------------------------------------------------
// Completion / save / cancel / exit
// ---------------------------------------------------------------------------

/**
 * Completion through the descriptor's `onComplete`: the tool does its domain
 * work with the finished draft and says whether the session leaves or re-arms.
 * Runs synchronously inside `complete(rt)`, so the session is already idle (or
 * armed again) by the time any click the map synthesizes from the release can
 * arrive. The draft is released either way — the hook is where a product of
 * this kind is consumed, not kept.
 */
function completeOutcome(
    rt: RuntimeState,
    session: DrawSession,
    onComplete: NonNullable<ToolDescriptor["onComplete"]>,
    host: InteractionHost,
): CommandResult {
    if (!session.draft) return refuse("nothing to complete");

    const completion: CompletionHost = {
        pickInsidePolygon: (vertices) => host.actions.pickInsidePolygon(vertices),
        // The one place a tool's product becomes host state. A tool that
        // gathers a selection hands it over here and keeps nothing, which is
        // what lets the tool live in a plugin while the Events panel, export
        // and deletion-pruning stay host concerns.
        selectElements: (elements, boundary) => host.actions.selectArea(elements, boundary),
    };
    // Contributed code, like `resolveGrammar`: a throw is the tool's defect,
    // reported to the host, and the session ends as exited — it must not take
    // the runtime down mid-completion.
    let next: ReturnType<typeof onComplete>;
    try {
        next = onComplete(session.draft.object, completion);
    } catch (error) {
        host.environment.reportToolDefect(session.descriptorId, error);
        dropDraft(rt, session);
        endSession(rt, session, "exited");
        return refuse(`"${session.descriptorId}" onComplete threw`);
    }
    dropDraft(rt, session);

    if (next === "re-arm") {
        arm(rt, session.descriptorId, session.params, session.custody);
        return OK;
    }
    endSession(rt, session, "exited");
    return OK;
}

/**
 * Complete the in-flight draft: through the descriptor's `onComplete` when it
 * declares one, otherwise into an EDIT session over the product — with
 * custody when the session holds it, without when it does not.
 */
export function complete(rt: RuntimeState): CommandResult {
    const { session } = getInteractionState(rt);
    if (session.kind !== "draw") return refuse("no completable session");
    const held = heldDraft(session);
    if (!held) return refuse("nothing to complete");

    const onComplete = descriptorOf(rt, session.descriptorId)?.onComplete;
    if (onComplete) {
        const host = getHost(rt);
        if (!host) return refuse("runtime not attached");
        return completeOutcome(rt, session, onComplete, host);
    }
    completeToEdit(rt, held, session.descriptorId, session.params);
    return OK;
}

/**
 * Escape's in-session step: release the in-flight draft but stay armed for a
 * fresh attempt (a draw with vertices, a trace mid-press), or drop a finished
 * custody-less product and re-arm its tool (measure's Escape over a result).
 * Returns `ok: false` when there was nothing to drop — the caller escalates
 * to `exit(rt)`.
 */
export function restart(rt: RuntimeState): CommandResult {
    const { session } = getInteractionState(rt);
    if (session.kind === "draw" && !session.draft) return refuse("nothing to restart");
    return rearm(rt, null, "no session to restart");
}

/**
 * End the current edit as a success. This is the verb for "the product is
 * kept", whoever persisted it.
 *
 * Under custody the runtime persists it here: the held element is committed
 * and `updated` carries the overlay's edits (possibly re-sourced). Without
 * custody there is nothing for the runtime to commit — the product lives
 * outside the element store and its owner has already written it away — so
 * the session simply ends as saved. Passing `updated` in that case is a
 * caller error: there is no held element to apply it to.
 *
 * Either way subscribers hear one `ended` event with `how: "saved"`, and
 * cannot tell the two apart. That is deliberate — "it was kept" is the fact
 * they react to; where it was kept is not their business.
 */
export function save(rt: RuntimeState, updated?: Element): CommandResult {
    const { session } = getInteractionState(rt);
    if (session.kind !== "edit") return refuse("no edit session");
    if (!session.custody) {
        if (updated) return refuse("session holds no custody — nothing to apply `updated` to");
        endSession(rt, session, "saved");
        return OK;
    }
    const host = getHost(rt);
    if (!host) return refuse("runtime not attached");

    // The saved element's type does its own bookkeeping, whichever session saved it.
    const onCommit = updated ? host.environment.elementType(updated.type)?.onCommit : undefined;
    commitCustody(host, updated, session.ref, onCommit);

    endSession(rt, session, "saved");
    return OK;
}

/**
 * Cancel the current edit — revert an existing element, discard a new one.
 * Without custody there is nothing to revert: the product is dropped and the
 * tool left, which is what Escape over a finished watchbox polygon does.
 */
export function cancel(rt: RuntimeState): CommandResult {
    const { session } = getInteractionState(rt);
    if (session.kind !== "edit") return refuse("no edit session");
    releaseEditCustody(rt, session);
    endSession(rt, session, "cancelled");
    return OK;
}

/**
 * Leave the current session entirely, releasing anything in flight. The
 * neutral ending — neither kept nor reverted — reported as `"exited"`. A
 * session that finished successfully ends through `save(rt)`, one the operator
 * backed out of through `cancel(rt)`.
 */
export function exit(rt: RuntimeState): CommandResult {
    abortSession(rt);
    return OK;
}

// ---------------------------------------------------------------------------
// Editing existing elements
// ---------------------------------------------------------------------------

/**
 * Enter an EDIT session for an existing (or just-pasted) element. A store
 * element is always under custody: the session locks it for as long as it
 * holds it. An element whose type no owner holds is refused: its owner's
 * code, the edit included, is gone.
 */
export function startEdit(rt: RuntimeState, element: Element, isNew: boolean): CommandResult {
    const host = getHost(rt);
    if (!host) return refuse("runtime not attached");
    if (!host.environment.ownsElement(element))
        return refuse("an element of an unregistered type is read-only");

    abortSession(rt);

    const descriptor = host.environment.editToolFor(element);
    const product = isNew ? element : element.clone(true);
    beginCustody(host, product);
    enterEditSession(rt, {
        custody: true,
        product,
        descriptorId: descriptor?.id ?? null,
        params: {},
        isNew,
    });
    return OK;
}

// ---------------------------------------------------------------------------
// Teardown
// ---------------------------------------------------------------------------

/** Full teardown — the runtime detaching from the map. */
export function resetInteraction(rt: RuntimeState): void {
    abortSession(rt);
}
