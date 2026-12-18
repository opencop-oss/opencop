// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { ReactNode } from "react";
import { FilterFieldsProvider } from "@opencop/ui";
import { useHostFilterFields } from "~/features/contributions/filter-field-registry";
import { useCustomAttributesStore } from "./custom-attributes.store";

/**
 * Provides what filter rules can be about: the host's own fields, the fields
 * owners contributed (`registerFilterField`), and the operator's custom attributes.
 */
export function HostFilterFieldsProvider({ children }: { children: ReactNode }) {
    const names = useCustomAttributesStore((s) => s.names);
    const { addAttribute, removeAttribute } = useCustomAttributesStore((s) => s.actions);
    const value = useHostFilterFields({ attributeNames: names, addAttribute, removeAttribute });

    return <FilterFieldsProvider value={value}>{children}</FilterFieldsProvider>;
}
