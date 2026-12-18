// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { OcSelect, OcSwitch, PanelField } from "@opencop/ui";
import { EditorField, EditorSection } from "@opencop/mil-std-core/editor";
import { useTranslation } from "react-i18next";
import { useSidc } from "./SidcContext";
import { Catalog } from "../core";
import { selectProps } from "@opencop/mil-std-core/editor";
import { catalogLabel } from "@opencop/mil-std-core";
import { symbolFields } from "./editor-fields.util";

const hqtfFlags = [
    { bit: 1, field: "feintDummy", labelKey: "mil-symbols:symbolWizard.hqtfFeintDummy" },
    { bit: 2, field: "headquarters", labelKey: "mil-symbols:symbolWizard.hqtfHeadquarters" },
    { bit: 4, field: "taskForce", labelKey: "mil-symbols:symbolWizard.hqtfTaskForce" },
] as const;

export function Designation() {
    const { sidc, setSidc } = useSidc();
    const { t } = useTranslation();

    const hqtfCode = Number.parseInt(sidc.hqtf, 10);
    const fields = symbolFields(sidc.toString());
    const flags = hqtfFlags.filter(({ field }) => fields[field]);

    const toggleFlag = (bit: number) => {
        const next = (hqtfCode ^ bit).toString();
        setSidc(sidc.withHqtf(next));
    };

    const amplifierItems = Catalog.AMPLIFIERS.array.map(([code, amp]) => ({
        value: code,
        label: catalogLabel(amp.localeKey, amp.label, t),
    }));

    const currentAmplifier = Catalog.AMPLIFIERS.record[sidc.amplifier];
    const descriptorItems = currentAmplifier
        ? Object.entries(currentAmplifier.descriptors).map(([code, desc]) => ({
              value: code,
              label: catalogLabel(desc.localeKey, desc.label, t),
          }))
        : [];

    // Nothing to designate (a control-measure or weather point): no section at all.
    if (!fields.amplifier && flags.length === 0) return null;

    return (
        <EditorSection heading={t("mil-symbols:symbolWizard.designation")}>
            {fields.amplifier && (
                <>
                    <EditorField label={t("mil-symbols:symbolWizard.amplifier")}>
                        <OcSelect
                            value={sidc.amplifier}
                            items={amplifierItems}
                            onValueChange={(v) => setSidc(sidc.withAmplifier(v))}
                            {...selectProps}
                        />
                    </EditorField>
                    <EditorField label={t("mil-symbols:symbolWizard.descriptor")}>
                        <OcSelect
                            value={sidc.descriptor}
                            items={descriptorItems}
                            disabled={descriptorItems.length <= 1}
                            onValueChange={(v) => setSidc(sidc.withDescriptor(v))}
                            placeholder={t("mil-symbols:symbolWizard.unspecified")}
                            {...selectProps}
                        />
                    </EditorField>
                </>
            )}
            {flags.map(({ bit, labelKey }) => (
                <PanelField key={bit} label={t(labelKey)} inset={false}>
                    <OcSwitch
                        variant="row"
                        checked={(hqtfCode & bit) !== 0}
                        label={t(labelKey)}
                        onCheckedChange={() => toggleFlag(bit)}
                    />
                </PanelField>
            ))}
        </EditorSection>
    );
}
