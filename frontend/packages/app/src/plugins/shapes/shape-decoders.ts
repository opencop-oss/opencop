// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import {
    Angle,
    Arrow,
    ArrowStyle,
    Circle,
    Element,
    Ellipse,
    Line,
    Point,
    PointStyle,
    Polygon,
    Rectangle,
    ShapeStyle,
    StrokeStyle,
    featureCoordinates,
    featureElement,
    CircleGeometry,
    EllipseGeometry,
    PointGeometry,
    PolygonGeometry,
    PolylineGeometry as Polyline,
    type ElementDecoders,
    type FeatureMeta,
    type PartialOCFeature,
    type Position2D,
} from "@opencop/elements";
import type { ElementMessage } from "@opencop/proto";

/** A line's stroke, from a wire message. */
function stroke(message: ElementMessage): StrokeStyle {
    return StrokeStyle.fromProperties({
        strokeColor: message.values["strokeColor"].string,
        strokeWeight: message.values["strokeWeight"].double,
        strokeStyle: message.values["strokeStyle"].string,
    });
}

/** An arrow's stroke and head size, from a wire message. */
function arrow(message: ElementMessage): ArrowStyle {
    return ArrowStyle.fromProperties({
        strokeColor: message.values["strokeColor"].string,
        strokeWeight: message.values["strokeWeight"].double,
        strokeStyle: message.values["strokeStyle"].string,
        size: message.values["size"]?.double,
    });
}

/** A closed shape's fill and outline, from a wire message. */
function shape(message: ElementMessage): ShapeStyle {
    return ShapeStyle.fromProperties({
        fillColor: message.values["fillColor"].string,
        strokeColor: message.values["strokeColor"].string,
        strokeWeight: message.values["strokeWeight"].double,
        strokeStyle: message.values["strokeStyle"].string,
    });
}

/** The decoders of one shape type: `fromMessage` as given, `fromFeature` from a row's parts. */
function decoders(
    type: string,
    fromMessage: ElementDecoders<ElementMessage>["fromMessage"],
    fromRow: (
        el: Record<string, unknown>,
        coordinates: number[],
    ) => Pick<Parameters<typeof Element.create>[0], "geometry" | "style">,
): ElementDecoders<ElementMessage> {
    return {
        type,
        fromMessage,
        fromFeature: (feature: PartialOCFeature, meta: FeatureMeta) =>
            Element.create({
                ...meta,
                type,
                ...fromRow(featureElement(feature), featureCoordinates(feature)),
            }),
    };
}

/** The shape types' decoders: from the wire and from a persisted row. */
export const SHAPE_DECODERS: readonly ElementDecoders<ElementMessage>[] = [
    decoders(
        "point",
        (message, meta) =>
            Point.create({
                position: message.positions as Position2D,
                style: new PointStyle({
                    color: message.values["fillColor"].string as string,
                    radius: (message.values["radius"]?.double as number) ?? 6,
                }),
                meta,
            }),
        (el, coordinates) => ({
            geometry: PointGeometry.fromProperties(coordinates as Position2D),
            style: PointStyle.fromProperties(el),
        }),
    ),
    decoders(
        "line",
        (message, meta) =>
            Line.create({ positions: message.positions as number[], style: stroke(message), meta }),
        (el, coordinates) => ({
            geometry: Polyline.fromProperties(coordinates),
            style: StrokeStyle.fromProperties(el),
        }),
    ),
    decoders(
        "arrow",
        (message, meta) =>
            Arrow.create({
                start: [message.positions[0], message.positions[1]],
                end: [message.positions[2], message.positions[3]],
                style: arrow(message),
                meta,
            }),
        (el, coordinates) => ({
            geometry: Polyline.fromProperties(coordinates),
            style: ArrowStyle.fromProperties(el),
        }),
    ),
    decoders(
        "angle",
        (message, meta) =>
            Angle.create({
                first: [message.positions[0], message.positions[1]],
                second: [message.positions[2], message.positions[3]],
                third: [message.positions[4], message.positions[5]],
                style: stroke(message),
                meta,
            }),
        (el, coordinates) => ({
            geometry: Polyline.fromProperties(coordinates),
            style: StrokeStyle.fromProperties(el),
        }),
    ),
    decoders(
        "polygon",
        (message, meta) =>
            Polygon.create({
                positions: message.positions as number[],
                style: shape(message),
                meta,
            }),
        (el, coordinates) => ({
            geometry: PolygonGeometry.fromProperties(coordinates),
            style: ShapeStyle.fromProperties(el),
        }),
    ),
    decoders(
        "rectangle",
        (message, meta) =>
            Rectangle.create({
                positions: message.positions as number[],
                style: shape(message),
                meta,
            }),
        (el, coordinates) => ({
            geometry: PolygonGeometry.fromProperties(coordinates),
            style: ShapeStyle.fromProperties(el),
        }),
    ),
    decoders(
        "circle",
        (message, meta) =>
            Circle.create({
                origin: message.positions as Position2D,
                radius: message.values["radius"].double as number,
                style: shape(message),
                meta,
            }),
        (el, coordinates) => ({
            geometry: CircleGeometry.fromProperties(coordinates as Position2D, el),
            style: ShapeStyle.fromProperties(el),
        }),
    ),
    decoders(
        "ellipse",
        (message, meta) =>
            Ellipse.create({
                origin: message.positions as Position2D,
                major: message.values["major"].double as number,
                minor: message.values["minor"].double as number,
                bearing: message.values["bearing"].double as number,
                style: shape(message),
                meta,
            }),
        (el, coordinates) => ({
            geometry: EllipseGeometry.fromProperties(coordinates as Position2D, el),
            style: ShapeStyle.fromProperties(el),
        }),
    ),
];
