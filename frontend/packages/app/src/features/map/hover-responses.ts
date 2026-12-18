// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * HOVER RESPONSES — what hovering a thing a feature drew that is not an element
 * tells the feature.
 *
 * The host keeps one hover: the pointer's nearest hit, an element (`hovered`) or
 * a store's object (`hoveredObject`), set through the map manager's hover path,
 * which withholds a clear while a surface over the map owns the pointer. The
 * dispatcher follows `hoveredObject` and tells the store's pick response, by its
 * `onHover`, when the pointer moves onto one of its objects and when it leaves
 * it: only on a change, never per pointer move. Hover follows deck's nearest
 * hit, as an element's does; there is no "elements first" for hover.
 */
import type { PickedRef, PickResponse } from "@opencop/contributions";
import type { PickResponseRegistry } from "@opencop/contributions/host";
import { useMapStore } from "~/features/map/core/map.store";

/**
 * Whether the pointer is over an element, or over a store's object that has a pick response
 * among `pickResponseRegistry` (the host's).
 */
export function hoveringPickable(pickResponseRegistry: PickResponseRegistry): boolean {
    const { hovered, hoveredObject } = useMapStore.getState();
    return (
        hovered !== null ||
        (hoveredObject !== null && pickResponseRegistry.get(hoveredObject.type) !== undefined)
    );
}

/**
 * Calls `listener` whenever what is hovered changes, element or object, and whenever a
 * pick response registers or leaves (which changes {@link hoveringPickable}).
 */
export function subscribeHover(
    pickResponseRegistry: PickResponseRegistry,
    listener: () => void,
): () => void {
    const unsubscribeStore = useMapStore.subscribe((state, previous) => {
        if (state.hovered !== previous.hovered || state.hoveredObject !== previous.hoveredObject)
            listener();
    });
    const unsubscribeResponses = pickResponseRegistry.subscribe(listener);
    return () => {
        unsubscribeStore();
        unsubscribeResponses();
    };
}

/**
 * Tell each store's pick response when the pointer's hover moves onto one of its objects
 * and off it. A response removed while it holds the hover hears the leave; one
 * registered under the hovered object's store hears the enter. Disposing sends the leave
 * too. Attached once per host, for its lifetime.
 */
export function attachHoverResponses(pickResponseRegistry: PickResponseRegistry): () => void {
    let last: { readonly ref: PickedRef; readonly response: PickResponse } | null = null;

    const sync = () => {
        const ref = useMapStore.getState().hoveredObject;
        const response = ref ? pickResponseRegistry.get(ref.type) : undefined;
        if (
            last &&
            ref &&
            last.ref.type === ref.type &&
            last.ref.key === ref.key &&
            last.response === response
        )
            return;
        last?.response.onHover?.(null);
        last = ref && response ? { ref, response } : null;
        if (last) last.response.onHover?.(last.ref);
    };

    const unsubscribeStore = useMapStore.subscribe((state, previous) => {
        if (state.hoveredObject !== previous.hoveredObject) sync();
    });
    const unsubscribeResponses = pickResponseRegistry.subscribe(sync);
    sync();
    return () => {
        unsubscribeStore();
        unsubscribeResponses();
        last?.response.onHover?.(null);
        last = null;
    };
}
