// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { ThemingConfig } from "@chakra-ui/react";
import { FLUSHED_FOCUS, FLUSHED_INVALID_FOCUS } from "./flushed-focus";

export const recipes: NonNullable<ThemingConfig["recipes"]> = {
    button: {
        base: {
            transition: "all .1s ease-out",
            borderRadius: "md",
            color: "fg",
        },
        variants: {
            size: {
                // A map panel row's trailing icon button: a 24px square.
                panelIcon: {
                    h: "6",
                    w: "6",
                    minW: "6",
                    px: "0",
                    fontSize: "xs",
                },
                // A map panel's text action (with `variant="panelText"`): a 24px line of small text.
                panelText: {
                    h: "6",
                    minW: "auto",
                    px: "1.5",
                    gap: "1",
                    fontSize: "xs",
                    _icon: { boxSize: "3" },
                },
                // Map-panel form actions: the height and text of the `panel` inputs beside them.
                panel: {
                    h: "control.panel",
                    minW: "control.panel",
                    px: "2.5",
                    textStyle: "xs",
                    gap: "1",
                    _icon: { width: "3", height: "3" },
                },
                compact: {
                    h: "10",
                    minW: "8",
                    px: "1",
                    textStyle: "sm",
                    gap: "1",
                    _icon: { width: "5", height: "5" },
                },
            },
            variant: {
                outline: {
                    borderColor: "colorPalette.fg",
                    color: "colorPalette.fg",
                    _hover: {
                        bg: "colorPalette.subtle",
                        borderColor: "colorPalette.solid",
                        color: "colorPalette.solid",
                    },
                },
                subtle: {
                    bg: "colorPalette.emphasized",
                    _hover: {
                        bg: "colorPalette.subtle",
                    },
                },
                glass: {
                    border: "1px solid",
                    borderColor: "border.muted",
                    cursor: "pointer",
                    fontWeight: "500",
                    transition:
                        "background-color 0.2s ease-out, border-color 0.2s ease-out, opacity 0.2s ease-out",
                    _hover: {
                        borderColor: "#238fdc",
                        color: "#238fdc",
                    },
                },
                action: {
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "fg",
                    border: "1px solid",
                    borderColor: "border",
                    cursor: "pointer",
                    fontWeight: "500",
                    transition: "background-color 0.2s, border-color 0.2s, opacity 0.2s",
                    _hover: {
                        borderColor: "active",
                        color: "active",
                    },
                },
                // A map panel's text action (Create, Show all): accent text, no chrome. Pair with
                // `size="panelText"`.
                panelText: {
                    bg: "transparent",
                    color: "active",
                    fontWeight: "500",
                    borderRadius: "sm",
                    _hover: { bg: "bg.interactive" },
                    _disabled: {
                        opacity: 0.4,
                        cursor: "not-allowed",
                        _hover: { bg: "transparent" },
                    },
                },
                toolbar: {
                    color: "fg.muted",
                    fontWeight: "500",
                    cursor: "pointer",
                    transition: "color 0.15s ease-out",
                    _hover: {
                        color: "active",
                    },
                    _focusVisible: {
                        outline: "2px solid",
                        outlineColor: "brand.focusRing",
                        outlineOffset: "2px",
                    },
                    _disabled: {
                        opacity: 0.4,
                        cursor: "not-allowed",
                        _hover: { color: "fg.muted" },
                    },
                },
            },
            flexy: {
                true: {
                    minWidth: 0,
                    minHeight: 0,
                    flex: 1,
                },
            },
            raised: {
                true: {
                    _hover: {
                        transform: "translate(2px, -2px)",
                    },
                },
            },
            active: {
                full: {
                    w: "32",
                    color: "bg",
                    fontWeight: "bold",
                    bg: "active",
                    _hover: { boxShadow: "active", bg: "active" },
                },
                icon: {
                    color: "active",
                    filter: "drop-shadow(1px 1px 4px currentColor)",
                },
                iconHover: {
                    color: "slate.icon.primary",
                    _hover: {
                        color: "active",
                        filter: "drop-shadow(1px 1px 4px currentColor)",
                    },
                },
                iconToggle: {
                    color: "fg.muted",
                    "&[data-active]": {
                        color: "active",
                        filter: "drop-shadow(1px 1px 4px currentColor)",
                    },
                },
            },
        },
    },
    heading: {
        base: {
            color: "fg", // force headings to match theme
        },
    },
    text: {
        base: {
            color: "fg", // force text to match theme
        },
    },
    icon: {
        base: {
            border: "none",
            minWidth: 0,
            color: "fg",
        },
        variants: {
            glow: {
                offet: {
                    filter: "drop-shadow(1px 1px 4px currentColor)",
                },
                center: {
                    filter: "drop-shadow(0px 0px 4px currentColor)",
                },
            },
        },
    },
    input: {
        base: {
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
        variants: {
            size: {
                // `sm`'s text and padding at `xs`'s 32px height, for dense rows of fields.
                compact: {
                    textStyle: "sm",
                    px: "2.5",
                    "--input-height": "sizes.8",
                },
                // Map-panel forms: the height and text of the panels' search fields.
                panel: {
                    textStyle: "xs",
                    px: "2",
                    "--input-height": "sizes.control.panel",
                },
            },
            variant: {
                // Underline only: focus glows under the line, not around the field.
                flushed: FLUSHED_FOCUS,
                // A value being read: the same box as `outline` with no visible frame, so its text
                // stays put when the field becomes editable. Focus draws nothing (see `_focus`).
                readOnly: {
                    bg: "transparent",
                    borderWidth: "1px",
                    borderColor: "transparent",
                    cursor: "default",
                    // A value being read draws no box when clicked, or it looks editable. It is
                    // kept out of the tab order (`tabIndex={-1}`), so focus only ever comes from
                    // a click, and no keyboard user loses a ring.
                    _focus: {
                        borderColor: "transparent",
                        boxShadow: "none",
                        outline: "0",
                    },
                },
            },
            invalid: {
                true: {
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
        compoundVariants: [{ variant: "flushed", invalid: true, css: FLUSHED_INVALID_FOCUS }],
    },
    textarea: {
        variants: {
            size: {
                // Map-panel forms: the text and padding of the `panel` input.
                panel: { textStyle: "xs", px: "2", py: "1.5" },
            },
        },
        base: {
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
};
