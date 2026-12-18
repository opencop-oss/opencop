// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { SHAPE_DECODERS } from "./shape-decoders";
import { LuRadius } from "react-icons/lu";
import {
    MdArrowOutward,
    MdOutlineHexagon,
    MdOutlinePolyline,
    MdOutlineRectangle,
} from "react-icons/md";
import { RxAngle } from "react-icons/rx";
import { TbPointFilled } from "react-icons/tb";
import {
    translationsFrom,
    type ContributionContext,
    type ElementMapper,
} from "@opencop/contributions";
import { lineSpec, pointSpec, shapeSpec } from "./style-specs";
import { ELEMENT_STORE_ID, kits, type StyleSpec } from "@opencop/tools";
import type { Element } from "@opencop/elements";
import { AngleMapper } from "./mappers/AngleMapper";
import { ArrowMapper } from "./mappers/ArrowMapper";
import { CircleMapper } from "./mappers/CircleMapper";
import { EllipseMapper } from "./mappers/EllipseMapper";
import { LineMapper } from "./mappers/LineMapper";
import { PointMapper } from "./mappers/PointMapper";
import { PolygonMapper } from "./mappers/PolygonMapper";
import { RectangleMapper } from "./mappers/RectangleMapper";
import {
    drawArrowPreview,
    drawCirclePreview,
    drawClosedPathPreview,
    drawOpenPathPreview,
    drawPointPreview,
    shapePreview,
    type ShapeDrawer,
} from "./shape-preview";
import { ArrowGlyph, EllipseGlyph, LineGlyph, PointGlyph, PolygonGlyph } from "./details-glyphs";
import { arrowPosition, centerPosition } from "./details-positions";
import { AngleEditForm, ArrowEditForm, CircleEditForm } from "./edit-forms/shape-edit-forms";
import { ShapeSummary } from "./ShapeSummary";
import { AngleMenuBlock } from "./AngleMenuBlock";

/**
 * The generic-shape subject: point / line / arrow / angle / polygon / circle /
 * rectangle (+ the wire-only ellipse mapper). It contributes its full concern
 * set — draw tools (each from its built-in draw kit) and scene mappers — through
 * the one {@link ContributionContext}, exactly as a plugin's `install(ctx)`
 * would. This replaces the three scattered central registrars (native tools,
 * the shape slice of the renderer list, the built-in edit handlers).
 */

/** Every element type this subject draws, for the contributions they all share. */
const SHAPE_TYPES = [
    "point",
    "line",
    "arrow",
    "angle",
    "polygon",
    "circle",
    "rectangle",
    "ellipse",
];

/**
 * A shape's mapper, with its thumbnail and its text toggle. `textOrder` places
 * the toggle in the map settings.
 */
function shapeMapper<E extends Element, S>(
    mapper: ElementMapper<E, S>,
    draw: ShapeDrawer,
    textOrder: number,
): ElementMapper<E, S> {
    return {
        type: mapper.type,
        selector: mapper.selector,
        map: (element, state) => mapper.map(element, state),
        preview: (element) => shapePreview(draw, element),
        textSetting: {
            labelKey: `shapes:mapSettings.textLabels.${mapper.type}`,
            placement: { order: textOrder },
        },
    };
}

/** The shapes' draw tools, in the draw strip's order. */
const SHAPE_TOOLS = [
    {
        id: "pointTool",
        type: "point",
        label: "point",
        shortcut: "p",
        icon: TbPointFilled,
        draw: kits.point,
    },
    {
        id: "lineTool",
        type: "line",
        label: "line",
        shortcut: "l",
        icon: MdOutlinePolyline,
        draw: kits.line,
    },
    {
        id: "arrowTool",
        type: "arrow",
        label: "arrow",
        shortcut: "a",
        icon: MdArrowOutward,
        draw: kits.arrow,
    },
    {
        id: "angleTool",
        type: "angle",
        label: "angle",
        shortcut: "n",
        icon: RxAngle,
        draw: kits.angle,
    },
    {
        id: "polygonTool",
        type: "polygon",
        label: "polygon",
        shortcut: "g",
        icon: MdOutlineHexagon,
        draw: kits.polygon,
    },
    {
        id: "circleTool",
        type: "circle",
        label: "circle",
        shortcut: "c",
        icon: LuRadius,
        draw: kits.circle,
    },
    {
        id: "rectangleTool",
        type: "rectangle",
        label: "rectangle",
        shortcut: undefined,
        icon: MdOutlineRectangle,
        draw: kits.rectangle,
    },
] as const;

/**
 * The formatting bar's inputs per shape type, for whatever session draws or edits one. The
 * ellipse has none: it has no draw tool, and the toolbar has never offered it inputs.
 */
const SHAPE_STYLES: Readonly<Record<string, readonly StyleSpec[]>> = {
    point: pointSpec,
    line: lineSpec,
    arrow: lineSpec,
    angle: lineSpec,
    polygon: shapeSpec,
    circle: shapeSpec,
    rectangle: shapeSpec,
};

export function installShapes(ctx: ContributionContext): void {
    for (const bundle of translationsFrom(
        import.meta.glob("./locales/*/*.json", { eager: true, import: "default" }),
    ))
        ctx.registerTranslations(bundle);
    // Each tool, and its toolbar button under the same short id, in the draw strip.
    SHAPE_TOOLS.forEach(({ id, type, label, shortcut, icon, draw }, order) => {
        ctx.registerTool({ id, produces: { store: ELEMENT_STORE_ID, type }, draw });
        ctx.registerToolbarItem({
            id,
            toolId: id,
            label,
            labelKey: `shapes:toolbar.${id}`,
            icon,
            shortcut,
            placement: { order },
        });
    });

    // Each type's decoders, and the formatting bar's inputs for the types the toolbar draws.
    for (const decoders of SHAPE_DECODERS)
        ctx.registerElementType({ ...decoders, style: SHAPE_STYLES[decoders.type] });
    ctx.registerElementMapper(shapeMapper(new PointMapper(), drawPointPreview, 80));
    ctx.registerElementMapper(shapeMapper(new LineMapper(), drawOpenPathPreview, 90));
    ctx.registerElementMapper(shapeMapper(new ArrowMapper(), drawArrowPreview, 50));
    ctx.registerElementMapper(shapeMapper(new AngleMapper(), drawOpenPathPreview, 60));
    ctx.registerElementMapper(shapeMapper(new PolygonMapper(), drawClosedPathPreview, 10));
    ctx.registerElementMapper(shapeMapper(new CircleMapper(), drawCirclePreview, 40));
    ctx.registerElementMapper(shapeMapper(new RectangleMapper(), drawClosedPathPreview, 20));
    // Ellipse has no draw tool (it arrives from the wire) — mapper only.
    ctx.registerElementMapper(shapeMapper(new EllipseMapper(), drawClosedPathPreview, 30));

    // The details panel: glyphs where the host's default (a circle for a point
    // geometry, else a rectangle) is not the shape's own; coordinate rows for
    // shapes that are not a single point; geometry inputs for the shapes that have them.
    ctx.registerDetailsHeader({ type: "point", typeIcon: PointGlyph });
    ctx.registerDetailsHeader({ type: "line", typeIcon: LineGlyph });
    ctx.registerDetailsHeader({ type: "polygon", typeIcon: PolygonGlyph });
    ctx.registerDetailsHeader({ type: "ellipse", typeIcon: EllipseGlyph });
    ctx.registerDetailsHeader({ type: "arrow", typeIcon: ArrowGlyph });
    ctx.registerDetailsCoordinateRow({ id: "middle", type: "arrow", row: arrowPosition });
    for (const type of ["circle", "ellipse"]) {
        ctx.registerDetailsCoordinateRow({ id: "center", type, row: centerPosition });
    }
    // The map's right-click menu: drop a point where it was opened, and an
    // angle's reading with a choice of angle unit.
    ctx.registerContextMenuItem({
        id: "drop-point",
        placement: { order: 10 },
        target: { kind: "ground" },
        mutates: true,
        labelKey: "shapes:contextMenu.dropPoint",
        activate: { toolId: "pointTool", placeAt: true },
    });
    ctx.registerContextMenuItem({
        id: "angle",
        placement: { order: 20 },
        target: { kind: "object", type: "angle" },
        Content: AngleMenuBlock,
    });

    for (const type of SHAPE_TYPES) {
        ctx.registerDetailsInfoSection({
            id: "summary",
            type,
            // Under the element's coordinates, before its timestamps.
            placement: { at: { anchor: "coordinates", side: "after" } },
            Component: ShapeSummary,
        });
    }
    ctx.registerDetailsEditForm({
        id: "circle",
        type: "circle",
        Component: CircleEditForm,
    });
    ctx.registerDetailsEditForm({
        id: "arrow",
        type: "arrow",
        Component: ArrowEditForm,
    });
    ctx.registerDetailsEditForm({
        id: "angle",
        type: "angle",
        Component: AngleEditForm,
    });
}
