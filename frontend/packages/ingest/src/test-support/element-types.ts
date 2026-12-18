// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import {
    Element,
    featureCoordinates,
    featureElement,
    CircleGeometry,
    IconStyle,
    PointGeometry,
    Polygon,
    PolygonGeometry,
    ShapeStyle,
    Symbol,
    type ElementDecoders,
    type ElementTypeSource,
    type Position2D,
} from "@opencop/elements";
import type { ElementMessage } from "@opencop/proto";
import { MessageProcessor } from "../MessageProcessor";

/** An element-type source a test registers decoders in, as the host's registry would. */
export interface TestElementTypes extends ElementTypeSource {
    /** Adds `decoders` under their type; returns the removal. */
    register(decoders: ElementDecoders<never>): () => void;
}

/** An empty {@link TestElementTypes}: one store, notified after every change. */
export function createTestElementTypes(): TestElementTypes {
    let byType = new Map<string, ElementDecoders>();
    const listeners = new Set<() => void>();
    const changed = (next: Map<string, ElementDecoders>) => {
        byType = next;
        for (const listener of listeners) listener();
    };
    return {
        register(decoders) {
            const entry = decoders as ElementDecoders;
            changed(new Map(byType).set(entry.type, entry));
            return () => {
                if (byType.get(entry.type) !== entry) return;
                const next = new Map(byType);
                next.delete(entry.type);
                changed(next);
            };
        },
        decodersFor: (type) => byType.get(type),
        types: () => [...byType.keys()],
        subscribe(listener) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
    };
}

/**
 * An element-type source holding test decoders for `symbol`, `polygon` and `circle`, as their owners
 * register them in the app: ingest's own tests decode messages and rows of those types, and
 * this package may not import the plugins that own them.
 */
export function testElementTypes(): TestElementTypes {
    const types = createTestElementTypes();
    types.register({
        type: "symbol",
        fromMessage: (message: ElementMessage, meta) =>
            Symbol.create({
                position: message.positions as Position2D,
                sidc: message.values["symbol"].string as string,
                size: (message.values["size"]?.double as number) ?? 15,
                meta,
            }),
        fromFeature: (feature, meta) => {
            const el = featureElement(feature);
            return Element.create({
                ...meta,
                type: "symbol",
                code: el["symbol"] as string | undefined,
                geometry: PointGeometry.fromProperties(featureCoordinates(feature) as Position2D),
                style: IconStyle.fromProperties(el),
            });
        },
    });
    types.register({
        type: "polygon",
        fromMessage: (message: ElementMessage, meta) =>
            Polygon.create({ positions: message.positions as number[], meta }),
        fromFeature: (feature, meta) =>
            Element.create({
                ...meta,
                type: "polygon",
                geometry: PolygonGeometry.fromProperties(featureCoordinates(feature)),
                style: ShapeStyle.fromProperties(featureElement(feature)),
            }),
    });
    types.register({
        type: "circle",
        fromMessage: () => undefined,
        fromFeature: (feature, meta) => {
            const el = featureElement(feature);
            return Element.create({
                ...meta,
                type: "circle",
                geometry: CircleGeometry.fromProperties(
                    featureCoordinates(feature) as Position2D,
                    el,
                ),
                style: ShapeStyle.fromProperties(el),
            });
        },
    });
    return types;
}

/** A processor over {@link testElementTypes}. */
export function testProcessor(): MessageProcessor {
    return new MessageProcessor(testElementTypes());
}
