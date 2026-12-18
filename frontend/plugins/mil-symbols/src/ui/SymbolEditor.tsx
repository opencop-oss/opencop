// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { Entity } from "./entity/Entity";
import { Designation } from "./Designation";
import { SidcProvider } from "./SidcContext";
import { Classification } from "./classification/Classification";
import { EditorShell } from "@opencop/mil-std-core/editor";
import { EditorKit } from "./EditorKit";
import type { SIDC } from "../core";

export interface SymbolEditorProps {
    defaultValue?: SIDC;
    onChange?: (sidc: SIDC) => void;
}

/** Uncontrolled editor for SIDC. */
export function SymbolEditor(props: SymbolEditorProps): ReactElement {
    const { t } = useTranslation();

    return (
        <SidcProvider {...props}>
            <EditorKit>
                <EditorShell title={t("mil-symbols:symbolWizard.symbolEditor")}>
                    <Classification />
                    <Entity />
                    <Designation />
                </EditorShell>
            </EditorKit>
        </SidcProvider>
    );
}
