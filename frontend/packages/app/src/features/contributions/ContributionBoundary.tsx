// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { ReactElement } from "react";
import type { ContributionBoundaryProps } from "@opencop/contributions/containment";
import { useAppHost } from "./HostContext";

/** The error boundary for a rendered contribution, reporting into the host's containment. */
export function ContributionBoundary(props: ContributionBoundaryProps): ReactElement {
    const { ContributionBoundary: Boundary } = useAppHost().registries.containment;
    return <Boundary {...props} />;
}
