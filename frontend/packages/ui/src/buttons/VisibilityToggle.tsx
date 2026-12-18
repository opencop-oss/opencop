// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { IconButton, type IconButtonProps } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { FaEye, FaEyeSlash } from "react-icons/fa6";

export type VisibilityToggleProps = Omit<
    IconButtonProps,
    "aria-label" | "children" | "size" | "variant"
> & {
    /** Whether the thing is drawn on the map. */
    visible: boolean;
    onVisibleChange: (visible: boolean) => void;
} & (
        | {
              /** The thing's name, for the accessible name "Show {name}" / "Hide {name}". */
              name: string;
              label?: never;
          }
        | {
              /** An accessible name of the caller's own, in place of one built from a name. */
              label: string;
              name?: never;
          }
    );

/**
 * A row's eye: shows or hides something drawn on the map. Dimmed with a slash when hidden; hover
 * recolours the icon rather than filling a background.
 */
export function VisibilityToggle({
    visible,
    onVisibleChange,
    name,
    label,
    onClick,
    ...rest
}: VisibilityToggleProps) {
    const { t } = useTranslation();
    return (
        <IconButton
            size="panelIcon"
            variant="plain"
            color={visible ? "fg" : "fg.muted"}
            _hover={{ color: "active" }}
            aria-label={label ?? t(visible ? "ui:hideNamed" : "ui:showNamed", { name })}
            {...rest}
            // A wrapping trigger (a tooltip) injects its own click handler; run both.
            onClick={(event) => {
                onClick?.(event);
                onVisibleChange(!visible);
            }}
        >
            {visible ? <FaEye size={14} /> : <FaEyeSlash size={14} />}
        </IconButton>
    );
}
