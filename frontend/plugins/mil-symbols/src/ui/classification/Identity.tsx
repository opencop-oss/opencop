// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useMemo } from "react";
import { AffiliationFrameIcon, OcSelect } from "@opencop/ui";
import { useTranslation } from "react-i18next";
import { useSidc } from "../SidcContext";
import { EditorField, selectProps } from "@opencop/mil-std-core/editor";
import { identityLabel, PICKABLE_IDENTITIES } from "./identity-label-keys";

export function Identity() {
    const { sidc, setSidc } = useSidc();
    const { t } = useTranslation();

    const items = useMemo(
        () =>
            PICKABLE_IDENTITIES.map((identity) => ({
                value: identity.code,
                label: identityLabel(identity, t),
                color: identity.color,
                icon: <AffiliationFrameIcon frame={identity.frame} />,
            })),
        [t],
    );

    return (
        <EditorField label={t("mil-symbols:symbolWizard.standardIdentity")}>
            <OcSelect
                value={sidc.identity}
                items={items}
                onValueChange={(v) => setSidc(sidc.withIdentity(v))}
                {...selectProps}
            />
        </EditorField>
    );
}
