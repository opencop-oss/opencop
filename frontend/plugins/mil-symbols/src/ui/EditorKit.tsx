// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import {
    type MilStdEditor,
    MilStdEditorProvider,
    milStdChromeLabels,
} from "@opencop/mil-std-core/editor";
import { type PropsWithChildren, type ReactElement, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useStore } from "zustand";
import { Validator } from "../core";
import { useMilSymbolsStores } from "./MilSymbolsContext";
import { symbolPreview } from "./tool-capability";

/**
 * The shared editor parts, wired to this plugin: the Symbol tool's rules for a code, this plugin's
 * history, its panel preferences and its strings. It reads the stores of the surrounding
 * `MilSymbolsProvider`.
 */
export function EditorKit({ children }: PropsWithChildren): ReactElement {
    const { t } = useTranslation();
    const stores = useMilSymbolsStores();
    // The whole store: the editor takes recents, favorites and their actions together.
    const history = useStore(stores.history);
    const autoHide = useStore(stores.preferences, (s) => s.autoHide);
    const setAutoHide = useStore(stores.preferences, (s) => s.setAutoHide);

    const value = useMemo<MilStdEditor>(
        () => ({
            refuse: (code) => {
                const result = Validator.validateForSymbol(code);
                return result.ok ? null : result.kind;
            },
            preview: symbolPreview,
            history,
            autoHide,
            onAutoHideChange: setAutoHide,
            labels: {
                code: t("mil-symbols:symbolWizard.sidc"),
                invalid: t("mil-symbols:symbolWizard.validation.invalid"),
                notFound: t("mil-symbols:symbolWizard.validation.notFound"),
                ...milStdChromeLabels(t, (key) => t(`mil-symbols:${key}`), t("common:save")),
            },
        }),
        [history, autoHide, setAutoHide, t],
    );

    return <MilStdEditorProvider value={value}>{children}</MilStdEditorProvider>;
}
