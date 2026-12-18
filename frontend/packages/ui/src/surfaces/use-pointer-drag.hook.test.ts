// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { renderHook } from "@testing-library/react";
import type { PointerEvent } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { usePointerDrag } from "./use-pointer-drag.hook";

/** A stand-in for the bound element, tracking pointer capture the way a browser does. */
function makeTarget() {
    const captured = new Set<number>();
    return {
        setPointerCapture: (id: number) => captured.add(id),
        hasPointerCapture: (id: number) => captured.has(id),
        releasePointerCapture: (id: number) => captured.delete(id),
        drop: (id: number) => captured.delete(id),
    };
}

type Target = ReturnType<typeof makeTarget>;

const pointer = (target: Target, clientY: number, button = 0) =>
    ({
        currentTarget: target,
        pointerId: 1,
        button,
        clientX: 0,
        clientY,
    }) as unknown as PointerEvent<HTMLElement>;

function setup(threshold = 4) {
    const onDrag = vi.fn();
    const { result } = renderHook(() => usePointerDrag<string>({ axis: "y", threshold, onDrag }));
    const target = makeTarget();
    const handlers = () => result.current.bind("row");
    return { result, onDrag, target, handlers };
}

afterEach(() => {
    document.body.style.cursor = "";
});

describe("usePointerDrag", () => {
    it("treats a press that moves less than the threshold as a click", () => {
        const { result, onDrag, target, handlers } = setup();
        handlers().onPointerDown(pointer(target, 100));
        handlers().onPointerMove(pointer(target, 102));
        handlers().onPointerUp(pointer(target, 102));

        expect(onDrag).not.toHaveBeenCalled();
        expect(result.current.consumeClick()).toBe(false);
    });

    it("drags past the threshold and swallows exactly one following click", () => {
        const { result, onDrag, target, handlers } = setup();
        handlers().onPointerDown(pointer(target, 100));
        handlers().onPointerMove(pointer(target, 110));
        expect(onDrag).toHaveBeenCalledWith(10, "row");
        expect(document.body.style.cursor).toBe("row-resize");

        handlers().onPointerMove(pointer(target, 113));
        expect(onDrag).toHaveBeenLastCalledWith(3, "row");

        handlers().onPointerUp(pointer(target, 113));
        expect(document.body.style.cursor).toBe("");
        expect(result.current.consumeClick()).toBe(true);
        expect(result.current.consumeClick()).toBe(false);
    });

    it("does not swallow a click after a cancelled drag", () => {
        const { result, target, handlers } = setup();
        handlers().onPointerDown(pointer(target, 100));
        handlers().onPointerMove(pointer(target, 120));
        handlers().onPointerCancel(pointer(target, 120));

        expect(document.body.style.cursor).toBe("");
        expect(result.current.consumeClick()).toBe(false);
    });

    it("ends the drag and restores the cursor when pointer capture is lost", () => {
        const { result, onDrag, target, handlers } = setup();
        handlers().onPointerDown(pointer(target, 100));
        handlers().onPointerMove(pointer(target, 120));
        expect(document.body.style.cursor).toBe("row-resize");

        target.drop(1);
        handlers().onLostPointerCapture(pointer(target, 120));
        expect(document.body.style.cursor).toBe("");

        handlers().onPointerMove(pointer(target, 140));
        expect(onDrag).toHaveBeenCalledOnce();
        expect(result.current.consumeClick()).toBe(false);
    });

    it("does not swallow a keyboard click after a drag", () => {
        const { result, target, handlers } = setup();
        handlers().onPointerDown(pointer(target, 100));
        handlers().onPointerMove(pointer(target, 120));
        handlers().onPointerUp(pointer(target, 120));

        expect(result.current.consumeClick({ detail: 0 })).toBe(false);
    });

    it("swallows a mouse click after a drag when given the event", () => {
        const { result, target, handlers } = setup();
        handlers().onPointerDown(pointer(target, 100));
        handlers().onPointerMove(pointer(target, 120));
        handlers().onPointerUp(pointer(target, 120));

        expect(result.current.consumeClick({ detail: 1 })).toBe(true);
    });

    it("ignores a press from a button other than the primary", () => {
        const { onDrag, target, handlers } = setup();
        handlers().onPointerDown(pointer(target, 100, 2));
        handlers().onPointerMove(pointer(target, 120, 2));
        expect(onDrag).not.toHaveBeenCalled();
    });
});
