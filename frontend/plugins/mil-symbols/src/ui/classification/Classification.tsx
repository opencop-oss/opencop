// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { EditorSection } from "@opencop/mil-std-core/editor";
import { useTranslation } from "react-i18next";
import { Context } from "./Context";
import { Identity } from "./Identity";
import { Status } from "./Status";

export function Classification() {
    const { t } = useTranslation();
    return (
        <EditorSection heading={t("mil-symbols:symbolWizard.classification")}>
            <Context />
            <Identity />
            <Status />
        </EditorSection>
    );
}
