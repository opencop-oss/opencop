// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it, vi } from "vitest";
import { createInteractionRuntime } from "./create";
import type { InteractionRuntime } from "./contract";
import { activate } from "./session/commands";
import { getInteractionState } from "./session/interaction.store";
import { subscribeSessionLifecycle } from "./session/session-lifecycle";
import { isEscapeSlotActive, registerEscapeClaimant } from "./arbitration/escape-claimants";
import { matchKeyBinding, registerKeyBinding } from "./arbitration/key-bindings";
import { currentSurface, openSurface } from "./arbitration/surface";
import { currentPointerOwner } from "./arbitration/pointer-owners";
import { getHost } from "./host";
import { fakeHost, lineFixture } from "~/test/interaction-runtime-harness";
import { registerTool } from "~/test/registries";

/**
 * Two runtimes in one process share nothing: each holds its own session, host, owners,
 * claimants, key bindings, surface and listeners, so a second map — or a second test —
 * starts clean and never hears the first.
 */

const detach: Array<() => void> = [];
afterEach(() => {
    detach.splice(0).forEach((dispose) => dispose());
});

function attached(): { runtime: InteractionRuntime; host: ReturnType<typeof fakeHost>["host"] } {
    const runtime = createInteractionRuntime();
    const { host } = fakeHost();
    runtime.attach(host);
    detach.push(() => runtime.detach());
    return { runtime, host };
}

describe("two interaction runtimes", () => {
    it("hold their own host, session and lifecycle listeners", () => {
        registerTool(lineFixture);
        const a = attached();
        const b = attached();
        const heardByB = vi.fn();
        detach.push(subscribeSessionLifecycle(b.runtime, heardByB));

        expect(activate(a.runtime, lineFixture.id)).toEqual({ ok: true });

        expect(getHost(a.runtime)).toBe(a.host);
        expect(getHost(b.runtime)).toBe(b.host);
        expect(getInteractionState(a.runtime).session.kind).toBe("draw");
        expect(getInteractionState(b.runtime).session.kind).toBe("idle");
        expect(heardByB).not.toHaveBeenCalled();
    });

    it("hold their own Escape claimants, key bindings and map surface", () => {
        const a = createInteractionRuntime();
        const b = createInteractionRuntime();
        detach.push(
            registerEscapeClaimant(a, "map-selection", { isActive: () => true, dismiss: vi.fn() }),
            registerKeyBinding(a, {
                key: "c",
                modifier: "ctrlOrMeta",
                canRun: () => true,
                run: vi.fn(),
            }),
            openSurface(a, { id: "map-context-menu", close: vi.fn() }),
        );

        expect(isEscapeSlotActive(a, "map-selection")).toBe(true);
        expect(isEscapeSlotActive(b, "map-selection")).toBe(false);
        expect(matchKeyBinding(a, { key: "c", ctrlKey: true, metaKey: false })).toBeDefined();
        expect(matchKeyBinding(b, { key: "c", ctrlKey: true, metaKey: false })).toBeUndefined();
        expect(currentSurface(a)?.id).toBe("map-context-menu");
        expect(currentSurface(b)).toBeNull();
    });

    it("arbitrate their own pointer: a session in one leaves the other's ambient owner in place", () => {
        registerTool(lineFixture);
        const a = attached();
        const b = attached();

        activate(a.runtime, lineFixture.id);

        expect(currentPointerOwner(a.runtime)).toBe("session");
        expect(currentPointerOwner(b.runtime)).toBe("ambient");
    });
});
