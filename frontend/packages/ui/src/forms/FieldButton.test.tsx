// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from "vitest";
import { Field } from "@chakra-ui/react";
import { render, screen, userEvent } from "~/test";
import { FieldButton } from "./FieldButton";

const LABEL = "Edit symbol condition";
const VALUE = "Hostile · Land Unit";
const PLACEHOLDER = "Any symbol";
const ERROR = "A value is required";

describe("FieldButton", () => {
    it("is named by its action and the value it shows", async () => {
        const onClick = vi.fn();
        render(
            <FieldButton label={LABEL} value={VALUE} placeholder={PLACEHOLDER} onClick={onClick} />,
        );

        const button = screen.getByRole("button", { name: `${LABEL}: ${VALUE}` });
        await userEvent.click(button);
        expect(onClick).toHaveBeenCalledOnce();
    });

    it("shows its placeholder while it has no value", () => {
        render(<FieldButton label={LABEL} placeholder={PLACEHOLDER} onClick={vi.fn()} />);

        expect(screen.getByRole("button", { name: `${LABEL}: ${PLACEHOLDER}` })).toBeVisible();
    });

    it("can't be pressed while disabled", async () => {
        const onClick = vi.fn();
        render(<FieldButton label={LABEL} placeholder={PLACEHOLDER} onClick={onClick} disabled />);

        await userEvent.click(screen.getByRole("button"));
        expect(onClick).not.toHaveBeenCalled();
    });

    it("is invalid, and described by the error, inside an invalid field", () => {
        render(
            <Field.Root invalid>
                <FieldButton label={LABEL} placeholder={PLACEHOLDER} onClick={vi.fn()} />
                <Field.ErrorText>{ERROR}</Field.ErrorText>
            </Field.Root>,
        );

        const button = screen.getByRole("button");
        expect(button).toHaveAttribute("aria-invalid", "true");
        expect(button).toHaveAccessibleDescription(ERROR);
    });
});
