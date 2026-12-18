// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Wrap, type WrapProps } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { OcTag } from "./OcTag.tsx";

export interface OcTagListProps extends Omit<WrapProps, "children"> {
    /** The selected values, in display order. */
    values: string[];
    /** Items to name each value by; a value with no item shows as itself. */
    items: { value: string; label: string }[];
    onRemove: (value: string) => void;
}

/** A multi-select's chosen values as removable tags. */
export function OcTagList({ values, items, onRemove, ...rest }: OcTagListProps) {
    const { t } = useTranslation();
    if (values.length === 0) return null;
    return (
        <Wrap gap="2" {...rest}>
            {values.map((value) => {
                const label = items.find((item) => item.value === value)?.label ?? value;
                return (
                    <OcTag
                        key={value}
                        closable
                        closeLabel={t("common:removeItem", { item: label })}
                        onClose={() => onRemove(value)}
                    >
                        {label}
                    </OcTag>
                );
            })}
        </Wrap>
    );
}
