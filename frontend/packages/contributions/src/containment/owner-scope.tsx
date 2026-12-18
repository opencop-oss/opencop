// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { ReactElement, ReactNode } from "react";
import type { ContributionOwner } from "./origin.ts";
import { OwnerContext } from "./owner-context.ts";

/**
 * Marks everything below as `owner`'s. The contribution boundary renders it for every
 * contained component whose origin names an owner, so a contributed component never
 * declares who it is: the host knows from where it registered.
 */
export function ContributionOwnerScope({
    owner,
    children,
}: {
    readonly owner: ContributionOwner;
    readonly children: ReactNode;
}): ReactElement {
    return <OwnerContext value={owner}>{children}</OwnerContext>;
}
