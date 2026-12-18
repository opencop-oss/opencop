// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Field } from "@chakra-ui/react";
import { OcTabSelect } from "@opencop/ui";
import { useId, type ReactElement } from "react";
import { useTranslation } from "react-i18next";

interface MapVisibilityFieldProps {
    /** Whether the entity is shown the first time a user sees it. */
    value: boolean;
    onChange: (visible: boolean) => void;
}

/**
 * The "Map visibility" field of an edit form: Visible or Hidden. Saved with the rest of the form,
 * never on its own.
 */
export function MapVisibilityField({ value, onChange }: MapVisibilityFieldProps): ReactElement {
    const { t } = useTranslation();
    const helperId = useId();
    const selected = value ? "visible" : "hidden";
    return (
        <Field.Root>
            <Field.Label>{t("drawerSections.mapVisibility")}</Field.Label>
            <OcTabSelect
                options={[
                    { label: t("drawerSections.mapVisibilityVisible"), value: "visible" },
                    { label: t("drawerSections.mapVisibilityHidden"), value: "hidden" },
                ]}
                defaultValue={selected}
                value={selected}
                onChange={(next) => onChange(next === "visible")}
                listProps={{
                    "aria-label": t("drawerSections.mapVisibility"),
                    "aria-describedby": helperId,
                }}
            />
            <Field.HelperText id={helperId}>{t("common:defaultVisibleTooltip")}</Field.HelperText>
        </Field.Root>
    );
}
