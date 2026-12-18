// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { ReactElement } from "react";
import type { SelectStyleSpec } from "../specs";
import { OcTabSelect } from "@opencop/ui";
import { Box } from "@chakra-ui/react";
import { useStyleValue, useStyleChangeHandler } from "../tool.hooks";

export function ToolSelect({
    spec,
    elementType,
}: {
    spec: SelectStyleSpec;
    elementType: string;
}): ReactElement {
    const value = useStyleValue(elementType, spec.label, spec.input.defaultValue);
    const onChange = useStyleChangeHandler(spec.input, elementType, spec.label);

    return (
        <Box w="2xs">
            <OcTabSelect
                label={spec.label}
                options={spec.input.items.map((i) => ({ label: i, value: i }))}
                defaultValue={value}
                onChange={onChange}
            />
        </Box>
    );
}
