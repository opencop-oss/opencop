// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.extension;

import com.opencop.core.api.general.business.model.connection.extension.ExtensionScope;

/**
 * Lends one facility to the extension contexts of a scope. A provider lends its facility's writer:
 * a context that only reads lends it as the reader it extends, so its type offers no write.
 *
 * @param <F> the facility's writer, or the facility itself when it has no reader
 */
@FunctionalInterface
public interface ExtensionFacilityProvider<F> {

  F lend(ExtensionScope scope);
}
