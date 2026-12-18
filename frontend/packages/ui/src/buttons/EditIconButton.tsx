// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { IconButton, type IconButtonProps } from "@chakra-ui/react";
import { FaPencilAlt } from "react-icons/fa";

export interface EditIconButtonProps extends Omit<
    IconButtonProps,
    "aria-label" | "children" | "size" | "variant"
> {
    /** Accessible name, e.g. "Edit Hostiles". */
    label: string;
}

/** A row's trailing edit button: a 24px pencil icon, the counterpart of `DeleteIconButton`. */
export function EditIconButton({ label, ...rest }: EditIconButtonProps) {
    return (
        <IconButton size="panelIcon" variant="toolbar" aria-label={label} {...rest}>
            <FaPencilAlt size={12} />
        </IconButton>
    );
}
