// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from "vitest";
import { render, screen } from "~/test";
import { PredicateRow } from "./PredicateRow";
import { defaultPredicateDraft } from "./predicate.model";

function renderRow(errors?: { field: "required" }) {
    return render(
        <PredicateRow
            predicate={defaultPredicateDraft({ operator: "EQUALS" })}
            setPredicate={vi.fn()}
            remove={vi.fn()}
            errors={errors}
            expanded
            onExpand={vi.fn()}
            fields={[]}
            allowCreate={false}
        />,
    );
}

describe("PredicateRow field picker", () => {
    it("marks the field picker invalid while it has an error", () => {
        renderRow({ field: "required" });

        expect(screen.getByPlaceholderText("Select a field")).toHaveAttribute(
            "aria-invalid",
            "true",
        );
        expect(screen.getByText("Select a valid field")).toBeInTheDocument();
    });

    it("leaves the field picker valid without an error", () => {
        renderRow();

        expect(screen.getByPlaceholderText("Select a field")).not.toHaveAttribute("aria-invalid");
    });
});
