// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { createContext, use } from "react";
import type { ContributionOwner } from "./origin.ts";

/** The owner of the contributed component below; set by `ContributionOwnerScope`. */
export const OwnerContext = createContext<ContributionOwner | undefined>(undefined);

/** The owner of the contributed component this renders in, if the host named one. */
export function useContributionOwner(): ContributionOwner | undefined {
    return use(OwnerContext);
}
