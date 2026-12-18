// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useMemo } from "react";
import { OcSelect } from "@opencop/ui";
import { useTranslation } from "react-i18next";
import { useSidc } from "../SidcContext";
import { EditorField, selectProps } from "@opencop/mil-std-core/editor";
import { symbolFields } from "../editor-fields.util";

const statuses = [
    { value: "0", labelKey: "mil-symbols:symbolWizard.statusPresent" },
    { value: "1", labelKey: "mil-symbols:symbolWizard.statusAnticipated" },
] as const;

const conditions = [
    { value: "0", labelKey: "mil-symbols:symbolWizard.conditionUnspecified" },
    { value: "2", labelKey: "mil-symbols:symbolWizard.conditionFullyCapable" },
    { value: "3", labelKey: "mil-symbols:symbolWizard.conditionDamaged" },
    { value: "4", labelKey: "mil-symbols:symbolWizard.conditionDestroyed" },
    { value: "5", labelKey: "mil-symbols:symbolWizard.conditionFullToCapacity" },
] as const;

export function Status() {
    const { sidc, setSidc } = useSidc();
    const { t } = useTranslation();

    const statusItems = useMemo(
        () => statuses.map((s) => ({ value: s.value, label: t(s.labelKey) })),
        [t],
    );

    const conditionItems = useMemo(
        () => conditions.map((c) => ({ value: c.value, label: t(c.labelKey) })),
        [t],
    );

    // "1" = anticipated, anything else = present (0, 2, 3, 4, 5)
    const isAnticipated = sidc.status === "1";
    const { condition } = symbolFields(sidc.toString());

    return (
        <>
            <EditorField label={t("mil-symbols:symbolWizard.status")}>
                <OcSelect
                    value={isAnticipated ? "1" : "0"}
                    items={statusItems}
                    onValueChange={(v) => setSidc(sidc.withStatus(v))}
                    {...selectProps}
                />
            </EditorField>
            {condition && (
                <EditorField label={t("mil-symbols:symbolWizard.condition")}>
                    <OcSelect
                        value={isAnticipated ? "0" : sidc.status}
                        items={conditionItems}
                        disabled={isAnticipated}
                        onValueChange={(v) => setSidc(sidc.withStatus(v))}
                        {...selectProps}
                    />
                </EditorField>
            )}
        </>
    );
}
