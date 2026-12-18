// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useMemo } from "react";
import { OcSelect } from "@opencop/ui";
import { EditorField, selectProps } from "@opencop/mil-std-core/editor";
import { useTranslation } from "react-i18next";
import { useSidc } from "../SidcContext";

const context = [
    { value: "0", labelKey: "mil-symbols:symbolWizard.contextReality" },
    { value: "1", labelKey: "mil-symbols:symbolWizard.contextExercise" },
    { value: "2", labelKey: "mil-symbols:symbolWizard.contextSimulation" },
] as const;

export function Context() {
    const { sidc, setSidc } = useSidc();
    const { t } = useTranslation();

    const items = useMemo(
        () => context.map((c) => ({ value: c.value, label: t(c.labelKey) })),
        [t],
    );

    return (
        <EditorField label={t("mil-symbols:symbolWizard.context")}>
            <OcSelect
                value={sidc.context}
                items={items}
                onValueChange={(v) => setSidc(sidc.withContext(v))}
                {...selectProps}
            />
        </EditorField>
    );
}
