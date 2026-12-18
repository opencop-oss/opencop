// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.business.model.integration.connection;

import java.util.UUID;

/**
 * A connection as the write guard read it while holding it for a write.
 *
 * @param integrationId the integration the connection is bound to, or null for none
 */
public record HeldConnection(boolean archived, UUID integrationId) {}
