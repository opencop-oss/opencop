// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { FieldButton, FormDialog, PredicateField, type FilterValueEditorProps } from "@opencop/ui";
import { useState, type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { describePattern } from "./pattern-options.util";
import { fromMask, isOpenPattern, toMask, type SidcPattern } from "./sidc-pattern.model";
import { SymbolPatternForm } from "./SymbolPatternForm";

/**
 * The Symbol condition's value: a `FieldButton` showing the pattern's summary, which opens the form
 * in a dialog. The form edits a draft; Done writes it to the row, and is unavailable while the
 * draft fixes nothing. Cancel drops it. A row left with no mask reports a missing value.
 *
 * A row with no mask yet opens the dialog on mount, so picking the Symbol field goes straight
 * to building the pattern.
 */
export function SymbolPatternValueEditor({
    predicate,
    setPredicate,
    error,
}: FilterValueEditorProps): ReactElement | null {
    const { t } = useTranslation();
    const [draft, setDraft] = useState<SidcPattern | null>(() =>
        predicate.operator === "MATCHES_MASK" && predicate.value.length === 0 ? {} : null,
    );

    if (predicate.operator !== "MATCHES_MASK") return null;
    const pattern = (predicate.value[0] && fromMask(predicate.value[0])) || {};
    const summary = describePattern(pattern, t);
    // A row's value error is a string here; only SUBSTRING_IN's is an object.
    const valueError = error === "empty" || error === "wildcards-only" ? error : undefined;

    return (
        <>
            <PredicateField slot="value" error={valueError}>
                <FieldButton
                    label={t("mil-symbols:filter.pattern.edit")}
                    value={summary}
                    placeholder={t("mil-symbols:filter.pattern.anySymbol")}
                    onClick={() => setDraft(pattern)}
                />
            </PredicateField>
            {/* Outside the row's field: the form's own fields must not label through it. */}
            <FormDialog
                open={draft !== null}
                onClose={() => setDraft(null)}
                title={t("mil-symbols:filter.pattern.title")}
                size="lg"
                onSubmit={() => {
                    if (draft === null || isOpenPattern(draft)) return;
                    setPredicate({ ...predicate, value: [toMask(draft)] });
                    setDraft(null);
                }}
                submitLabel={t("common:done")}
                // A pattern that fixes nothing would match every symbol; Cancel still closes.
                submitDisabled={draft === null || isOpenPattern(draft)}
            >
                {draft !== null && <SymbolPatternForm pattern={draft} onChange={setDraft} />}
            </FormDialog>
        </>
    );
}
