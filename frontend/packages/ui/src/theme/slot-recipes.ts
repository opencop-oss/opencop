// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { ThemingConfig } from "@chakra-ui/react";
import { FLUSHED_FOCUS, FLUSHED_INVALID_FOCUS, FLUSHED_TRIGGER_FOCUS } from "./flushed-focus";
import { INPUT_TEXT_INSET } from "./input-text-inset.ts";

/** The accordion chevron shared by the panel card and section header recipes. */
const PANEL_CHEVRON = {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    boxSize: "14px",
    p: "0",
    bg: "transparent",
    color: "fg.muted",
    cursor: "pointer",
    "& svg": { transition: "transform 0.2s ease" },
    "&[aria-expanded=false] svg": { transform: "rotate(-90deg)" },
    _focusVisible: {
        outline: "2px solid",
        outlineColor: "brand.focusRing",
        borderRadius: "xs",
    },
} as const;

/** The app's one slider look: thin neutral track, accent range, white thumb. */
const SLIDER_LOOK = {
    track: { bg: "border.muted", shadow: "none" },
    range: { bg: "active" },
    thumb: { bg: "white", borderWidth: "0" },
} as const;

/**
 * The first section in a stack drops the rule above its header: the panel header, tabs or search
 * above it already separate it. Reaches the header whether it sits directly in the section or one
 * wrapper down. `:first-of-type` rather than `:first-child`, which Emotion flags as SSR-unsafe.
 */
export const FIRST_SECTION_NO_RULE = {
    "& > :first-of-type > [data-section-header], & > :first-of-type > * > [data-section-header]": {
        borderTopWidth: "0",
    },
} as const;

/** The select slots the `panel` and `row` sizes share; they differ only in trigger height. */
const PANEL_SELECT_PARTS = {
    content: { p: "1", textStyle: "xs" },
    trigger: { textStyle: "xs", gap: "1" },
    indicator: { _icon: { width: "3.5", height: "3.5" } },
    item: { py: "1", px: "1.5" },
    itemGroup: { mt: "1" },
    itemGroupLabel: { py: "1", px: "1.5" },
} as const;

export const slotRecipes: NonNullable<ThemingConfig["slotRecipes"]> = {
    /**
     * A drawer's Overview and Settings fields (`FieldGroups`, `FieldSection`, `DetailTable compact`):
     * named groups, each a chevron and an uppercase heading with no rule under it, the fields
     * indented under the heading's text, in columns of muted labels over values in the foreground
     * colour.
     */
    fieldGroups: {
        slots: [
            "root",
            "header",
            "heading",
            "trigger",
            "indicator",
            "content",
            "grid",
            "item",
            "label",
            "value",
        ],
        base: {
            root: { display: "flex", flexDirection: "column", gap: "4" },
            header: {
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "3",
                mb: "2",
            },
            heading: {
                fontFamily: "heading",
                textStyle: "xs",
                fontWeight: "bold",
                letterSpacing: "widest",
                textTransform: "uppercase",
                color: "fg",
            },
            trigger: {
                display: "flex",
                alignItems: "center",
                gap: "2",
                cursor: "pointer",
                textTransform: "inherit",
                "&[aria-disabled=true]": { cursor: "default" },
            },
            indicator: {
                display: "flex",
                color: "fg.muted",
                transition: "transform 0.15s",
                _closed: { transform: "rotate(-90deg)" },
                _icon: { boxSize: "3" },
                "[data-part=trigger]:not([aria-disabled=true]):hover &": { color: "active" },
            },
            // Past the chevron (12px icon, 8px gap), so the fields sit under the heading's text.
            content: { ps: "5" },
            grid: { columnGap: "6", rowGap: "3", w: "full" },
            item: { display: "flex", flexDirection: "column", gap: "0.5", minW: 0 },
            label: {
                fontSize: "xs",
                fontWeight: "bold",
                letterSpacing: "1px",
                color: "fg.muted",
            },
            // A drawer's text is muted; the value is the data, so it reads in the foreground colour.
            value: { fontSize: "sm", color: "fg", wordBreak: "break-word" },
        },
        variants: {
            /**
             * Every value as tall as a compact (32px) input, with tighter rows, and labels and
             * values inset by the input's border and padding, so a value can become an input in
             * place without moving anything.
             */
            inputHeight: {
                true: {
                    grid: { rowGap: "1" },
                    label: { ps: INPUT_TEXT_INSET },
                    value: {
                        minH: "8",
                        display: "flex",
                        alignItems: "center",
                        ps: INPUT_TEXT_INSET,
                    },
                },
            },
        },
    },
    /**
     * Chakra's `Status`: a status as a small square in the status colour (`colorPalette`) before
     * its value. The value keeps the surrounding text colour, so colour is never the only cue.
     *
     * Gray means "set aside" (inactive, not started), so its square is a muted grey. Chakra's
     * `gray.solid` is white in the dark theme, brighter than every other status. The override is
     * scoped to the root, where `colorPalette` must be set for it to apply; elsewhere `gray.solid`
     * is unchanged.
     */
    status: {
        slots: ["root", "indicator"],
        base: {
            root: {
                "--chakra-colors-gray-solid": "colors.gray.500",
            },
            indicator: {
                width: "2",
                height: "2",
                borderRadius: "none",
            },
        },
    },
    table: {
        slots: ["root", "header", "body", "row", "columnHeader", "cell"],

        base: {
            root: {
                bg: "table.rowBg",
            },

            header: {
                bg: "table.headerBg",
            },

            row: {
                bg: "table.rowBg",
                borderBottomWidth: "1px",
                borderColor: "table.border",
                _hover: {
                    bg: "table.rowHover",
                },
            },

            columnHeader: {
                color: "fg",
                fontWeight: "bold",
                borderBottomWidth: "1px",
                borderColor: "table.border",
                px: 4,
                py: 4,
            },

            cell: {
                color: "fg",
                borderBottomWidth: "1px",
                borderColor: "table.border",
            },
        },

        variants: {
            striped: {
                row: {
                    _odd: {
                        bg: "bg.subtle",
                    },
                },
            },
        },
    },
    numberInput: {
        slots: [
            "root",
            "label",
            "input",
            "control",
            "valueText",
            "incrementTrigger",
            "decrementTrigger",
            "scrubber",
        ],
        base: {
            input: {
                color: "fg",
                _placeholder: {
                    color: "fg.muted",
                },
                _focusVisible: {
                    borderColor: "brand.focusRing",
                    boxShadow: "0 0 6px 1px var(--shadow-color)",
                    shadowColor: "brand.focusRing",
                    outline: "0",
                },
                _focus: {
                    borderColor: "brand.focusRing",
                    boxShadow: "0 0 6px 1px var(--shadow-color)",
                    shadowColor: "brand.focusRing",
                    outline: "0",
                },
            },
        },
        variants: {
            variant: {
                // Underline only: focus glows under the line, not around the field.
                flushed: { input: FLUSHED_FOCUS },
            },
            size: {
                // Map-panel forms: the height and text of the panels' search fields.
                panel: {
                    root: { "--stepper-width": "sizes.4" },
                    input: { textStyle: "xs", px: "2", "--input-height": "sizes.control.panel" },
                },
                // Setting rows: a narrow 24px field with no steppers; pair with `variant="flushed"`.
                row: {
                    root: { w: "14" },
                    input: {
                        textStyle: "xs",
                        px: "1",
                        textAlign: "end",
                        "--input-height": "sizes.control.row",
                    },
                },
            },
            invalid: {
                true: {
                    input: {
                        _focusVisible: {
                            borderColor: "red.focusRing",
                            boxShadow: "0 0 6px 1px var(--shadow-color)",
                            shadowColor: "red.focusRing",
                            outline: "0",
                        },
                        _focus: {
                            borderColor: "red.focusRing",
                            boxShadow: "0 0 6px 1px var(--shadow-color)",
                            shadowColor: "red.focusRing",
                            outline: "0",
                        },
                    },
                },
            },
        },
        compoundVariants: [
            { variant: "flushed", invalid: true, css: { input: FLUSHED_INVALID_FOCUS } },
        ],
    },
    select: {
        slots: [
            "root",
            "label",
            "control",
            "trigger",
            "indicator",
            "indicatorGroup",
            "clearTrigger",
            "content",
            "item",
            "itemText",
            "itemIndicator",
            "itemGroup",
            "itemGroupLabel",
            "valueText",
            "positioner",
        ],
        base: {
            // A boxed select is filled; the map-panel sizes and `flushed` sit transparent among inputs.
            control: { bg: "bg" },
            trigger: {
                color: "fg",
                borderColor: "border",
                bg: "bg",
                _focusVisible: {
                    borderColor: "brand.focusRing",
                    boxShadow: "0 0 6px 1px var(--shadow-color)",
                    shadowColor: "brand.focusRing",
                    outline: "0",
                },
                _focus: {
                    borderColor: "brand.focusRing",
                    boxShadow: "0 0 6px 1px var(--shadow-color)",
                    shadowColor: "brand.focusRing",
                    outline: "0",
                },
                _open: {
                    borderColor: "brand.focusRing",
                    boxShadow: "0 0 6px 1px var(--shadow-color)",
                    shadowColor: "brand.focusRing",
                    outline: "0",
                },
            },
            content: {
                bg: "bg",
                borderColor: "border",
                color: "fg",
            },
            item: {
                color: "fg",
                _hover: {
                    bg: "brand.muted",
                },
                _highlighted: {
                    bg: "brand.muted",
                },
            },
            itemIndicator: {
                color: "brand.fg",
            },
            valueText: {
                _placeholder: {
                    color: "fg.muted",
                },
            },
            indicator: {
                color: "fg.muted",
            },
            positioner: {
                zIndex: "popover",
            },
        },
        variants: {
            variant: {
                // Underline only, like the combobox's built-in `flushed`.
                flushed: {
                    control: { bg: "transparent" },
                    trigger: {
                        bg: "transparent",
                        borderWidth: "0",
                        borderBottomWidth: "1px",
                        borderColor: "border",
                        borderRadius: "0",
                        ...FLUSHED_TRIGGER_FOCUS,
                    },
                },
            },
            size: {
                // Map-panel forms: the height and text of the panels' search fields.
                panel: {
                    root: {
                        "--select-trigger-height": "sizes.control.panel",
                        "--select-trigger-padding-x": "spacing.2",
                    },
                    control: { bg: "transparent" },
                    ...PANEL_SELECT_PARTS,
                },
                // Setting rows: a 24px trigger that sits in a row like text; pair with `variant="flushed"`.
                row: {
                    root: {
                        "--select-trigger-height": "sizes.control.row",
                        "--select-trigger-padding-x": "spacing.1",
                    },
                    control: { bg: "transparent" },
                    ...PANEL_SELECT_PARTS,
                },
                // `sm` at `xs`'s 32px height, matching the input's `compact`.
                compact: {
                    root: {
                        "--select-trigger-height": "sizes.8",
                        "--select-trigger-padding-x": "spacing.2.5",
                    },
                    content: { p: "1", textStyle: "sm" },
                    trigger: { textStyle: "sm", gap: "1" },
                    indicator: { _icon: { width: "4", height: "4" } },
                    item: { py: "1", px: "1.5" },
                    itemGroup: { mt: "1" },
                    itemGroupLabel: { py: "1", px: "1.5" },
                },
            },
        },
    },
    combobox: {
        slots: [
            "root",
            "label",
            "control",
            "input",
            "trigger",
            "indicator",
            "indicatorGroup",
            "clearTrigger",
            "content",
            "item",
            "itemText",
            "itemIndicator",
            "itemGroup",
            "itemGroupLabel",
            "positioner",
            "empty",
        ],
        base: {
            input: {
                color: "fg",
                _placeholder: {
                    color: "fg.muted",
                },
                _focusVisible: {
                    borderColor: "brand.focusRing",
                    boxShadow: "0 0 6px 1px var(--shadow-color)",
                    shadowColor: "brand.focusRing",
                    outline: "0",
                },
                _focus: {
                    borderColor: "brand.focusRing",
                    boxShadow: "0 0 6px 1px var(--shadow-color)",
                    shadowColor: "brand.focusRing",
                    outline: "0",
                },
            },
            content: {
                bg: "bg",
                borderColor: "border",
                color: "fg",
            },
            item: {
                color: "fg",
                _hover: {
                    bg: "brand.muted",
                },
                _highlighted: {
                    bg: "brand.muted",
                },
            },
            itemIndicator: {
                color: "brand.fg",
            },
            trigger: {
                color: "fg.muted",
            },
            clearTrigger: {
                color: "fg.muted",
            },
            positioner: {
                zIndex: "popover",
            },
        },
        variants: {
            variant: {
                // Underline only: focus glows under the line, not around the field.
                flushed: { input: FLUSHED_FOCUS },
            },
            size: {
                // Map-panel forms: the height and text of the panels' search fields.
                panel: {
                    root: {
                        "--combobox-input-height": "sizes.control.panel",
                        "--combobox-input-padding-x": "spacing.2",
                        "--combobox-indicator-size": "sizes.3.5",
                    },
                    input: { textStyle: "xs" },
                    content: {
                        "--combobox-item-padding-x": "spacing.1.5",
                        "--combobox-item-padding-y": "spacing.1",
                        p: "1",
                        textStyle: "xs",
                    },
                    trigger: { textStyle: "xs", gap: "1" },
                },
                // `sm` at `xs`'s 32px height, matching the input's and select's `compact`.
                compact: {
                    root: {
                        "--combobox-input-height": "sizes.8",
                        "--combobox-input-padding-x": "spacing.2.5",
                        "--combobox-indicator-size": "sizes.4",
                    },
                    input: { textStyle: "sm" },
                    content: {
                        "--combobox-item-padding-x": "spacing.1.5",
                        "--combobox-item-padding-y": "spacing.1",
                        p: "1",
                        textStyle: "sm",
                    },
                    trigger: { textStyle: "sm", gap: "1" },
                },
            },
        },
    },
    tag: {
        slots: ["root", "label", "startElement", "endElement", "closeTrigger"],
        base: {
            root: {
                colorPalette: "secondary",
            },
            label: {
                color: "fg",
            },
        },
    },
    field: {
        slots: [
            "root",
            "label",
            "input",
            "textarea",
            "select",
            "errorText",
            "helperText",
            "requiredIndicator",
        ],

        base: {
            label: {
                color: "fg.muted",
            },
        },
    },
    steps: {
        slots: [
            "root",
            "list",
            "item",
            "trigger",
            "indicator",
            "separator",
            "content",
            "title",
            "description",
        ],
        base: {
            indicator: {
                borderRadius: "0",
            },
            title: {
                color: "colorPalette.fg",
                fontWeight: "bold",
            },
        },
    },
    checkbox: {
        slots: ["root", "control", "indicator", "label", "group"],
        base: {
            label: {
                color: "fg",
            },
            control: {
                borderColor: "slate.icon.primary",
            },
            indicator: {
                color: "active",
            },
        },
    },
    tabs: {
        slots: ["root", "trigger", "list", "content", "contentGroup", "indicator"],
        variants: {
            variant: {
                // Chakra's line underline is `colorPalette.solid`; brand.solid (cyan 400) is
                // under 3:1 on white, so a selected brand tab needs `fg`.
                line: {
                    trigger: {
                        _selected: {
                            _horizontal: { "--indicator-color": "colors.colorPalette.fg" },
                        },
                    },
                },
            },
        },
    },
    switch: {
        slots: ["root", "label", "control", "thumb", "indicator"],
        base: {
            label: {
                color: "fg.muted",
            },
        },
        variants: {
            size: {
                // A setting row's trailing switch: smaller than `xs`, with an icon button's side
                // space so a row's controls space evenly.
                row: {
                    root: { "--switch-width": "20px", "--switch-height": "11px", px: "1.5" },
                },
            },
            variant: {
                // Chakra's `solid` switch, white when on rather than the palette colour.
                row: {
                    control: {
                        borderRadius: "full",
                        bg: "bg.emphasized",
                        focusVisibleRing: "outside",
                        _checked: { bg: "fg" },
                    },
                    thumb: {
                        bg: "white",
                        width: "var(--switch-height)",
                        height: "var(--switch-height)",
                        scale: "0.8",
                        boxShadow: "sm",
                        _checked: { bg: "bg" },
                    },
                },
            },
        },
    },
    colorPicker: {
        slots: [
            "root",
            "label",
            "control",
            "trigger",
            "positioner",
            "content",
            "area",
            "channelInput",
        ],
        base: {
            control: {
                border: "1px solid",
                borderColor: "border",
                borderRadius: "md",
                px: "3",
                gap: "2",
                alignItems: "center",
                overflow: "hidden",
                _focusWithin: {
                    borderColor: "brand.focusRing",
                    boxShadow: "0 0 6px 1px var(--shadow-color)",
                    shadowColor: "brand.focusRing",
                    outline: "0",
                },
            },
            trigger: {
                p: "0",
                border: "none",
            },
            channelInput: {
                border: "none",
                outline: "none",
                color: "fg",
                fontSize: "sm",
                p: "0",
                _focus: {
                    outline: "none",
                    boxShadow: "none",
                    border: "none",
                },
                _focusVisible: {
                    outline: "none",
                    boxShadow: "none",
                    border: "none",
                },
            },
        },
    },
    radioGroup: {
        slots: ["root", "item", "itemText", "itemIndicator", "itemControl", "label", "indicator"],
        base: {
            itemText: {
                color: "fg",
            },
            itemControl: {
                borderColor: "border",
            },
        },
    },
    menu: {
        slots: ["content", "item"],
        base: {
            content: {
                bg: "bg.glass",
                backdropFilter: "blur(6px)",
                borderColor: "border.muted",
                borderWidth: "1px",
            },
            item: {
                fontSize: "xs",
                _highlighted: {
                    bg: "bg.subtle",
                },
            },
        },
    },
    drawer: {
        slots: ["content"],
        base: {
            content: {
                bg: "{colors.slate.surface.primary/60}",
                backdropFilter: "blur(6px)",
            },
        },
        variants: {
            size: {
                // Wider than the built-in xl (maxW 4xl / 896px); the standard width for
                // entity drawers. Merges with Chakra's default drawer sizes rather than
                // replacing them.
                lgx: {
                    content: {
                        maxW: "1040px",
                    },
                },
            },
        },
    },
    dialog: {
        slots: ["backdrop", "positioner", "content", "header", "body", "footer"],

        base: {
            backdrop: {
                bg: "glass",
                backdropFilter: "blur(6px)",
            },

            positioner: {
                alignItems: "center",
                justifyContent: "center",
            },

            content: {
                bg: "bg",
                borderColor: "dialog.border",
                borderWidth: "1px",
                boxShadow: "xl",
                display: "flex",
                flexDirection: "column",
                maxH: "80vh",
            },

            header: {
                px: 6,
                py: 4,
                fontSize: "lg",
                fontWeight: "bold",
                color: "dialog.title",
                flexShrink: 0,
                bg: "bg.glass",
            },

            body: {
                px: 6,
                py: 6,
                flex: 1,
                minHeight: "80px",
                overflowY: "auto",
                color: "fg",
            },

            footer: {
                px: 6,
                py: 4,
                display: "flex",
                justifyContent: "flex-end",
                gap: 3,
                flexShrink: 0,
                bg: "bg.glass",
            },
        },

        variants: {
            variant: {
                admin: {
                    content: {
                        width: "560px",
                    },
                },

                view: {
                    header: {
                        color: "fg.muted",
                    },
                },

                destructive: {
                    content: {
                        width: "420px",
                    },
                },

                content: {
                    body: {
                        px: 0,
                        py: 0,
                    },
                },
            },

            size: {
                sm: {
                    content: { width: "420px" },
                },
                md: {
                    content: { width: "560px" },
                },
                lg: {
                    content: { width: "720px" },
                },
                xl: {
                    content: { width: "800px" },
                },
                "2xl": {
                    content: { width: "1100px" },
                },
            },
        },

        // defaultVariants not supported when extending built-in recipes inline.
        // Components should specify variant/size explicitly.
    },
    /**
     * Every slider in the app: a thin rounded track, an accent range and a small round thumb that
     * gains a soft ring on hover and a focus ring from the keyboard.
     */
    slider: {
        slots: [
            "root",
            "label",
            "thumb",
            "valueText",
            "track",
            "range",
            "control",
            "markerGroup",
            "marker",
            "draggingIndicator",
            "markerIndicator",
        ],
        base: {
            track: { bg: "border.muted", borderRadius: "full" },
            range: { bg: "active" },
            thumb: {
                bg: "white",
                borderWidth: "0",
                boxShadow: "0 0 0 1px {colors.blackAlpha.500}, 0 1px 3px {colors.blackAlpha.600}",
                cursor: "grab",
                transition: "box-shadow 0.15s ease-out",
                _hover: {
                    boxShadow:
                        "0 0 0 1px {colors.blackAlpha.500}, 0 0 0 4px color-mix(in srgb, {colors.active} 30%, transparent)",
                },
                _active: { cursor: "grabbing" },
                _focusVisible: {
                    boxShadow:
                        "0 0 0 1px {colors.blackAlpha.500}, 0 0 0 4px color-mix(in srgb, {colors.active} 45%, transparent)",
                },
                _disabled: { bg: "fg.subtle", cursor: "not-allowed" },
            },
        },
        variants: {
            size: {
                sm: {
                    root: { "--slider-thumb-size": "sizes.3", "--slider-track-size": "sizes.1" },
                },
                md: {
                    root: { "--slider-thumb-size": "sizes.3.5", "--slider-track-size": "sizes.1" },
                },
                lg: {
                    root: { "--slider-thumb-size": "sizes.4", "--slider-track-size": "sizes.1.5" },
                },
            },
            // One slider look: both of Chakra's variants are restyled to it (they set their own
            // colours, which would otherwise win over the base), so they deliberately match.
            variant: {
                outline: SLIDER_LOOK,
                solid: SLIDER_LOOK,
            },
        },
    },
    /**
     * A map panel's title block: a 24px title row (so the space above and below the title match)
     * and the search row under it. The title is small, muted and upper-cased; a section's title
     * (`panelSection`) is the bolder, brighter one beneath it.
     */
    panelHeader: {
        slots: ["root", "titleRow", "title"],
        base: {
            root: {
                display: "flex",
                flexDirection: "column",
                alignItems: "stretch",
                gap: "1",
                w: "full",
                flexShrink: 0,
                px: "1",
            },
            titleRow: {
                display: "flex",
                alignItems: "center",
                gap: "2",
                w: "full",
                h: "6",
                px: "0.5",
            },
            title: {
                flex: "1",
                minW: 0,
                fontSize: "xs",
                fontWeight: "600",
                letterSpacing: "1px",
                textTransform: "uppercase",
                color: "fg.muted",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
            },
        },
    },
    /**
     * A flat map-panel row: no border or fill at rest, a fill on hover. Content opens under an indent guide.
     */
    panelCard: {
        slots: [
            "root",
            "card",
            "header",
            "lead",
            "chevron",
            "icon",
            "main",
            "title",
            "meta",
            "actions",
            "handle",
            "description",
            "content",
            "nested",
        ],
        base: {
            root: {
                display: "flex",
                flexDirection: "column",
                w: "full",
                minW: 0,
            },
            card: {
                position: "relative",
                w: "full",
                borderRadius: "xs",
                "&:has([data-panel-card-activate]:focus-visible)": {
                    outline: "1px solid {colors.active}",
                    outlineOffset: "-1px",
                },
            },
            header: {
                display: "flex",
                alignItems: "flex-start",
                gap: "1.5",
                pl: "1",
                pr: "0.5",
                borderRadius: "xs",
                userSelect: "none",
                // Only the row's own line tints on hover, not opened content such as a slider.
                transition: "background-color 0.15s ease-out",
                _hover: { bg: "bg.interactive" },
            },
            // Lead, title line and actions share one line height so a wrapped title or a
            // description line never pulls the icon or the controls off the first line.
            lead: {
                display: "flex",
                alignItems: "center",
                gap: "1.5",
                flexShrink: 0,
                h: "6",
            },
            chevron: PANEL_CHEVRON,
            icon: {
                position: "relative",
                display: "inline-flex",
                flexShrink: 0,
                color: "fg.muted",
            },
            main: {
                display: "flex",
                flexDirection: "column",
                flex: "1",
                minW: 0,
            },
            // One line: the name truncates last, the gray meta after it truncates first.
            title: {
                display: "flex",
                alignItems: "center",
                gap: "1.5",
                h: "6",
                minW: 0,
                p: "0",
                bg: "transparent",
                fontFamily: "mono",
                fontSize: "xs",
                fontWeight: "normal",
                color: "fg",
                textAlign: "start",
                whiteSpace: "nowrap",
                cursor: "inherit",
                _focusVisible: { outline: "none" },
                "& > [data-panel-card-name]": {
                    minW: 0,
                    flexShrink: 0.2,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                },
            },
            meta: {
                display: "inline-flex",
                alignItems: "center",
                gap: "1",
                minW: 0,
                flexShrink: 1,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                fontFamily: "body",
                fontSize: "xs",
                fontWeight: "normal",
                color: "fg.muted",
            },
            actions: {
                display: "flex",
                alignItems: "center",
                gap: "1",
                flexShrink: 0,
                minH: "6",
                // Centred on a two-line row (title + description), not pinned to the title.
                alignSelf: "center",
            },
            // The drag handle sits alone at the row's far right, after a divider.
            handle: {
                display: "flex",
                alignItems: "center",
                gap: "1",
                flexShrink: 0,
                h: "6",
                alignSelf: "center",
                "&::before": {
                    content: '""',
                    display: "block",
                    w: "1px",
                    h: "3.5",
                    bg: "border",
                },
            },
            description: {
                pb: "1",
                pl: "2",
                mt: "-0.5",
                fontSize: "xs",
                color: "fg.muted",
            },
            // Guides sit under the chevron's centre (the header's padding plus half the chevron).
            content: {
                ml: "2.5",
                mr: "2",
                mb: "1.5",
                pl: "3",
                py: "1",
                borderLeftWidth: "1px",
                borderColor: "border.muted/60",
            },
            nested: {
                display: "flex",
                flexDirection: "column",
                ml: "2.5",
                pl: "1.5",
                borderLeftWidth: "1px",
                borderColor: "border.muted/60",
            },
        },
        variants: {
            interactive: {
                true: { card: { cursor: "pointer" } },
            },
            highlighted: {
                true: {
                    card: { bg: "accent.900" },
                    header: { _hover: { bg: "accent.800" } },
                },
            },
        },
    },
    /**
     * A collapsible, resizable section of a map panel (VS Code sidebar style): a quiet header
     * with a rule above it, lit only on hover, dimmed when collapsed.
     */
    panelSection: {
        slots: [
            "root",
            "section",
            "header",
            "chevron",
            "title",
            "meta",
            "actions",
            "content",
            "body",
            "plainBody",
        ],
        base: {
            root: {
                display: "flex",
                flexDirection: "column",
                flex: "1",
                minH: 0,
                w: "full",
                ...FIRST_SECTION_NO_RULE,
            },
            section: {
                display: "flex",
                flexDirection: "column",
                minH: 0,
                w: "full",
            },
            header: {
                display: "flex",
                alignItems: "center",
                gap: "1.5",
                flexShrink: 0,
                minH: "6",
                px: "2",
                borderTopWidth: "1px",
                borderColor: "border",
                cursor: "pointer",
                userSelect: "none",
                transition: "background-color 0.15s ease-out",
                _hover: { bg: "bg.elevated" },
                // Dragging the band resizes the sections; its buttons keep their own cursor.
                "&[data-resizable]": { cursor: "row-resize" },
                "&:has([aria-expanded=false]) [data-section-title]": { color: "fg.muted" },
            },
            chevron: PANEL_CHEVRON,
            title: {
                flex: "1",
                minW: 0,
                display: "flex",
                alignItems: "center",
                gap: "1.5",
                fontSize: "xs",
                fontWeight: "700",
                letterSpacing: "0.5px",
                textTransform: "uppercase",
                color: "fg",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
            },
            // Truncates before the title does, so a long note never hides the section's name.
            meta: {
                display: "inline-flex",
                alignItems: "center",
                minW: 0,
                flexShrink: 1,
                overflow: "hidden",
                fontSize: "xs",
                fontWeight: "500",
                letterSpacing: "0",
                color: "fg.muted",
            },
            // Always shown: hiding them left a gap beside the header's search until hover.
            actions: {
                display: "flex",
                alignItems: "center",
                gap: "1",
                flexShrink: 0,
            },
            content: {
                flex: "1 1 auto",
                minH: 0,
                overflowY: "auto",
                pt: "0.5",
                pb: "1.5",

                scrollbarGutter: "stable",
            },
            // The indented content and its guide line, hung under the header's chevron.
            body: {
                display: "flex",
                flexDirection: "column",
                ml: "3.5",
                pl: "2",
                borderLeftWidth: "1px",
                borderColor: "border.muted/60",
            },
            // A form's section body: indented to the same depth, without the guide line.
            plainBody: {
                display: "flex",
                flexDirection: "column",
                w: "full",
                gap: "2",
                pl: "3",
                pr: "0.5",
                pt: "0.5",
                pb: "1.5",
            },
        },
    },
    alert: {
        slots: ["root", "content", "indicator", "title", "description"],
        variants: {
            variant: {
                subtle: {
                    root: {
                        bg: "bg.subtle",
                        borderWidth: "1px",
                        borderColor: "border",
                        borderInlineStartWidth: "3px",
                        borderInlineStartColor: "colorPalette.solid",
                    },
                },
            },
        },
    },
};
