// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { CodeInput, type CodeInputProps } from "@opencop/ui";
import type { ReactElement } from "react";
import { SIDC } from "../sidc.ts";
import { useMilStdEditor } from "./MilStdEditorContext.tsx";
import { useSidc } from "./SidcContext.tsx";

export type SIDCInputProps = Omit<
    CodeInputProps,
    "value" | "onCommit" | "validate" | "length" | "label"
>;

/** The editor's code field: commits a 20-digit code the plugin's tool accepts. */
export function SIDCInput(props: SIDCInputProps): ReactElement {
    const { refuse, labels } = useMilStdEditor();
    const { sidc, setSidc } = useSidc();

    return (
        <CodeInput
            value={sidc.toString()}
            length={20}
            label={labels.code}
            validate={(next) => {
                const refusal = refuse(next);
                if (refusal === null) return null;
                return refusal === "invalid" ? labels.invalid : labels.notFound;
            }}
            onCommit={(code) => setSidc(SIDC.fromString(code))}
            {...props}
        />
    );
}
