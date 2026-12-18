// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import {
    SidcProvider as SharedSidcProvider,
    type SidcProviderProps as SharedSidcProviderProps,
} from "@opencop/mil-std-core/editor";
import type { ReactElement } from "react";
import { defaultSymbolSidc } from "../core";

export { useSidc } from "@opencop/mil-std-core/editor";

export type SidcProviderProps = Omit<SharedSidcProviderProps, "fallback">;

/** The symbol editor's code state, starting from defaultSymbolSidc() when no code is given. */
export function SidcProvider(props: SidcProviderProps): ReactElement {
    return <SharedSidcProvider {...props} fallback={defaultSymbolSidc} />;
}
