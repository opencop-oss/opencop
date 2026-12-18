// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, type MouseEvent, type PointerEvent } from "react";

export interface PointerDragOptions<K> {
    /** The axis the drag reports movement along. */
    axis: "x" | "y";
    /** How far (px) a press travels before it counts as a drag. 0 starts on press. */
    threshold?: number;
    /** Called with the movement since the last call, and the key the press was bound with. */
    onDrag: (delta: number, key: K) => void;
}

interface DragState<K> {
    key: K;
    start: number;
    last: number;
    dragging: boolean;
}

/**
 * Pointer-captured dragging along one axis.
 * `bind(key)` returns the pointer handlers for one element; `consumeClick(event)` reports (once)
 * whether the press that produced a click was a drag, so a draggable header can skip the
 * click that ends a drag. Given the click event, a keyboard click (`detail` 0) is never skipped.
 */
export function usePointerDrag<K>({ axis, threshold = 0, onDrag }: PointerDragOptions<K>) {
    const stateRef = useRef<DragState<K> | null>(null);
    const draggedRef = useRef(false);
    const cursor = axis === "y" ? "row-resize" : "col-resize";
    const position = (e: PointerEvent) => (axis === "y" ? e.clientY : e.clientX);

    // Leave no resize cursor behind if the element unmounts mid-drag.
    useEffect(
        () => () => {
            if (stateRef.current?.dragging) document.body.style.cursor = "";
        },
        [],
    );

    const end = (e: PointerEvent<HTMLElement>, completed: boolean) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
        }
        if (stateRef.current?.dragging) {
            document.body.style.cursor = "";
            // A cancelled press is followed by no click, so there is nothing to skip.
            draggedRef.current = completed;
        }
        stateRef.current = null;
    };

    const bind = (key: K, canStart: (e: PointerEvent<HTMLElement>) => boolean = () => true) => ({
        onPointerDown: (e: PointerEvent<HTMLElement>) => {
            draggedRef.current = false;
            if (e.button !== 0 || !canStart(e)) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            const at = position(e);
            stateRef.current = { key, start: at, last: at, dragging: threshold === 0 };
            if (threshold === 0) document.body.style.cursor = cursor;
        },
        onPointerMove: (e: PointerEvent<HTMLElement>) => {
            const drag = stateRef.current;
            if (!drag || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
            const at = position(e);
            if (!drag.dragging) {
                if (Math.abs(at - drag.start) < threshold) return;
                drag.dragging = true;
                document.body.style.cursor = cursor;
            }
            onDrag(at - drag.last, drag.key);
            drag.last = at;
        },
        onPointerUp: (e: PointerEvent<HTMLElement>) => end(e, true),
        onPointerCancel: (e: PointerEvent<HTMLElement>) => end(e, false),
        // Capture lost mid-drag (element removed, capture taken elsewhere): no click follows.
        onLostPointerCapture: (e: PointerEvent<HTMLElement>) => end(e, false),
    });

    const consumeClick = (event?: Pick<MouseEvent, "detail">) => {
        const was = draggedRef.current;
        draggedRef.current = false;
        return was && event?.detail !== 0;
    };

    return { bind, consumeClick };
}
