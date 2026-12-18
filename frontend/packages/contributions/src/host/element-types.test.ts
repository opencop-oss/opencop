// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from "vitest";
import {
    Element,
    Point,
    PointGeometry,
    PointStyle,
    Polygon,
    type ElementMeta,
} from "@opencop/elements";
import type { ElementTypeRegistration } from "../element-type.ts";
import { createContainment, nativeOwner, pluginOwner } from "../containment/index.ts";
import { createElementTypeHostRegistry } from "./element-types.ts";
import { ContributionRefusal } from "./refusal.ts";

function setup(onRegistered?: (type: string, ownerId: string) => void) {
    const log = { error: vi.fn(), warn: vi.fn() };
    const onFailure = vi.fn();
    const registry = createElementTypeHostRegistry({
        containment: createContainment({ log, onFailure }),
        environment: {
            translationExists: () => false,
            legacyTypeOwner: (type) =>
                ({ symbol: "opencop.mil-symbols", polygon: "opencop.shapes" })[type],
        },
        onRegistered,
    });
    return { registry, onFailure };
}

/** A point carrying the stored name the host hands the decoders, as an owner's decoder builds it. */
const at = (positions: number[], meta: Partial<ElementMeta>) =>
    Element.create({
        ...meta,
        type: meta.type!,
        geometry: new PointGeometry([positions[0], positions[1]]),
        style: new PointStyle({ color: "#00ff00ff", radius: 4 }),
    });

const registration = (
    type: string,
    overrides: Partial<ElementTypeRegistration<{ positions: number[] }>> = {},
): ElementTypeRegistration =>
    ({
        type,
        fromMessage: (message: { positions: number[] }, meta: Partial<ElementMeta>) =>
            at(message.positions, meta),
        fromFeature: (_feature: unknown, meta: Partial<ElementMeta>) => at([0, 0], meta),
        ...overrides,
    }) as ElementTypeRegistration;

describe("createElementTypeHostRegistry", () => {
    it("lets a legacy name's owner register it as it is", () => {
        const { registry } = setup();
        registry.register(pluginOwner("opencop.mil-symbols"), registration("symbol"));

        expect(registry.decodersFor("symbol")).toBeDefined();
        expect(registry.ownerOf("symbol")).toBe("opencop.mil-symbols");
    });

    it("refuses a legacy name no owner is assigned", () => {
        const { registry } = setup();

        expect(() =>
            registry.register(pluginOwner("opencop.textbox"), registration("textbox")),
        ).toThrow(/no owner here may register/);
    });

    it("refuses a legacy name to any other owner", () => {
        const { registry } = setup();

        expect(() => registry.register(pluginOwner("acme.other"), registration("symbol"))).toThrow(
            ContributionRefusal,
        );
        expect(registry.decodersFor("symbol")).toBeUndefined();
    });

    it("stores a new type under its owner, and decodes a message carrying the full name", () => {
        const { registry } = setup();
        registry.register(pluginOwner("acme.fixture"), registration("thing"));

        expect(registry.decodersFor("thing")).toBeUndefined();
        const decoders = registry.decodersFor("acme.fixture:thing");
        expect(decoders?.type).toBe("acme.fixture:thing");
        expect(decoders?.fromMessage({ positions: [3, 4] }, {})?.geometry.getAllPos()).toEqual([
            3, 4,
        ]);
    });

    it("hands both decoders the stored name, which a decoder building from `meta` carries", () => {
        const { registry } = setup();
        registry.register(pluginOwner("acme.fixture"), registration("thing"));
        const decoders = registry.decodersFor("acme.fixture:thing")!;

        expect(decoders.fromMessage({ positions: [1, 2] }, {})?.type).toBe("acme.fixture:thing");
        const row = decoders.fromMessage({ positions: [1, 2] }, {})!.toFeature();
        expect(decoders.fromFeature(row, {})?.type).toBe("acme.fixture:thing");
    });

    it("drops an element its decoder built of another type, reported against the owner", () => {
        const { registry, onFailure } = setup();
        // The short name, as written in the registration: no lookup keys by it.
        registry.register(
            pluginOwner("acme.fixture"),
            registration("thing", {
                fromMessage: (message, meta) => at(message.positions, { ...meta, type: "thing" }),
                fromFeature: () => Point.create({ position: [0, 0] }),
            }),
        );
        const decoders = registry.decodersFor("acme.fixture:thing")!;

        expect(decoders.fromMessage({ positions: [1, 2] }, {})).toBeUndefined();
        expect(decoders.fromFeature(Point.create({ position: [0, 0] }).toFeature(), {})).toBe(
            undefined,
        );
        expect(onFailure).toHaveBeenCalledWith(
            expect.objectContaining({
                contribution: "element-type/acme.fixture:thing",
                phase: "fromMessage",
            }),
            expect.objectContaining({ message: expect.stringContaining('"thing"') }),
        );
        expect(onFailure).toHaveBeenCalledWith(
            expect.objectContaining({ phase: "fromFeature" }),
            expect.objectContaining({ message: expect.stringContaining('"point"') }),
        );
    });

    it("refuses a second registration of a type, writing neither store", () => {
        const { registry } = setup();
        const first = registration("thing");
        registry.register(nativeOwner("opencop.a"), first);

        expect(() => registry.register(nativeOwner("opencop.a"), registration("thing"))).toThrow(
            /"opencop.a:thing" is already held by "opencop.a"/,
        );
        expect(registry.getEntries()).toHaveLength(1);
    });

    it("keeps the type's editing concerns and removes both stores on dispose", () => {
        const { registry } = setup();
        const onCommit = vi.fn();
        const dispose = registry.register(
            nativeOwner("opencop.shapes"),
            registration("polygon", { style: [], onCommit }),
        );
        // Contained, so it is a wrapper: what it calls is the owner's hook.
        registry.concernsFor("polygon")?.onCommit?.({} as never);
        expect(onCommit).toHaveBeenCalledOnce();

        dispose();

        expect(registry.concernsFor("polygon")).toBeUndefined();
        expect(registry.decodersFor("polygon")).toBeUndefined();
    });

    it("contains a decoder that throws: that message is dropped and the throw reported", () => {
        const { registry, onFailure } = setup();
        registry.register(
            nativeOwner("opencop.a"),
            registration("thing", {
                fromMessage: () => {
                    throw new Error("bad message");
                },
            }),
        );

        const decoded = registry
            .decodersFor("opencop.a:thing")
            ?.fromMessage({ positions: [0, 0] }, {});

        expect(decoded).toBeUndefined();
        expect(onFailure).toHaveBeenCalledWith(
            expect.objectContaining({
                contribution: "element-type/opencop.a:thing",
                phase: "fromMessage",
            }),
            expect.any(Error),
        );
    });

    it("never stops decoding a type whose decoder threw many times in a row", () => {
        const { registry, onFailure } = setup();
        let broken = true;
        registry.register(
            nativeOwner("opencop.a"),
            registration("thing", {
                fromMessage: (message: { positions: number[] }, meta: Partial<ElementMeta>) => {
                    if (broken) throw new Error("bad message");
                    return at(message.positions, meta);
                },
            }),
        );
        const decoders = registry.decodersFor("opencop.a:thing")!;

        // Far past the breaker's streak: each bad message is dropped and reported.
        for (let i = 0; i < 50; i++) {
            expect(decoders.fromMessage({ positions: [0, 0] }, {})).toBeUndefined();
        }
        broken = false;

        expect(onFailure).toHaveBeenCalledTimes(50);
        expect(decoders.fromMessage({ positions: [1, 2] }, {})?.type).toBe("opencop.a:thing");
    });

    it("answers every lookup for a type before any listener hears it registered", () => {
        const { registry } = setup((type) => heard.push(`retired other drawers of ${type}`));
        const heard: string[] = [];
        registry.subscribe(() =>
            heard.push(
                `${registry.types().join()} ${registry.ownerOf("opencop.a:thing")} ${
                    registry.decodersFor("opencop.a:thing") !== undefined
                } ${registry.concernsFor("opencop.a:thing") !== undefined}`,
            ),
        );

        const dispose = registry.register(nativeOwner("opencop.a"), registration("thing"));
        dispose();

        expect(heard).toEqual([
            "retired other drawers of opencop.a:thing",
            "opencop.a:thing opencop.a true true",
            " undefined false false",
        ]);
    });

    it("owns an element while its type is registered", () => {
        const { registry } = setup();
        const polygon = Polygon.create({ positions: [0, 0, 1, 1, 1, 0] });

        expect(registry.owns(polygon)).toBe(false);

        const dispose = registry.register(nativeOwner("opencop.shapes"), registration("polygon"));
        expect(registry.owns(polygon)).toBe(true);

        dispose();
        expect(registry.owns(polygon)).toBe(false);
    });
});
