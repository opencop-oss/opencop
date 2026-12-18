// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { usePort, type HostServices } from "@opencop/contributions";
import type { Element, ElementRef } from "@opencop/elements";

/**
 * The element `identity` names, while the host holds it, and an action that selects it
 * and frames the camera on it. Takes the services rather than calling `useHost()`, so it
 * works in content the host mounts outside the subject's components.
 */
export function useHostElement(
    host: HostServices,
    identity: ElementRef,
): { readonly element: Element | undefined; selectAndFocus(): void } {
    const element = usePort(host.map.element(identity));
    return {
        element,
        selectAndFocus: () =>
            host.map.selectAndFocus({ sourceId: identity.sourceId, objectId: identity.objectId }),
    };
}
