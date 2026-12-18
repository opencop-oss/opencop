// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "~/test";
import { CodeInput } from "./CodeInput";

const HELD = "1103";
const NOT_FOUND = "Code not found";
const LABEL = "Code";

/** Accepts codes that start with "11"; rejects every other code. */
function validate(code: string): string | null {
    return code.startsWith("11") ? null : NOT_FOUND;
}

function renderInput(value = "1100", onCommit = vi.fn()) {
    const view = render(
        <CodeInput
            value={value}
            onCommit={onCommit}
            validate={validate}
            length={4}
            label={LABEL}
        />,
    );
    return {
        ...view,
        onCommit,
        input: screen.getByRole("textbox", { name: LABEL }) as HTMLInputElement,
    };
}

function type(input: HTMLInputElement, value: string) {
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value } });
}

describe("CodeInput", () => {
    it("keeps only digits, up to the code's length", () => {
        const { input } = renderInput();
        type(input, "1a2b345");
        expect(input.value).toBe("1234");
    });

    it("pads a short draft and commits it when the field is left", () => {
        const { input, onCommit } = renderInput();
        type(input, "11");
        fireEvent.blur(input);
        expect(input.value).toBe("1100");
        // "1100" is the committed code already: nothing new to commit.
        expect(onCommit).not.toHaveBeenCalled();

        type(input, "111");
        fireEvent.blur(input);
        expect(onCommit).toHaveBeenCalledWith("1110");
    });

    it("commits on Enter", () => {
        const { input, onCommit } = renderInput();
        type(input, "1199");
        fireEvent.keyDown(input, { key: "Enter" });
        expect(onCommit).toHaveBeenCalledWith("1199");
    });

    it("shows the error for a rejected code and does not commit it", () => {
        const { input, onCommit } = renderInput();
        type(input, "2200");
        fireEvent.blur(input);
        expect(screen.getByText(NOT_FOUND)).not.toBeNull();
        expect(onCommit).not.toHaveBeenCalled();
    });

    it("clears the error once the operator types again", () => {
        const { input } = renderInput();
        type(input, "2200");
        fireEvent.blur(input);
        fireEvent.focus(input);
        fireEvent.keyDown(input, { key: "1" });
        expect(screen.queryByText(NOT_FOUND)).toBeNull();
    });

    it("returns to the committed code on Escape", () => {
        const { input } = renderInput();
        type(input, "2200");
        fireEvent.keyDown(input, { key: "Escape" });
        expect(input.value).toBe("1100");
        expect(screen.queryByText(NOT_FOUND)).toBeNull();
    });

    it("does not flag a committed code it would reject when the field is left untouched", () => {
        const { input } = renderInput("2200");
        fireEvent.focus(input);
        fireEvent.blur(input);
        expect(screen.queryByText(NOT_FOUND)).toBeNull();
        expect(input.value).toBe("2200");
    });

    it("adopts a new value from outside while the field is not in use", () => {
        const { input, rerender, onCommit } = renderInput();
        rerender(
            <CodeInput
                value={HELD}
                onCommit={onCommit}
                validate={validate}
                length={4}
                label={LABEL}
            />,
        );
        expect(input.value).toBe(HELD);
    });

    it("replaces a rejected draft with a new value from outside once the field is left", () => {
        const { input, rerender, onCommit } = renderInput();
        type(input, "2200");
        fireEvent.blur(input);
        expect(screen.getByText(NOT_FOUND)).not.toBeNull();
        rerender(
            <CodeInput
                value={HELD}
                onCommit={onCommit}
                validate={validate}
                length={4}
                label={LABEL}
            />,
        );
        expect(input.value).toBe(HELD);
        expect(screen.queryByText(NOT_FOUND)).toBeNull();
    });

    it("lets Escape through when there is no draft or error to dismiss", () => {
        const { input } = renderInput();
        fireEvent.focus(input);
        // fireEvent returns false when a handler called preventDefault.
        expect(fireEvent.keyDown(input, { key: "Escape" })).toBe(true);
        type(input, "1199");
        expect(fireEvent.keyDown(input, { key: "Escape" })).toBe(false);
        expect(input.value).toBe("1100");
    });

    it("keeps the operator's draft while the field has focus", () => {
        const { input, rerender, onCommit } = renderInput();
        type(input, "119");
        rerender(
            <CodeInput
                value={HELD}
                onCommit={onCommit}
                validate={validate}
                length={4}
                label={LABEL}
            />,
        );
        expect(input.value).toBe("119");
    });

    it("adopts a new value from outside while the field has focus but holds no draft", () => {
        const { input, rerender, onCommit } = renderInput();
        fireEvent.focus(input);
        rerender(
            <CodeInput
                value={HELD}
                onCommit={onCommit}
                validate={validate}
                length={4}
                label={LABEL}
            />,
        );
        expect(input.value).toBe(HELD);
        fireEvent.blur(input);
        expect(input.value).toBe(HELD);
        expect(onCommit).not.toHaveBeenCalled();
    });

    it("returns to a new value from outside on Escape after it kept the operator's draft", () => {
        const { input, rerender, onCommit } = renderInput();
        type(input, "119");
        rerender(
            <CodeInput
                value={HELD}
                onCommit={onCommit}
                validate={validate}
                length={4}
                label={LABEL}
            />,
        );
        expect(input.value).toBe("119");
        fireEvent.keyDown(input, { key: "Escape" });
        expect(input.value).toBe(HELD);
        fireEvent.blur(input);
        expect(input.value).toBe(HELD);
        expect(onCommit).not.toHaveBeenCalled();
    });

    it("commits the operator's draft on blur after a new value from outside", () => {
        const { input, rerender, onCommit } = renderInput();
        type(input, "119");
        rerender(
            <CodeInput
                value={HELD}
                onCommit={onCommit}
                validate={validate}
                length={4}
                label={LABEL}
            />,
        );
        fireEvent.blur(input);
        expect(onCommit).toHaveBeenCalledWith("1190");
    });
});
