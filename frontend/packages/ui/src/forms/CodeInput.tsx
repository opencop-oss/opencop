// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Input, type InputProps } from "@chakra-ui/react";
import { useState, type ChangeEvent, type KeyboardEvent, type ReactElement } from "react";
import { LabeledInput } from "./LabeledInput";

export interface CodeInputProps extends Omit<
    InputProps,
    "value" | "onChange" | "onBlur" | "onFocus" | "onKeyDown" | "maxLength"
> {
    /** The committed code. A change from outside replaces the draft unless the operator is busy with it. */
    value: string;
    /** Called with a new code once it passes `validate`; never with the committed code. */
    onCommit: (code: string) => void;
    /** The error text for a code, or `null` to accept it. Called with the code padded to `length`. */
    validate: (code: string) => string | null;
    /** The code's length in digits. A shorter draft is padded with `"0"` before it is validated. */
    length: number;
    label: string;
}

interface DraftState {
    draft: string;
    error: string | null;
    /** The last code committed here, or the latest `value` from outside. Escape returns to it. */
    committed: string;
}

/**
 * A field for a fixed-length numeric code. The operator types a draft; Enter or leaving the
 * field validates it and commits it, and Escape returns to the last committed code. An error
 * stays visible until the operator edits, commits or dismisses the draft. Leaving the committed
 * code untouched never flags it, even when `validate` would reject it. Escape is handled only
 * when there is a draft or an error to dismiss; otherwise it passes through to the parent.
 *
 * While the field has focus and holds a draft or an error, a new `value` from outside does not
 * replace them; Escape then returns to the new `value`. Otherwise a new `value` replaces the draft
 * and any error.
 *
 * The component owns its focus, blur and key handling, so those handlers are not props.
 */
export function CodeInput({
    value,
    onCommit,
    validate,
    length,
    label,
    ...inputProps
}: CodeInputProps): ReactElement {
    const [state, setState] = useState<DraftState>(() => initial(value));
    const [focused, setFocused] = useState(false);
    // The last `value` seen while rendering, to detect a change from outside without an
    // effect (the getDerivedStateFromProps pattern).
    const [seenValue, setSeenValue] = useState(value);

    if (seenValue !== value) {
        setSeenValue(value);
        const untouched = state.draft === state.committed && state.error === null;
        if (state.committed !== value) {
            setState(!focused || untouched ? initial(value) : { ...state, committed: value });
        }
    }

    const commit = (draft: string) => {
        const code = draft.padEnd(length, "0");
        // The code already held is not a new pick: an editor may open on a code it would not
        // accept, and leaving the field untouched must not flag it.
        const error = code === state.committed ? null : validate(code);
        if (error !== null) {
            setState((prev) => ({ ...prev, draft, error }));
            return;
        }
        setState({ draft: code, error: null, committed: code });
        if (code !== state.committed) onCommit(code);
    };

    const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
        if (e.key === "Enter") {
            e.preventDefault();
            commit(state.draft);
            return;
        }
        if (e.key === "Escape" && (state.draft !== state.committed || state.error !== null)) {
            e.preventDefault();
            setState((prev) => ({ ...prev, draft: prev.committed, error: null }));
            return;
        }
        if (
            state.error !== null &&
            (e.key.length === 1 || e.key === "Backspace" || e.key === "Delete")
        ) {
            setState((prev) => (prev.error === null ? prev : { ...prev, error: null }));
        }
    };

    const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
        const draft = e.target.value.replace(/\D/g, "").slice(0, length);
        setState((prev) => ({ ...prev, draft, error: null }));
    };

    return (
        <LabeledInput label={label} invalid={state.error !== null} errorText={state.error}>
            <Input
                value={state.draft}
                onChange={handleChange}
                onFocus={() => setFocused(true)}
                onBlur={() => {
                    setFocused(false);
                    commit(state.draft);
                }}
                onKeyDown={handleKeyDown}
                fontFamily="mono"
                size="panel"
                variant="flushed"
                maxLength={length}
                placeholder={"0".repeat(length)}
                {...inputProps}
            />
        </LabeledInput>
    );
}

function initial(code: string): DraftState {
    return { draft: code, error: null, committed: code };
}
