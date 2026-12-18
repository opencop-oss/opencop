// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { PartialOCFeature } from "./event.ts";
import type { ElementTypeLookup, FeatureMeta } from "./element-types.ts";
import type { Element } from "./Element.ts";

type Props = Record<string, unknown>;

/** A persisted row's positions, flattened: one point, a line's vertices, a polygon's outer ring. */
export function featureCoordinates(feature: PartialOCFeature): number[] {
    const geo = feature.geometry;
    if (geo.type === "Point") return geo.coordinates as number[];
    if (geo.type === "LineString") return (geo.coordinates as number[][]).flat();
    if (geo.type === "Polygon") return (geo.coordinates as number[][][])[0].flat();
    return [];
}

/** A persisted row's `modifier:*` properties, without the prefix. */
export function featureModifiers(props: Props): Record<string, string> {
    return Object.fromEntries(
        Object.entries(props)
            .filter(([key]) => key.startsWith("modifier:"))
            .map(([key, val]) => [key.slice(9), val as string]),
    );
}

/** A persisted row's element properties: what its type's `fromFeature` reads besides geometry. */
export function featureElement(feature: PartialOCFeature): Props {
    return feature.properties.opencop.element as unknown as Props;
}

/** A persisted row's element type. */
export function featureType(feature: PartialOCFeature): string {
    return featureElement(feature)["type"] as string;
}

/** A persisted row's identity, read once: what a type's `fromFeature` spreads into its element. */
function featureMeta(feature: PartialOCFeature): FeatureMeta {
    const { opencop } = feature.properties;
    const el = featureElement(feature);
    return {
        id: opencop.id,
        objectId: opencop.objectId,
        displayName: opencop.displayName,
        source: opencop.source,
        start: opencop.timestampz.start ?? undefined,
        time: opencop.timestampz.time ?? undefined,
        stale: opencop.timestampz.stale,
        attributes: opencop.attributes as Record<string, unknown>,
        speed: el["speed"] as number | null | undefined,
        course: el["course"] as number | null | undefined,
        heading: el["heading"] as number | null | undefined,
        hae: el["hae"] as number | undefined,
    };
}

/**
 * Reconstruct an {@link Element} from a {@link PartialOCFeature} produced by
 * {@link Element.toFeature}, with the decoders `types` holds for the row's type. Returns
 * `undefined` for a type no owner registered. `host` is identity the row does not carry, which
 * the host passes when it decodes an element again (its element class, so a historical element
 * keeps its key).
 */
export function elementFromFeature(
    feature: PartialOCFeature,
    types: ElementTypeLookup,
    host?: Pick<FeatureMeta, "elementClass">,
): Element | undefined {
    const decoders = types.decodersFor(featureType(feature));
    if (!decoders) return undefined;
    return decoders.fromFeature(feature, { ...featureMeta(feature), ...host });
}
