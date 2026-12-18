// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { TFunction } from "i18next";
import type { SIDCLabel } from "../core";
import type { OcSelectItem } from "@opencop/ui";
import { catalogLabel } from "@opencop/mil-std-core";

export function items(entries: [string, SIDCLabel][], t?: TFunction): OcSelectItem[] {
    return entries.map(([code, entry]) => ({
        value: code,
        label: t ? catalogLabel(entry.localeKey, entry.label, t) : entry.label,
    }));
}
