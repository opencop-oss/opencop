// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { chakra, Span, useFieldContext, useSlotRecipe } from "@chakra-ui/react";
import { useEffect, useRef, useState, type MouseEventHandler, type ReactElement } from "react";
import { Edit } from "../icons/icons.tsx";
import { OcTooltip } from "../overlays/OcTooltip.tsx";

export interface FieldButtonProps {
    /**
     * The action, e.g. "Edit symbol". The accessible name is the action and the shown text,
     * "Edit symbol: Hostile", so a speech-input user can name it by what they see.
     */
    label: string;
    /** The current value as one line of text; `undefined` shows `placeholder`. */
    value?: string;
    placeholder: string;
    onClick: MouseEventHandler<HTMLButtonElement>;
    disabled?: boolean;
}

/**
 * A button drawn as a compact underline field, for a value edited somewhere else, such as in a
 * dialog. It shows the value on one line with a pencil at the end. When the value is cut off,
 * hovering or focusing it shows the whole value in a tooltip.
 *
 * Its look is the `select` recipe's `panel` / `flushed` trigger with no horizontal padding, so it
 * lines up with the flushed inputs around it. It is a button, not an input: it never takes typing.
 */
export function FieldButton({
    label,
    value,
    placeholder,
    onClick,
    disabled,
}: FieldButtonProps): ReactElement {
    const styles = useSlotRecipe({ key: "select" })({ size: "panel", variant: "flushed" });
    // Inside a `Field.Root`, an invalid field marks the button too and points it at the error.
    const field = useFieldContext();
    const textRef = useRef<HTMLSpanElement>(null);
    const [truncated, setTruncated] = useState(false);
    const text = value ?? placeholder;

    // Only a value that is cut off needs its tooltip. Known before the pointer arrives: the
    // tooltip ignores a hover that began while it was inactive. Observing reports at once, so a
    // new value is measured too.
    useEffect(() => {
        const span = textRef.current;
        if (!span) return;
        const observer = new ResizeObserver(() =>
            setTruncated(span.scrollWidth > span.clientWidth),
        );
        observer.observe(span);
        return () => observer.disconnect();
    }, [text]);

    return (
        // The recipe's root holds the trigger's height and padding variables.
        <chakra.div css={styles.root}>
            <OcTooltip content={text} uppercase={false} inactive={!truncated}>
                <chakra.button
                    type="button"
                    css={{
                        ...styles.trigger,
                        // Flush with the underline, as the flushed inputs and comboboxes are.
                        paddingInline: "0",
                        // Glows for keyboard focus only: a click, or the dialog handing focus
                        // back, would otherwise leave it lit while nothing is being edited.
                        "&:focus:not(:focus-visible)": {
                            borderColor: "border",
                            boxShadow: "none",
                        },
                    }}
                    w="full"
                    aria-label={`${label}: ${text}`}
                    aria-invalid={field?.invalid || undefined}
                    data-invalid={field?.invalid ? "" : undefined}
                    aria-describedby={field?.ariaDescribedby}
                    disabled={disabled ?? field?.disabled}
                    onClick={onClick}
                >
                    <Span
                        ref={textRef}
                        flex="1"
                        minW="0"
                        truncate
                        textAlign="start"
                        color={value === undefined ? "fg.muted" : undefined}
                    >
                        {text}
                    </Span>
                    <Span css={styles.indicator} display="inline-flex" aria-hidden>
                        <Edit />
                    </Span>
                </chakra.button>
            </OcTooltip>
        </chakra.div>
    );
}
