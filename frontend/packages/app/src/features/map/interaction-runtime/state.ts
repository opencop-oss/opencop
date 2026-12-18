// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { createStore, type StoreApi } from "zustand/vanilla";
import type { ToolDescriptor, ToolParams } from "@opencop/tools";
import type { InteractionHost } from "./contract";
import type { InteractionState } from "./session/interaction.store";
import type { SessionLifecycleListener } from "./session/session-lifecycle";
import type { GrammarResolution } from "./session/grammar-resolution";
import type { PointerOwner, PointerSlot } from "./arbitration/pointer-owners";
import type { KeyBinding } from "./arbitration/key-bindings";
import type { EscapeClaimant, EscapeSlot } from "./arbitration/escape-claimants";
import type { ContextMenuInvocation, MapSurface } from "./arbitration/surface";

/**
 * Everything one interaction runtime holds: the session store and its epoch counter, the
 * attached host, the listeners of the session's lifecycle and of a session entering, the
 * pointer owners, key bindings and Escape claimants, the open map surface, and the grammar
 * each descriptor last resolved to. Made by `createInteractionRuntime()` and handed to every
 * function that reads or writes it, so two runtimes share nothing and no module holds state.
 */
export interface RuntimeState {
    /** The host the runtime is attached to, or `null` before `attach` and after `detach`. */
    host: InteractionHost | null;
    readonly store: StoreApi<InteractionState>;
    /** The last epoch handed out: monotonic, so a (kind, epoch) pair never repeats. */
    epoch: number;
    readonly lifecycleListeners: Set<SessionLifecycleListener>;
    readonly enterListeners: Set<() => void>;
    /** The unsubscribe of the edited element's geometry listener, while an edit runs. */
    geometryUnsubscribe: (() => void) | null;
    readonly grammarResolutions: WeakMap<
        ToolDescriptor,
        { readonly params: ToolParams; readonly resolution: GrammarResolution }
    >;
    readonly pointerOwners: Map<PointerSlot, PointerOwner>;
    readonly pointerOwnerUnsubscribes: Map<PointerSlot, () => void>;
    readonly pointerListeners: Set<() => void>;
    readonly keyBindings: Map<string, KeyBinding>;
    readonly escapeClaimants: Map<EscapeSlot, EscapeClaimant>;
    surface: MapSurface | null;
    readonly surfaceListeners: Set<() => void>;
    contextMenuOpener: ((at: ContextMenuInvocation) => void) | null;
}

/** A runtime's state, empty and idle. */
export function createRuntimeState(initial: InteractionState): RuntimeState {
    return {
        host: null,
        store: createStore<InteractionState>(() => initial),
        epoch: 0,
        lifecycleListeners: new Set(),
        enterListeners: new Set(),
        geometryUnsubscribe: null,
        grammarResolutions: new WeakMap(),
        pointerOwners: new Map(),
        pointerOwnerUnsubscribes: new Map(),
        pointerListeners: new Set(),
        keyBindings: new Map(),
        escapeClaimants: new Map(),
        surface: null,
        surfaceListeners: new Set(),
        contextMenuOpener: null,
    };
}
